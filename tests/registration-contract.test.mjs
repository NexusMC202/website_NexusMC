import test from 'node:test';
import assert from 'node:assert/strict';
import {registrationFixture} from './helpers/registration-contract-fixture.mjs';

const cookieOf = response => response.headers.get('set-cookie')?.split(';')[0];
const count = (f, table) => f.sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get().n;

test('actual registration accepts no nickname and session continues to separate setup', async () => {
 const f = await registrationFixture();
 try {
  const fields = await f.challenge(1);
  assert.equal('minecraftNick' in fields, false);
  const response = await f.registration.POST(f.request('/register', fields));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.match(response.headers.get('set-cookie'), /HttpOnly; Secure; SameSite=Lax/);
  const body = await response.json();
  assert.equal(body.user.profileCompleted, false);
  assert.equal(body.user.minecraftNick, '');
  assert.equal(f.effects.whitelist, 0);
  const cookie = cookieOf(response);
  const pending = await f.setup.GET(f.request('/setup', undefined, cookie));
  assert.equal((await pending.json()).profileCompleted, false);
  const saved = await f.setup.POST(f.request('/setup', {minecraftNick: 'Synthetic_User'}, cookie));
  assert.equal(saved.status, 200);
  assert.equal((await saved.json()).profileCompleted, true);
  assert.equal(f.effects.whitelist, 1); // Disabled fake adapter only, never a real provider.
  assert.equal((await (await f.setup.GET(f.request('/setup', undefined, cookie))).json()).minecraftNick, 'Synthetic_User');
  assert.equal(count(f, 'users'), 1);
 } finally { f.close(); }
});

test('multiple incomplete profiles and case-insensitive competing nickname claims', async () => {
 const f = await registrationFixture();
 try {
  const a = await f.registration.POST(f.request('/register', await f.challenge(2)));
  const b = await f.registration.POST(f.request('/register', await f.challenge(3)));
  assert.equal(a.status, 200); assert.equal(b.status, 200);
  assert.equal(f.sqlite.prepare("SELECT count(*) n FROM users WHERE minecraft_nick='' AND username IS NULL").get().n, 2);
  const responses = await Promise.all([
   f.setup.POST(f.request('/setup', {minecraftNick: 'Same_User'}, cookieOf(a))),
   f.setup.POST(f.request('/setup', {minecraftNick: 'same_user'}, cookieOf(b))),
  ]);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
  assert.equal(f.sqlite.prepare("SELECT count(*) n FROM users WHERE lower(minecraft_nick)='same_user'").get().n, 1);
  assert.equal(f.sqlite.prepare("SELECT count(*) n FROM users WHERE minecraft_nick=''").get().n, 1);
  assert.equal(f.effects.whitelist, 1);
 } finally { f.close(); }
});

