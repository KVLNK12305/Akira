// Sign-in flow against a real database. Point MONGO_URI at a disposable one.
import assert from 'node:assert/strict';
import dotenv from 'dotenv';
import express from 'express';
import cookieParser from 'cookie-parser';
import mongoose from 'mongoose';
import { generateSync } from 'otplib';

dotenv.config();
process.env.MASTER_KEY ||= '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.JWT_SECRET ||= 'test-only-secret';
process.env.NODE_ENV = 'development';
for (const name of ['BREVO_API_KEY', 'RESEND_API_KEY', 'EMAIL_USER']) process.env[name] = ''; // Never send real mail

const { default: authRoutes } = await import('./src/routes/authRoutes.js');
const { default: User } = await import('./src/models/User.js');

let emailedCode;
const log = console.log;
console.log = (...args) => { emailedCode = String(args[0]).match(/Code: (\d{6})/)?.[1] ?? emailedCode; };
console.error = () => {};

await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/akira_db');
const app = express().use(express.json(), cookieParser()).use('/auth', authRoutes);
const server = app.listen(0, '127.0.0.1');
await new Promise((ready) => server.once('listening', ready));
const base = `http://127.0.0.1:${server.address().port}/auth`;

const post = async (path, body) => {
  const res = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, cookie: res.headers.get('set-cookie'), ...await res.json() };
};
const email = `mfa-${Date.now()}@example.com`;
const password = 'Str0ng!Passw0rd';
const login = () => post('/login', { email, password });
const verify = (challengeId, code) => post('/verify-mfa', { challengeId, code });
const now = () => Math.floor(Date.now() / 1000);
const wrong = (code) => (code === '000000' ? '000001' : '000000');
const reset = (fields = {}) => User.updateOne({ email }, { mfaAttempts: 0, ...fields });

const check = async (name, run) => { await run(); log(`PASS ${name}`); };
let secret, recovery;

try {
  await check('first sign-in: email, then authenticator, then a session', async () => {
    const start = await post('/register', { username: email, email, password });
    assert.equal(start.step, 'email');
    assert.equal((await post('/mfa-setup', { challengeId: start.challengeId })).status, 400, 'no QR before the inbox is proved');
    const bad = await verify(start.challengeId, wrong(emailedCode));
    assert.equal(bad.status, 400);
    assert.ok(!bad.cookie);
    const next = await verify(start.challengeId, emailedCode);
    assert.equal(next.step, 'enroll');
    assert.ok(!next.token && !next.cookie, 'an emailed code alone is not a session');
    ({ secret } = await post('/mfa-setup', { challengeId: start.challengeId }));
    const done = await verify(start.challengeId, generateSync({ secret }));
    assert.ok(done.token && done.cookie);
    recovery = done.recoveryCodes;
    assert.equal(new Set(recovery).size, 8);
    assert.equal((await verify(start.challengeId, generateSync({ secret }))).status, 400, 'a finished challenge is gone');
  });

  await check('secrets are protected at rest and never sent to clients', async () => {
    const raw = await User.collection.findOne({ email });
    assert.ok(!JSON.stringify(raw).includes(secret));
    assert.ok(!recovery.some((c) => JSON.stringify(raw).includes(c)));
    const plain = JSON.stringify(await User.findOne({ email }));
    assert.ok(!/mfaSecret|mfaRecoveryCodes|mfaLastStep/.test(plain));
  });

  await check('an account email cannot start or resend a challenge', async () => {
    assert.equal((await post('/resend-mfa', { email })).status, 400);
    assert.equal((await post('/verify-mfa', { email, otp: generateSync({ secret }) })).status, 400);
    assert.equal((await verify({ $ne: null }, '123456')).status, 400);
    const { challengeId } = await login();
    assert.equal((await verify(challengeId, { $ne: null })).status, 400);
    assert.equal((await post('/resend-mfa', { challengeId })).status, 400);
    assert.equal((await post('/mfa-setup', { challengeId })).status, 400);
  });

  await check('a code signs in once, even when sent twice together', async () => {
    await reset({ mfaLastStep: 0 });
    const [a, b] = [await login(), await login()];
    assert.equal(a.step, 'totp');
    const code = generateSync({ secret });
    const results = await Promise.all([verify(a.challengeId, code), verify(b.challengeId, code)]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
    assert.equal((await verify((await login()).challengeId, code)).status, 400);
  });

  await check('codes outside one step are refused', async () => {
    await reset({ mfaLastStep: 0 });
    const { challengeId } = await login();
    assert.equal((await verify(challengeId, generateSync({ secret, epoch: now() - 90 }))).status, 400);
    assert.equal((await verify(challengeId, generateSync({ secret, epoch: now() + 90 }))).status, 400);
  });

  await check('five guesses per account, across challenges and in parallel', async () => {
    await reset({ mfaLastStep: 0 });
    const starts = await Promise.all(Array.from({ length: 8 }, login));
    const code = generateSync({ secret, epoch: now() - 3600 });
    const results = await Promise.all(starts.map((s) => verify(s.challengeId, code)));
    assert.equal(results.filter((r) => r.status === 400).length, 5);
    assert.equal(results.filter((r) => r.status === 429).length, 3);
    const { challengeId } = await login();
    assert.equal((await verify(challengeId, generateSync({ secret }))).status, 429, 'the right code waits too');
    await User.updateOne({ email }, { mfaWindowEnds: new Date(0) });
    assert.equal((await verify(challengeId, generateSync({ secret }))).status, 200, 'and works after the window');
  });

  await check('a recovery code works once and replaces the authenticator', async () => {
    const { challengeId } = await login();
    const used = await verify(challengeId, recovery[0].toLowerCase());
    assert.equal(used.step, 'enroll');
    assert.ok(!used.token);
    assert.equal((await verify((await login()).challengeId, recovery[0])).status, 400);
    const setup = await post('/mfa-setup', { challengeId });
    assert.notEqual(setup.secret, secret);
    const done = await verify(challengeId, generateSync({ secret: setup.secret }));
    assert.ok(done.token);
    await reset({ mfaLastStep: 0 });
    const again = await login();
    assert.equal((await verify(again.challengeId, generateSync({ secret }))).status, 400, 'the old authenticator is dead');
    assert.equal((await verify(again.challengeId, recovery[1])).status, 400, 'and so are the old recovery codes');
  });
  log('ALL MFA SIGN-IN CHECKS PASSED');
} catch (err) {
  log('FAIL', err);
  process.exitCode = 1;
} finally {
  await User.deleteOne({ email });
  server.close();
  await mongoose.disconnect();
}
