import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { fresh, makeUser } from './helpers.js';

// Set before config.js loads (it reads the environment once).
process.env.GOOGLE_CLIENT_ID = 'test-client.apps.googleusercontent.com';
process.env.OWNER_EMAILS = 'owner@example.com';

// Local key pair stands in for Google's signing keys (Google's servers are not reachable in tests).
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const kid = 'test-kid-1';
const jwk = { ...publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' };
const CLIENT_ID = 'test-client.apps.googleusercontent.com';

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function signToken(claims = {}, { header = {}, key = privateKey } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const payload = { iss: 'https://accounts.google.com', aud: CLIENT_ID, sub: '1234567890', email: 'owner@example.com',
    email_verified: true, name: 'Owner', picture: 'https://lh3.example/p.jpg', iat: now, exp: now + 600, ...claims };
  const h = b64({ alg: 'RS256', kid, typ: 'JWT', ...header });
  const p = b64(payload);
  const sig = crypto.sign('RSA-SHA256', Buffer.from(`${h}.${p}`), key).toString('base64url');
  return `${h}.${p}.${sig}`;
}

let db; let signInWithGoogle; let setGoogleKeySource; let ownerEmailsFn; let configRef;
before(async () => {
  ({ db } = await fresh());
  ({ signInWithGoogle } = await import('../src/services/google-auth.js'));
  ({ setGoogleKeySource } = await import('../src/services/google.js'));
  ({ config: configRef } = await import('../src/config.js'));
  setGoogleKeySource(async () => [jwk]);
});
beforeEach(async () => { ({ db } = await fresh()); setGoogleKeySource(async () => [jwk]); });

test('valid token creates a Google-only account with a wallet', async () => {
  const r = await signInWithGoogle({ credential: signToken({ email: 'fan@example.com', sub: 'sub-fan' }) });
  assert.equal(r.created, true);
  assert.equal(r.user.role, 'user');
  assert.equal(r.user.emailVerified, true);
  assert.ok(r.token.length > 20);
  const u = db.prepare('SELECT * FROM users WHERE email=?').get('fan@example.com');
  assert.equal(u.google_sub, 'sub-fan');
  assert.equal(u.password_hash, 'google-only');
  assert.ok(db.prepare('SELECT 1 FROM dricoin_wallets WHERE user_id=?').get(u.id));
});

test('owner email becomes super_admin on first Google sign-in', async () => {
  const r = await signInWithGoogle({ credential: signToken() });
  assert.equal(r.user.role, 'super_admin');
  const log = db.prepare("SELECT action FROM audit_logs WHERE action='owner.granted'").all();
  assert.equal(log.length, 1);
});

test('existing password account with same verified email is linked, not duplicated', async () => {
  const id = makeUser(db, { email: 'fan@example.com' });
  const r = await signInWithGoogle({ credential: signToken({ email: 'fan@example.com', sub: 'sub-link' }) });
  assert.equal(r.linked, true);
  assert.equal(r.created, false);
  assert.equal(r.user.id, id);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM users WHERE email=?').get('fan@example.com').n, 1);
  assert.equal(db.prepare('SELECT google_sub FROM users WHERE id=?').get(id).google_sub, 'sub-link');
});

test('existing owner account is promoted to super_admin on Google sign-in', async () => {
  const id = makeUser(db, { email: 'owner@example.com', role: 'user' });
  const r = await signInWithGoogle({ credential: signToken() });
  assert.equal(r.user.id, id);
  assert.equal(r.user.role, 'super_admin');
});

test('existing super_admin is NOT demoted by Google sign-in when not an owner', async () => {
  makeUser(db, { email: 'staff@example.com', role: 'super_admin' });
  const r = await signInWithGoogle({ credential: signToken({ email: 'staff@example.com', sub: 'sub-staff' }) });
  assert.equal(r.user.role, 'super_admin');
});

test('suspended account is refused', async () => {
  const id = makeUser(db, { email: 'sus@example.com' });
  db.prepare("UPDATE users SET status='suspended' WHERE id=?").run(id);
  await assert.rejects(signInWithGoogle({ credential: signToken({ email: 'sus@example.com', sub: 'sub-sus' }) }),
    (e) => e.code === 'ACCOUNT_SUSPENDED');
});

test('token signed by another key is rejected', async () => {
  const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  await assert.rejects(signInWithGoogle({ credential: signToken({}, { key: other }) }), (e) => e.code === 'GOOGLE_TOKEN_INVALID');
});

test('wrong audience, wrong issuer, expired and unverified email are rejected', async () => {
  await assert.rejects(signInWithGoogle({ credential: signToken({ aud: 'someone-else' }) }), (e) => e.code === 'GOOGLE_TOKEN_INVALID');
  await assert.rejects(signInWithGoogle({ credential: signToken({ iss: 'https://evil.example' }) }), (e) => e.code === 'GOOGLE_TOKEN_INVALID');
  await assert.rejects(signInWithGoogle({ credential: signToken({ exp: Math.floor(Date.now() / 1000) - 60 }) }), (e) => e.code === 'GOOGLE_TOKEN_INVALID');
  await assert.rejects(signInWithGoogle({ credential: signToken({ email_verified: false }) }), (e) => e.code === 'EMAIL_NOT_VERIFIED');
});

test('malformed and oversized credentials are rejected without crashing', async () => {
  for (const bad of ['', 'a.b', 'not-a-jwt', 'x'.repeat(5000), 123]) {
    await assert.rejects(signInWithGoogle({ credential: bad }), (e) => e.status === 401 || e.status === 400);
  }
  // alg none is refused even if the rest looks valid
  const h = b64({ alg: 'none', kid });
  await assert.rejects(signInWithGoogle({ credential: `${h}.${b64({ aud: CLIENT_ID })}.` }), (e) => e.code === 'GOOGLE_TOKEN_INVALID');
});

test('a second Google sign-in reuses the same account', async () => {
  const a = await signInWithGoogle({ credential: signToken({ email: 'again@example.com', sub: 'sub-again' }) });
  const b = await signInWithGoogle({ credential: signToken({ email: 'again@example.com', sub: 'sub-again' }) });
  assert.equal(a.user.id, b.user.id);
  assert.equal(b.created, false);
});

test('keys are refreshed once when a new key id appears', async () => {
  let calls = 0;
  setGoogleKeySource(async () => { calls += 1; return calls === 1 ? [] : [jwk]; });
  const r = await signInWithGoogle({ credential: signToken({ email: 'rot@example.com', sub: 'sub-rot' }) });
  assert.equal(r.created, true);
  assert.equal(calls, 2);
});
