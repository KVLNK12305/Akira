// Attacks the running server the way docs describe. It tampers with the ledger, so it only accepts a local database.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const { hostname } = new URL(process.env.MONGO_URI || 'mongodb://unset');
if (!['127.0.0.1', 'localhost'].includes(hostname)) {
  console.error('Set MONGO_URI to a disposable local database. This test deletes ledger entries.');
  process.exit(1);
}
process.env.MASTER_KEY = crypto.randomBytes(32).toString('hex');
process.env.JWT_SECRET = 'test-only-secret';
process.env.TOKEN_SECRET = '';
process.env.NODE_ENV = 'development';
process.env.PORT = process.env.TEST_PORT || '5098';
for (const name of ['BREVO_API_KEY', 'RESEND_API_KEY', 'EMAIL_USER', 'EMAIL_PASS', 'BREVO_SENDER_EMAIL']) process.env[name] = '';

const { default: mongoose } = await import('mongoose');
const { default: jwt } = await import('jsonwebtoken');
const { default: argon2 } = await import('argon2');
const { generateSecret, generateSync } = await import('otplib');
const log = console.log;
console.log = () => {};
console.error = () => {};

await mongoose.connect(process.env.MONGO_URI);
await mongoose.connection.dropDatabase();
// Earlier releases left this non-unique index behind
await mongoose.connection.collection('auditlogs').createIndex({ sequenceNumber: 1 });

await import('./index.js');
const [User, APIKey, AuditLog, AuditHead, RiskEvent, EphemeralToken] = (await Promise.all(
  ['User', 'APIKey', 'AuditLog', 'AuditHead', 'RiskEvent', 'EphemeralToken'].map((m) => import(`./src/models/${m}.js`))
)).map((m) => m.default);
const { writeAuditLog } = await import('./src/utils/auditWriter.js');
const { checkAuditChainIntegrity } = await import('./src/mcp/audit.js');
const { encrypt } = await import('./src/utils/crypto.js');
const { getGeoLocation } = await import('./src/services/threatIntelService.js');
await AuditLog.init();

const base = `http://127.0.0.1:${process.env.PORT}/api`;
const call = async (method, path, { as, body, ip = '10.1.1.1' } = {}) => {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip, ...(as && { authorization: `Bearer ${as}` }) },
    body: body && JSON.stringify(body)
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = { text }; }
  return { ...(Array.isArray(json) ? { list: json } : json), status: res.status };
};
const get = (path, as) => call('GET', path, { as });
const post = (path, as, body, ip) => call('POST', path, { as, body, ip });

const password = 'Str0ng!Passw0rd';
const passwordHash = await argon2.hash(password);
const person = async (username, role) => {
  const user = await User.create({ username, email: `${username}@example.com`, passwordHash, role, isVerified: true });
  return { user, token: jwt.sign({ id: user._id, role }, process.env.JWT_SECRET) };
};
const machine = async (owner, scopes, extra = {}) => {
  const made = await post('/keys/generate', owner.token, { name: `m-${crypto.randomUUID().slice(0, 8)}`, scopes, ...extra });
  assert.ok(made.apiKey, JSON.stringify(made));
  const id = String((await APIKey.findOne().sort({ _id: -1 }))._id);
  return { id, secret: made.apiKey };
};
const issue = async (m, ip) => {
  const issued = await post('/v1/token/issue', m.secret, {}, ip);
  assert.equal(issued.status, 201, JSON.stringify(issued));
  return issued;
};
const rpc = (token, method, params) => post('/v1/mcp', token, { jsonrpc: '2.0', id: 1, method, params });
const chain = async () => { const c = await checkAuditChainIntegrity(); return c.issues.map((i) => i.reason); };

let failed = 0;
const check = async (name, run) => {
  try { await run(); log(`PASS ${name}`); } catch (err) { failed++; log(`FAIL ${name}\n`, err); }
};

const admin = await person('root', 'Admin');
const auditor = await person('audrey', 'Auditor');
const alice = await person('alice', 'Developer');
const bob = await person('bob', 'Developer');

