import crypto from 'crypto';
import User from '../models/User.js';
import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import { sendEmail } from '../utils/mailer.js';
import { writeAuditLog } from '../utils/auditWriter.js';
import { MfaError, answerChallenge, createChallenge, getSetup, renewEmailCode } from '../services/mfaService.js';

const NO_ACCOUNT_HASH = await argon2.hash(crypto.randomBytes(32).toString('hex'));
// Public: it is also in the frontend. A token issued to any other app must not work here.
const GOOGLE_CLIENT_ID = '18571435798-8d935d3u3s4vqlg39gslfhr09oa3g6b5.apps.googleusercontent.com';

const isDev = () => process.env.NODE_ENV !== 'production' && !process.env.RENDER;

const sendEmailCode = (email, code) => {
  if (isDev()) console.log(`\n=== AKIRA SIGN-IN CODE (DEV ONLY) ===\nUser: ${email}\nCode: ${code}\n`);
  sendEmail({
    to: email,
    subject: '🔐 Confirm your AKIRA email',
    text: `Your code is: ${code}. You need it once, to set up your authenticator app.`
  }).catch((err) => console.error(`⚠️ Email delivery failed (${err.message}).`));
};

// Runs only after the password or Google step has passed.
const initiateMfa = (user, statusCode, res) => {
  const { id, step, emailCode } = createChallenge(user);
  if (emailCode) sendEmailCode(user.email, emailCode);

  res.status(statusCode).json({
    success: true,
    requireMfa: true,
    challengeId: id,
    step
  });
};

// Helper to set cookie and send response
export const sendTokenResponse = (user, statusCode, res, extra = {}) => {
  const token = jwt.sign({ id: user._id, role: user.role, v: user.sessionVersion || 0 }, process.env.JWT_SECRET, {
    expiresIn: '1h'
  });

  const isProduction = process.env.NODE_ENV === 'production' || !!process.env.RENDER;

  const options = {
    expires: new Date(Date.now() + 60 * 60 * 1000), // 1 hour
    httpOnly: true,
    sameSite: isProduction ? 'none' : 'lax',
    secure: isProduction,
    path: '/'
  };

  res
    .status(statusCode)
    .cookie('token', token, options)
    .json({
      success: true,
      token, // Keeping for transitional support
      user: {
        username: user.username,
        email: user.email,
        role: user.role,
        profilePicture: user.profilePicture
      },
      ...extra
    });
};

// 1. REGISTER
export const register = async (req, res) => {
  try {
    const { username, email: rawEmail, password } = req.body;
    const email = String(rawEmail).toLowerCase();

    // PASSWORD POLICY (Enforce: 8+ chars, 1 Upper, 1 Lower, 1 Number, 1 Special)
    const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[!@#$%^&*_\-\.]).{8,}$/;
    if (!passwordRegex.test(password)) {
      return res.status(400).json({
        error: 'Security Policy Violation: Password must be at least 8 characters long and include an Uppercase letter, a Lowercase letter, a Number, and a Special character (!@#$%^&*_-.).'
      });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) return res.status(400).json({ error: 'User already exists' });

    const passwordHash = await argon2.hash(password);
    // SECURITY FIX: Hardcode role to Developer to prevent Mass Assignment (Privilege Escalation)
    const newUser = new User({ username, email, passwordHash, role: 'Developer' });
    await newUser.save();

    // AUDIT LOG
    const logEntry = {
      action: 'USER_REGISTERED',
      actor: newUser._id,
      actorDisplay: newUser.username,
      ipAddress: req.ip,
      details: { email: newUser.email }
    };

    await writeAuditLog(logEntry);

    console.log(`User Registered! Initiating Identity Verification for: ${email}`);
    initiateMfa(newUser, 201, res);
  } catch (error) {
    if (error.code === 11000) return res.status(400).json({ error: 'That username is taken' });
    console.error("Register Error:", error);
    res.status(500).json({ error: 'Registration failed' });
  }
};

// 2. LOGIN (With Fail-Safe)
export const login = async (req, res) => {
  try {
    const { email: rawEmail, password } = req.body || {};
    const email = String(rawEmail).toLowerCase();
    const user = await User.findOne({ email });

    // Same work and same answer whether or not the account exists
    const isMatch = await argon2.verify(user?.passwordHash || NO_ACCOUNT_HASH, String(password));
    if (!user || !isMatch) {
      await writeAuditLog({ action: 'LOGIN_FAILED', actorDisplay: email.slice(0, 100), ipAddress: req.ip });
      return res.status(401).json({ error: 'The email or password is wrong' });
    }

    console.log(`Login Authorized! Initiating Identity Verification for: ${email}`);
    initiateMfa(user, 200, res);
  } catch (error) {
    console.error("Login Error:", error);
    res.status(500).json({ error: 'Login Error' });
  }
};

const mfaFailure = (res, error, fallback) => {
  if (error instanceof MfaError) return res.status(error.status).json({ error: error.message });
  console.error(`${fallback}:`, error);
  res.status(500).json({ error: fallback });
};

// 3. VERIFY MFA (emailed code, authenticator code or recovery code, whichever the challenge expects)
export const verifyMFA = async (req, res) => {
  try {
    const { challengeId, code } = req.body;
    const { user, step, rejected, remaining, recovered, recoveryCodes } = await answerChallenge(challengeId, code);

    const audit = (action, details = {}) => writeAuditLog({
      action,
      actor: user._id,
      actorDisplay: user.username,
      ipAddress: req.ip,
      details: { email: user.email, ...details }
    });

    if (rejected) {
      await audit('MFA_FAILED', { remaining });
      return res.status(400).json({ error: `That code did not match. ${remaining} attempts left.` });
    }
    if (recovered) await audit('MFA_RECOVERY_CODE_USED');
    if (step) return res.json({ success: true, step });

    if (recoveryCodes) await audit('MFA_ENROLLED');
    await audit('USER_LOGIN_SUCCESS');
    sendTokenResponse(user, 200, res, { recoveryCodes });
  } catch (error) {
    mfaFailure(res, error, 'Verification failed');
  }
};

// 3b. AUTHENTICATOR SETUP (the QR code contents)
export const setupMFA = async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store').json({ success: true, ...await getSetup(req.body.challengeId) });
  } catch (error) {
    mfaFailure(res, error, 'Authenticator setup failed');
  }
};

