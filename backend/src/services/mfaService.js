import crypto from 'crypto';
import { generateSecret, generateURI, verifySync } from 'otplib';
import User from '../models/User.js';
import { getMasterKey } from '../config/env.js';
import { decrypt, encrypt, hashFingerprint } from '../utils/crypto.js';

const MINUTE = 60 * 1000;
const CHALLENGE_TTL = 10 * MINUTE;
const RESEND_GAP = 60 * 1000;
const MAX_ATTEMPTS = 5;
const ATTEMPT_WINDOW = 15 * MINUTE;
const RECOVERY_CODES = 8;
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export class MfaError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Proof that the password (or Google) step passed. Steps: 'email' -> 'enroll' the first time, 'totp' after that.
// shortcut: held in this process, so a restart ends pending sign-ins; move to MongoDB before running two instances.
const challenges = new Map();

const newEmailCode = (challenge) => {
  challenge.emailCode = crypto.randomInt(100000, 1000000).toString();
  challenge.sentAt = Date.now();
  return challenge.emailCode;
};

export const createChallenge = (user) => {
  const now = Date.now();
  for (const [id, c] of challenges) if (c.expiresAt <= now) challenges.delete(id);

  const id = crypto.randomBytes(32).toString('base64url');
  const challenge = { userId: user._id, step: user.mfaEnabled ? 'totp' : 'email', expiresAt: now + CHALLENGE_TTL };
  challenges.set(id, challenge);
  return { id, step: challenge.step, emailCode: challenge.step === 'email' ? newEmailCode(challenge) : null };
};

const getChallenge = (id) => {
  const challenge = typeof id === 'string' ? challenges.get(id) : undefined;
  if (!challenge || challenge.expiresAt <= Date.now()) {
    throw new MfaError(400, 'This sign-in has expired. Start again.');
  }
  return challenge;
};

export const renewEmailCode = (id) => {
  const challenge = getChallenge(id);
  if (challenge.step !== 'email') throw new MfaError(400, 'This step does not use an emailed code.');
  if (Date.now() - challenge.sentAt < RESEND_GAP) throw new MfaError(429, 'Wait a minute before asking for another code.');
  return { userId: challenge.userId, emailCode: newEmailCode(challenge) };
};

export const getSetup = async (id) => {
  const challenge = getChallenge(id);
  if (challenge.step !== 'enroll') throw new MfaError(400, 'Authenticator setup is not available for this sign-in.');
  const user = await User.findById(challenge.userId);
  if (!user) throw new MfaError(400, 'This sign-in has expired. Start again.');
  challenge.secret ||= generateSecret();
  return { secret: challenge.secret, uri: generateURI({ issuer: 'AKIRA', label: user.email, secret: challenge.secret }) };
};

// Counted per account and spent before the code is checked, so neither a new challenge
// nor parallel requests buy extra guesses.
const spendAttempt = async (userId) => {
  const now = Date.now();
  await User.updateOne(
    { _id: userId, mfaWindowEnds: { $not: { $gt: new Date(now) } } },
    { mfaAttempts: 0, mfaWindowEnds: new Date(now + ATTEMPT_WINDOW) }
  );
  const user = await User.findOneAndUpdate(
    { _id: userId, mfaAttempts: { $lt: MAX_ATTEMPTS } },
    { $inc: { mfaAttempts: 1 } },
    { returnDocument: 'after' }
  ).select('+mfaSecret');
  if (!user) throw new MfaError(429, 'Too many wrong codes. Wait 15 minutes, then try again.');
  return user;
};

// RFC 6238 6-digit codes, one 30-second step either side. Returns the matched step, or null.
const matchStep = (secret, code) => {
  if (!/^\d{6}$/.test(code)) return null;
  const result = verifySync({ secret, token: code, epochTolerance: 30 });
  return result.valid ? result.timeStep : null;
};

// Atomic, so one code works once even if it is submitted twice at the same moment.
const claimCode = async (user, code) => {
  const timeStep = matchStep(decrypt(user.mfaSecret, getMasterKey()), code);
  if (timeStep === null) return false;
  const claimed = await User.updateOne(
    { _id: user._id, mfaLastStep: { $not: { $gte: timeStep } } },
    { mfaLastStep: timeStep, mfaAttempts: 0 }
  );
  return claimed.modifiedCount === 1;
};

// For a signed-in user confirming a sensitive change
export const verifySecondFactor = async (userId, code) => {
  if (typeof code !== 'string') throw new MfaError(400, 'A code is required.');
  const user = await spendAttempt(userId);
  if (!user.mfaEnabled) throw new MfaError(400, 'Sign in again to set up your authenticator app first.');
  return claimCode(user, code);
};

const newRecoveryCode = () =>
  Array.from({ length: 16 }, () => BASE32[crypto.randomInt(32)]).join('').match(/.{4}/g).join('-');

const recoveryHash = (code) => hashFingerprint(code.toUpperCase().replace(/[^A-Z2-7]/g, ''));

// Returns { user, step } when another step follows, or { user, recoveryCodes? } when signed in.
// A rejected code returns { user, rejected: true }.
export const answerChallenge = async (id, code) => {
  const challenge = getChallenge(id);
  if (typeof code !== 'string') throw new MfaError(400, 'A code is required.');
  const user = await spendAttempt(challenge.userId);
  const rejected = { user, rejected: true, remaining: MAX_ATTEMPTS - user.mfaAttempts };

  if (challenge.step === 'email') {
    if (code !== challenge.emailCode) return rejected;
    challenge.step = 'enroll';
    delete challenge.emailCode;
    await User.updateOne({ _id: user._id }, { mfaAttempts: 0 });
    return { user, step: 'enroll' };
  }

  if (challenge.step === 'enroll') {
    const timeStep = challenge.secret ? matchStep(challenge.secret, code) : null;
    if (timeStep === null) return rejected;
    challenges.delete(id);
    const recoveryCodes = Array.from({ length: RECOVERY_CODES }, newRecoveryCode);
    // Only a recovery code may replace an authenticator that is already set up.
    const filter = challenge.replacing ? { _id: user._id } : { _id: user._id, mfaEnabled: { $ne: true } };
    const saved = await User.findOneAndUpdate(filter, {
      ...(challenge.replacing && { $inc: { sessionVersion: 1 } }), // The lost phone may still be signed in
      mfaEnabled: true,
      mfaSecret: encrypt(challenge.secret, getMasterKey()),
      mfaLastStep: timeStep,
      mfaRecoveryCodes: recoveryCodes.map(recoveryHash),
      mfaAttempts: 0
    }, { returnDocument: 'after' });
    if (!saved) throw new MfaError(409, 'An authenticator is already set up. Sign in again.');
    return { user: saved, recoveryCodes };
  }

  if (/^\d{6}$/.test(code)) {
    if (!await claimCode(user, code)) return rejected;
    challenges.delete(id);
    return { user };
  }

  const hash = recoveryHash(code);
  const spent = await User.updateOne(
    { _id: user._id, mfaRecoveryCodes: hash },
    { $pull: { mfaRecoveryCodes: hash }, mfaAttempts: 0 }
  );
  if (!spent.modifiedCount) return rejected;
  // The phone is gone, so the next step is a new authenticator.
  challenge.step = 'enroll';
  challenge.replacing = true;
  return { user, step: 'enroll', recovered: true };
};