await check('machines: tokens follow their root key and are scored', async () => {
  const m = await machine(alice, ['ledger:read']);
  const { token } = await issue(m);
  const before = await RiskEvent.countDocuments({ apiKey: m.id });
  assert.equal((await get('/v1/ledger/transactions', token)).status, 200);
  assert.equal(await RiskEvent.countDocuments({ apiKey: m.id }), before + 1);

  await call('GET', '/v1/ledger/transactions', { as: token, ip: '10.9.9.9' });
  const last = await RiskEvent.findOne({ apiKey: m.id }).sort({ _id: -1 });
  assert.ok(last.signals.some((s) => s.signal === 'TOKEN_REPLAY'), 'a copied token is noticed');

  const rotated = await machine(alice, ['ledger:read']);
  const old = await issue(rotated);
  const { status } = await post(`/keys/${rotated.id}/rotate`, alice.token);
  assert.ok(status < 300);
  assert.equal((await get('/v1/ledger/transactions', old.token)).status, 401);

  const deleted = await machine(alice, ['ledger:read']);
  const orphan = await issue(deleted);
  assert.equal((await call('DELETE', `/keys/${deleted.id}`, { as: alice.token })).status, 200);
  assert.equal((await get('/v1/ledger/transactions', orphan.token)).status, 401);
});

await check('machines: only the owner or an admin revokes a token', async () => {
  const { jti } = await issue(await machine(alice, ['ledger:read']));
  assert.equal((await post('/v1/token/revoke', bob.token, { jti })).status, 404);
  assert.equal((await post('/v1/token/revoke', bob.token, { jti: { $ne: null } })).status, 400);
  assert.equal((await post('/v1/token/revoke', alice.token, { jti })).status, 200);
});

await check('machines: attestation failures refuse the key', async () => {
  const swapped = await machine(alice, ['ledger:read']);
  const [iv, authTag, encryptedKey] = encrypt('akira_some_other_key', process.env.MASTER_KEY).split(':');
  await APIKey.updateOne({ _id: swapped.id }, { encryptedKey, iv, authTag });
  assert.ok([401, 403].includes((await get('/v1/ledger/transactions', swapped.secret)).status));

  const good = await machine(alice, ['ledger:read']);
  for (let i = 0; i < 20; i++) assert.equal((await get('/v1/ledger/transactions', good.secret)).status, 200, `request ${i}`);
});

await check('machines: unknown addresses get no invented location', () => {
  assert.equal(getGeoLocation('8.8.8.8').latitude, undefined);
});

await check('mcp: one owner cannot read another', async () => {
  const mine = await machine(alice, ['mcp:nhi:read', 'mcp:risk:read', 'mcp:baseline:read', 'read:data']);
  const theirs = await machine(bob, ['ledger:read']);
  await get('/v1/ledger/transactions', theirs.secret);
  const incident = await RiskEvent.findOne({ apiKey: theirs.id });
  // Each refusal costs the caller risk, so every probe gets a fresh token and score
  const probe = async (method, params) => {
    await APIKey.updateOne({ _id: mine.id }, { status: 'ACTIVE', isActive: true, riskScore: 0 });
    return rpc((await issue(mine)).token, method, params);
  };
  const names = [bob.user.username, 'bob@example.com', (await APIKey.findById(theirs.id)).name];
  for (const [method, params] of [
    ['tools/call', { name: 'get_nhi_profile', arguments: { keyId: theirs.id } }],
    ['resources/read', { uri: `nhi://${theirs.id}` }],
    ['resources/read', { uri: `risk://${theirs.id}` }],
    ['resources/read', { uri: `baseline://${theirs.id}` }],
    ['resources/read', { uri: `incident://${incident._id}` }]
  ]) {
    const reply = await probe(method, params);
    assert.ok(reply.error, `${method} ${JSON.stringify(params)}`);
    assert.ok(!names.some((n) => JSON.stringify(reply).includes(n)), `the refusal names nobody: ${JSON.stringify(reply)}`);
  }
  const events = await probe('tools/call', { name: 'get_risk_events', arguments: {} });
  assert.ok(events.result, JSON.stringify(events));
  assert.ok(!names.some((n) => JSON.stringify(events).includes(n)));
  const rows = JSON.parse(events.result.content[0].text).events;
  const own = await APIKey.find({ owner: alice.user._id }).distinct('_id');
  assert.ok(rows.length && rows.every((e) => own.some((id) => id.equals(e.keyId))));

  const self = await probe('resources/read', { uri: `risk://${mine.id}` });
  assert.ok(self.result, JSON.stringify(self));
});