// 3c. 🔄 RESEND THE EMAILED CODE
export const resendMFA = async (req, res) => {
  try {
    const { userId, emailCode } = renewEmailCode(req.body.challengeId);
    const user = await User.findById(userId);
    if (!user) throw new MfaError(400, 'This sign-in has expired. Start again.');
    sendEmailCode(user.email, emailCode);
    res.json({ success: true });
  } catch (error) {
    mfaFailure(res, error, 'Failed to resend verification code');
  }
};

// 4. 🚀 GOOGLE ACCESS (Server-side Verified)
export const googleAccess = async (req, res) => {
  try {
    const { accessToken, profilePicture: picture } = req.body || {};
    if (typeof accessToken !== 'string' || !accessToken) {
      return res.status(401).json({ success: false, error: 'Missing Google access token' });
    }

    const infoRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`);
    const info = infoRes.ok ? await infoRes.json() : null;
    if (!info?.email || info.aud !== (process.env.GOOGLE_CLIENT_ID || GOOGLE_CLIENT_ID) || String(info.email_verified) !== 'true') {
      return res.status(401).json({ success: false, error: 'Google did not confirm this sign in' });
    }
    // The address comes from Google, never from the request
    const email = info.email.toLowerCase();
    const profilePicture = typeof picture === 'string' && picture.startsWith('https://') ? picture : undefined;

    // A. Check if user exists
    let user = await User.findOne({ email });

    // B. If NOT exist, Create them (Auto-Register)
    if (!user) {
      const shortName = email.split('@')[0];
      const username = await User.exists({ username: shortName }) ? email : shortName;
      // We set a random password because they will login via Google anyway
      const randomPass = await argon2.hash(crypto.randomBytes(32).toString('hex'));

      user = new User({
        username,
        email,
        passwordHash: randomPass,
        role: 'Developer',
        profilePicture: profilePicture // Save Google picture if new
      });
      await user.save();
      console.log(`New Google User Created: ${email}`);
    } else {
      console.log(`User Found via Google: ${email}`);
      // IF existing user doesn't have a picture, sync with Google
      if (profilePicture && !user.profilePicture) {
        user.profilePicture = profilePicture;
        await user.save();
        console.log(`🔄 Synced Google Picture for ${email}`);
      }
    }

    console.log(`Google Auth Authorized! Initiating Identity Verification for: ${email}`);
    initiateMfa(user, 200, res);
  } catch (error) {
    console.error("Google Auth Error:", error);
    res.status(500).json({ success: false, error: 'Google Login Failed' });
  }
};

// 5. GET CURRENT USER (For Refresh)
export const getMe = async (req, res) => {
  try {
    // req.user is set by the verifyToken middleware
    const user = await User.findById(req.user.id).select('-passwordHash');
    if (!user) return res.status(404).json({ success: false, error: 'User not found' });

    res.json({ success: true, user });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Server Error' });
  }
};

// 6. LOGOUT
export const logout = async (req, res) => {
  const isProduction = process.env.NODE_ENV === 'production' || !!process.env.RENDER;
  res.cookie('token', 'none', {
    expires: new Date(Date.now() + 5 * 1000), // 5 seconds
    httpOnly: true,
    sameSite: isProduction ? 'none' : 'lax',
    secure: isProduction,
    path: '/'
  });

  res.status(200).json({ success: true, message: 'Logged out successfully' });
};