test('same-account concurrent setup and retry do not assign a second nickname', async () => {
 const f = await registrationFixture();
 try {
  const created = await f.registration.POST(f.request('/register', await f.challenge(14)));
  const cookie = cookieOf(created);
  const results = await Promise.all([
   f.setup.POST(f.request('/setup', {minecraftNick: 'First_User'}, cookie)),
   f.setup.POST(f.request('/setup', {minecraftNick: 'Second_User'}, cookie)),
  ]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  const nickname = f.sqlite.prepare('SELECT minecraft_nick FROM users').get().minecraft_nick;
  assert.ok(['First_User', 'Second_User'].includes(nickname));
  assert.equal((await f.setup.POST(f.request('/setup', {minecraftNick: 'Third_User'}, cookie))).status, 409);
  assert.equal(f.sqlite.prepare('SELECT minecraft_nick FROM users').get().minecraft_nick, nickname);
  assert.equal(f.effects.whitelist, 1);
 } finally { f.close(); }
});

test('concurrent confirmation consumes one challenge and creates one session', async () => {
 const f = await registrationFixture();
 try {
  const fields = await f.challenge(4);
  const replies = await Promise.all([f.registration.POST(f.request('/register', fields)), f.registration.POST(f.request('/register', fields))]);
  assert.equal(replies.filter(r => r.status === 200).length, 1);
  assert.ok(replies.every(r => [200, 400, 409].includes(r.status)));
  assert.equal(count(f, 'users'), 1); assert.equal(count(f, 'sessions'), 1);
  assert.equal(count(f, 'account_device_links'), 1); assert.equal(count(f, 'email_verification_codes'), 0);
  assert.equal((await f.registration.POST(f.request('/register', fields))).status, 400);
 } finally { f.close(); }
});

test('invalid code, expired challenge and changed device/IP create no account', async () => {
 const f = await registrationFixture();
 try {
  const fields = await f.challenge(5);
  assert.equal((await f.registration.POST(f.request('/register', {...fields, verificationCode: '246801'}))).status, 400);
  assert.equal((await f.registration.POST(f.request('/register', {...fields, deviceId: 'different-device-123456'}))).status, 403);
  assert.equal((await f.registration.POST(f.request('/register', fields, undefined, '192.0.2.46'))).status, 403);
  await f.DB.prepare('UPDATE email_verification_codes SET expires_at=0').run();
  assert.equal((await f.registration.POST(f.request('/register', fields))).status, 400);
  assert.equal(count(f, 'users'), 0); assert.equal(count(f, 'sessions'), 0);
  assert.equal(f.effects.whitelist, 0);
 } finally { f.close(); }
});

test('a failure inside registration batch rolls back account, session and consumed challenge', async () => {
 const f = await registrationFixture();
 try {
  const fields = await f.challenge(6);
  f.sqlite.exec("CREATE TRIGGER fail_session BEFORE INSERT ON sessions BEGIN SELECT RAISE(ABORT,'synthetic session failure'); END");
  assert.equal((await f.registration.POST(f.request('/register', fields))).status, 500);
  assert.equal(count(f, 'users'), 0); assert.equal(count(f, 'sessions'), 0);
  assert.equal(count(f, 'account_device_links'), 0); assert.equal(count(f, 'email_verification_codes'), 1);
  f.sqlite.exec('DROP TRIGGER fail_session');
  assert.equal((await f.registration.POST(f.request('/register', fields))).status, 200);
 } finally { f.close(); }
});

test('setup rejects no session, expired session, revoked user and cross-origin writes', async () => {
 const f = await registrationFixture();
 try {
  assert.equal((await f.setup.POST(f.request('/setup', {minecraftNick: 'Bad_User'}))).status, 401);
  const created = await f.registration.POST(f.request('/register', await f.challenge(7)));
  const cookie = cookieOf(created);
  const foreign = f.request('/setup', {minecraftNick: 'Bad_User'}, cookie);
  foreign.headers.set('origin', 'https://other.invalid');
  assert.equal((await f.setup.POST(foreign)).status, 403);
  f.sqlite.exec("UPDATE users SET status='disabled'");
  assert.equal((await f.setup.POST(f.request('/setup', {minecraftNick: 'Bad_User'}, cookie))).status, 401);
  f.sqlite.exec("UPDATE users SET status='active'; UPDATE sessions SET expires_at=0");
  assert.equal((await f.setup.POST(f.request('/setup', {minecraftNick: 'Bad_User'}, cookie))).status, 401);
  assert.equal(f.effects.whitelist, 0);
 } finally { f.close(); }
});

test('deferred-profile migration preserves populated identities and allows multiple pending accounts', async () => {
 const f = await registrationFixture({legacyIndex: true});
 try {
  f.sqlite.exec("INSERT INTO users(id,email,minecraft_nick,password_hash,password_salt,created_at) VALUES ('existing','existing@example.invalid','Old_User','retained','retained',1)");
  await f.migrateDeferred();
  for (const i of [8, 9]) assert.equal((await f.registration.POST(f.request('/register', await f.challenge(i)))).status, 200);
  assert.equal(f.sqlite.prepare("SELECT password_hash FROM users WHERE id='existing'").get().password_hash, 'retained');
  assert.throws(() => f.sqlite.exec("UPDATE users SET minecraft_nick='old_user' WHERE email='synthetic-8@example.invalid'"), /UNIQUE/);
  assert.equal(count(f, 'users'), 3);
 } finally { f.close(); }
});

test('old unconditional nickname index is an explicit staging admission blocker', async () => {
 const f = await registrationFixture({legacyIndex: true});
 try {
  assert.equal((await f.registration.POST(f.request('/register', await f.challenge(10)))).status, 200);
  assert.equal((await f.registration.POST(f.request('/register', await f.challenge(11)))).status, 409);
  assert.equal(count(f, 'users'), 1); assert.equal(count(f, 'sessions'), 1);
 } finally { f.close(); }
});

test('lost registration response after commit can recover through login without a second account', async () => {
 const f = await registrationFixture();
 try {
  const fields = await f.challenge(12);
  f.sqlite.exec("CREATE TRIGGER fail_activity BEFORE INSERT ON user_activity BEGIN SELECT RAISE(ABORT,'synthetic audit failure'); END");
  const unknown = await f.registration.POST(f.request('/register', fields));
  assert.equal(unknown.status, 500);
  assert.equal(cookieOf(unknown), undefined);
  assert.equal(count(f, 'users'), 1); assert.equal(count(f, 'sessions'), 1);
  assert.equal((await f.registration.POST(f.request('/register', fields))).status, 400);
  f.sqlite.exec('DROP TRIGGER fail_activity');
  const resumed = await f.login.POST(f.request('/login', {email: fields.email, password: fields.password}));
  assert.equal(resumed.status, 200);
  assert.equal((await resumed.json()).user.profileCompleted, false);
  const result = await f.setup.POST(f.request('/setup', {minecraftNick: 'Recovered_User'}, cookieOf(resumed)));
  assert.equal(result.status, 200); assert.equal(count(f, 'users'), 1);
 } finally { f.close(); }
});

test('profile setup rejects malformed JSON and typed fields without changing the identity', async () => {
 const f = await registrationFixture();
 try {
  const created = await f.registration.POST(f.request('/register', await f.challenge(13)));
  const cookie = cookieOf(created);
  for (const body of ['{', 'null', '[]', '42', '{"minecraftNick":{}}', '{"minecraftNick":42}']) {
   const request = new Request('https://fixture.invalid/setup', {method: 'POST', headers: {
    cookie, 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.45',
   }, body});
   const result = await f.setup.POST(request);
   assert.equal(result.status, 400);
   assert.equal(result.headers.get('cache-control'), 'no-store');
  }
  assert.equal(f.sqlite.prepare('SELECT minecraft_nick FROM users').get().minecraft_nick, '');
  assert.equal(f.effects.whitelist, 0);
 } finally { f.close(); }
});

test('observed missing foundation columns block registration until both reviewed migrations', async () => {
 const f = await registrationFixture({legacyIndex: true, foundation: false});
 try {
  const fields = await f.challenge(15);
  assert.equal(f.sqlite.prepare("PRAGMA table_info(users)").all().some(c => c.name === 'status'), false);
  assert.equal((await f.registration.POST(f.request('/register', fields))).status, 500);
  assert.equal(count(f, 'users'), 0); assert.equal(count(f, 'sessions'), 0);
  await f.migrateFoundation(); await f.migrateDeferred();
  assert.equal((await f.registration.POST(f.request('/register', fields))).status, 200);
  assert.equal((await f.registration.POST(f.request('/register', await f.challenge(16)))).status, 200);
  assert.equal(f.sqlite.prepare('SELECT count(*) n FROM users WHERE tester=0 AND is_admin=0').get().n, 2);
 } finally { f.close(); }
});

test('migration stops on normalized-email conflict and transaction preserves old schema and accounts', async () => {
 const f = await registrationFixture({legacyIndex: true, foundation: false});
 try {
  f.sqlite.exec("INSERT INTO users(id,email,minecraft_nick,password_hash,password_salt,created_at) VALUES ('a','Same@example.invalid','Alpha_User','retained-a','salt-a',1),('b','same@example.invalid','Beta_User','retained-b','salt-b',2)");
  await assert.rejects(f.migrateFoundation(), /UNIQUE/);
  assert.equal(f.sqlite.prepare("PRAGMA table_info(users)").all().some(c => c.name === 'username'), false);
  assert.equal(count(f, 'users'), 2);
  assert.equal(f.sqlite.prepare("SELECT password_hash FROM users WHERE id='a'").get().password_hash, 'retained-a');
  assert.equal(f.sqlite.prepare("SELECT email FROM users WHERE id='a'").get().email, 'Same@example.invalid');
 } finally { f.close(); }
});