await check('mcp: resources need the scope of the tool behind them', async () => {
  const m = await machine(alice, ['ledger:read']);
  const reply = await rpc((await issue(m)).token, 'resources/read', { uri: `nhi://${m.id}` });
  assert.equal(reply.error?.data?.code, 'INSUFFICIENT_SCOPE');
});

await check('mcp: resources are rate limited like tools', async () => {
  const m = await machine(alice, ['mcp:nhi:read', 'read:data']);
  const { token } = await issue(m);
  let limited = false;
  for (let i = 0; i < 130 && !limited; i++) limited = (await rpc(token, 'resources/read', { uri: `nhi://${m.id}` })).error?.code === 429;
  assert.ok(limited);
});

await check('mcp: the stream and the ledger check need a sign-in', async () => {
  assert.equal((await get('/v1/mcp/sse')).status, 401);
  assert.equal((await get('/v1/mcp/audit/verify-chain')).status, 401);
  assert.equal((await rpc(null, 'tools/call', { name: 'constructor', arguments: {} })).error !== undefined, true);
});

await check('people: a developer sees and controls only their own machines', async () => {
  const theirs = await machine(bob, ['ledger:read'], { simulationEligible: true });
  await get('/v1/ledger/transactions', theirs.secret);
  const seen = await get('/v1/risk/events?limit=500', alice.token);
  const own = new Set((await APIKey.find({ owner: alice.user._id })).map((k) => String(k._id)));
  assert.ok(seen.events.length && seen.events.every((e) => !e.apiKey || own.has(e.apiKey._id)));
  assert.ok((await get('/v1/risk/events?limit=500', auditor.token)).events.some((e) => e.apiKey?._id === theirs.id));
  assert.ok((await get('/v1/risk/profiles', alice.token)).list.every((p) => p.apiKey && own.has(p.apiKey._id)));
  assert.equal((await post(`/v1/risk/containment/${theirs.id}/quarantine`, alice.token, {})).status, 404);
  assert.equal((await post(`/v1/risk/containment/${theirs.id}/quarantine`, auditor.token, {})).status, 404);
  assert.equal((await post('/v1/risk/simulate-attack', alice.token, { keyId: theirs.id })).status, 404);

  assert.equal((await post(`/v1/risk/containment/${theirs.id}/quarantine`, bob.token, {})).status, 200);
  assert.equal((await post(`/v1/risk/containment/${theirs.id}/release`, bob.token, {})).status, 403);
  assert.equal((await post(`/v1/risk/containment/${theirs.id}/release`, admin.token, {})).status, 200);
});

await check('people: drills need a machine issued for drills, and leave no breach record', async () => {
  const real = await machine(alice, ['payment:initiate', 'payment:settle']);
  assert.equal((await post('/v1/risk/simulate-attack', alice.token, { keyId: real.id })).status, 403);
  const target = await machine(alice, ['payment:initiate', 'payment:settle'], { simulationEligible: true });
  const drill = await post('/v1/risk/simulate-attack', alice.token, { keyId: target.id, attackScenario: 'COMPROMISED_KEY_BREACH' });
  assert.equal(drill.status, 200, JSON.stringify(drill));
  assert.equal(drill.assessment.action, 'CONTAINED');
  await post(`/v1/risk/containment/${target.id}/release`, admin.token, {});
  assert.equal((await get('/v1/secret-report', target.secret)).status, 200, 'a released machine works again');
});

await check('people: policies are for admins, and only known fields change', async () => {
  const body = { name: 'Late settlements', conditions: { riskThreshold: 99 } };
  assert.equal((await post('/v1/policies', alice.token, body)).status, 403);
  const made = await post('/v1/policies', admin.token, body);
  assert.ok(made.status < 300, JSON.stringify(made));
  const id = made._id || made.policy._id;
  assert.equal((await call('PUT', `/v1/policies/${id}`, { as: alice.token, body: { enabled: false } })).status, 403);
  await call('PUT', `/v1/policies/${id}`, { as: admin.token, body: { enabled: false, createdBy: bob.user._id } });
  const [saved] = (await get('/v1/policies', admin.token)).list;
  assert.equal(saved.enabled, false);
  assert.equal(saved.createdBy._id, String(admin.user._id));
  assert.ok(!JSON.stringify(saved).includes('@example.com'));
});

await check('people: names and scopes are validated', async () => {
  for (const body of [{ name: '<img src=x>' }, { name: 'ok', scopes: ['mcp:admin'] }, { name: 'ok', scopes: 'read:data' }, {}]) {
    assert.equal((await post('/keys/generate', alice.token, body)).status, 400, JSON.stringify(body));
  }
});

await check('people: role changes, access requests and deletion work and are recorded', async () => {
  const carol = await person('carol', 'Developer');
  assert.equal((await call('PUT', `/users/${carol.user._id}/role`, { as: admin.token, body: { role: 'Emperor' } })).status, 400);
  const changed = await call('PUT', `/users/${carol.user._id}/role`, { as: admin.token, body: { role: 'Auditor' } });
  assert.equal(changed.status, 200, JSON.stringify(changed));

  const asked = await post('/access/request', bob.token, { requestedRole: 'Auditor', reason: 'Quarterly review' });
  assert.ok(asked.status < 300, JSON.stringify(asked));
  const { default: AccessRequest } = await import('./src/models/AccessRequest.js');
  const { _id } = await AccessRequest.findOne({ user: bob.user._id });
  assert.equal((await call('PUT', `/access/request/${_id}`, { as: bob.token, body: { status: 'APPROVED' } })).status, 403);
  const decide = () => call('PUT', `/access/request/${_id}`, { as: admin.token, body: { status: 'APPROVED' } });
  assert.deepEqual((await Promise.all([decide(), decide()])).map((r) => r.status).sort(), [200, 404]);

  const gone = await call('DELETE', `/users/${carol.user._id}`, { as: admin.token, body: { sudoPassword: password } });
  assert.equal(gone.status, 200, JSON.stringify(gone));
  const actions = await AuditLog.distinct('action');
  for (const a of ['USER_ROLE_CHANGED', 'ACCESS_REQUEST_APPROVED']) assert.ok(actions.includes(a), a);
});

await check('sign-in: the answer does not reveal which accounts exist, and guessing is limited', async () => {
  const wrong = await post('/auth/login', null, { email: 'alice@example.com', password: 'nope' });
  const nobody = await post('/auth/login', null, { email: 'nobody@example.com', password: 'nope' });
  assert.deepEqual(wrong, nobody);
  assert.equal(wrong.status, 401);
  for (let i = 0; i < 9; i++) await post('/auth/login', null, { email: 'alice@example.com', password: 'nope' });
  assert.equal((await post('/auth/login', null, { email: 'alice@example.com', password })).status, 429);
  assert.equal((await post('/auth/login', null, { email: 'alice@example.com', password }, '10.2.2.2')).status, 200, 'others are not locked out');
});

await check('sign-in: Google needs a token issued to this app', async () => {
  const realFetch = globalThis.fetch;
  let info = { aud: 'another-app', email: 'root@example.com', email_verified: 'true' };
  globalThis.fetch = (url, ...rest) => (String(url).includes('googleapis.com') ? Promise.resolve(Response.json(info)) : realFetch(url, ...rest));
  try {
    assert.equal((await post('/auth/google', null, { email: 'root@example.com' })).status, 401);
    assert.equal((await post('/auth/google', null, { email: 'root@example.com', accessToken: 'x' })).status, 401);
    info = { aud: '18571435798-8d935d3u3s4vqlg39gslfhr09oa3g6b5.apps.googleusercontent.com', email: 'gina@example.com', email_verified: 'true' };
    const ok = await post('/auth/google', null, { email: 'root@example.com', accessToken: 'x' });
    assert.ok(ok.challengeId && !ok.token, JSON.stringify(ok));
    assert.ok(await User.exists({ email: 'gina@example.com' }), 'the address comes from Google');
  } finally {
    globalThis.fetch = realFetch;
  }
});

await check('sign-in: a password change needs a code and ends other sessions', async () => {
  const secret = generateSecret();
  await User.updateOne({ _id: bob.user._id }, { mfaEnabled: true, mfaSecret: encrypt(secret, process.env.MASTER_KEY) });
  const change = (code) => post('/users/change-password', bob.token, { code, newPassword: 'N3w!Passw0rd' });
  const code = generateSync({ secret });
  assert.equal((await change(code === '000000' ? '000001' : '000000')).status, 400);
  assert.equal((await change({ $ne: null })).status, 400);
  const done = await change(code);
  assert.equal(done.status, 200, JSON.stringify(done));
  assert.equal((await get('/auth/me', bob.token)).status, 401);
  assert.equal((await get('/auth/me', done.token)).status, 200);
  assert.equal((await post('/auth/login', null, { email: 'bob@example.com', password: 'N3w!Passw0rd' })).status, 200);
});

await check('ledger: everything above left one valid chain, and a filtered export says so', async () => {
  assert.deepEqual(await chain(), []);
  const exported = await get('/audit-logs/export?format=json', alice.token);
  assert.equal(exported.status, 200, JSON.stringify(exported).slice(0, 300));
  assert.ok(/VERIFIED|INTACT/.test(JSON.stringify(exported)), JSON.stringify(exported).slice(0, 600));
});

await check('ledger: odd details verify, and one failed write does not stop the next', async () => {
  await writeAuditLog({ action: 'ODD', details: { a: {}, b: undefined, c: [], when: new Date(), id: new mongoose.Types.ObjectId() } });
  const { create } = AuditLog;
  AuditLog.create = () => Promise.reject(new Error('disk full'));
  await assert.rejects(writeAuditLog({ action: 'LOST' }));
  AuditLog.create = create;
  await Promise.all(Array.from({ length: 10 }, (_, i) => writeAuditLog({ action: 'PARALLEL', details: { i } })));
  assert.deepEqual(await chain(), []);
});

await check('ledger: entries are append-only and numbers are unique', async () => {
  const entry = await AuditLog.findOne();
  await assert.rejects(AuditLog.updateOne({ _id: entry._id }, { action: 'X' }));
  await assert.rejects(AuditLog.deleteOne({ _id: entry._id }));
  await assert.rejects(AuditLog.deleteMany({}));
  entry.action = 'X';
  await assert.rejects(entry.save());
  const { _id, ...copy } = await AuditLog.findOne().lean();
  await assert.rejects(AuditLog.collection.insertOne(copy), { code: 11000 });
});

await check('ledger: edits, removals and forged heads are all detected', async () => {
  const raw = AuditLog.collection;
  const heads = AuditHead.collection;
  const sorted = await raw.find().sort({ sequenceNumber: 1 }).toArray();
  const without = async (entry, reason) => {
    await raw.deleteOne({ _id: entry._id });
    assert.ok((await chain()).includes(reason), `${reason}: ${await chain()}`);
    await raw.insertOne(entry);
    assert.deepEqual(await chain(), []);
  };
  await without(sorted.at(-1), 'TRUNCATED');
  await without(sorted[0], 'SEQUENCE_GAP');
  await without(sorted[5], 'CHAIN_BREAK');

  await raw.updateOne({ _id: sorted[3]._id }, { $set: { action: 'EDITED' } });
  assert.ok((await chain()).includes('SIGNATURE_MISMATCH'));
  await raw.updateOne({ _id: sorted[3]._id }, { $set: { action: sorted[3].action } });

  const head = await heads.findOne();
  await heads.updateOne({}, { $set: { sequenceNumber: 1, signature: sorted[1].integritySignature } });
  assert.deepEqual(await chain(), ['HEAD_FORGED']);
  await heads.deleteMany({});
  assert.deepEqual(await chain(), ['HEAD_MISSING']);
  await heads.insertOne(head);

  await raw.deleteOne({ _id: sorted.at(-1)._id });
  await writeAuditLog({ action: 'AFTER_TRUNCATION' });
  assert.ok((await chain()).length, 'new entries do not paper over the hole');
});

await mongoose.connection.dropDatabase();
await mongoose.disconnect();
log(failed ? `${failed} CHECKS FAILED` : 'ALL SECURITY CHECKS PASSED');
process.exit(failed ? 1 : 0);
