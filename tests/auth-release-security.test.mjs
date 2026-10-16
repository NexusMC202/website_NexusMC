import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHmac, pbkdf2Sync } from 'node:crypto';
import ts from 'typescript';
import { Miniflare } from 'miniflare';

const compile = text => ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const load = text => import(`data:text/javascript;base64,${Buffer.from(compile(text)).toString('base64')}`);
const kdfSource = await readFile('db/passwordKdf.ts', 'utf8');
const kdf = await load(kdfSource);

test('legacy hash validates unchanged; new KDF is versioned and rejects wrong password', async () => {
  const pepper = 'test-only-pepper';
  const salt = '12'.repeat(16);
  const expected = pbkdf2Sync(createHmac('sha256', pepper).update('password').digest(), Buffer.from(salt, 'hex'), 1000, 32, 'sha256').toString('hex');
  assert.equal((await kdf.derivePassword('password', pepper, salt)).hash, expected);
  assert.ok(kdf.needsPasswordRehash(salt));
  const upgraded = await kdf.derivePassword('password', pepper);
  assert.ok(!kdf.needsPasswordRehash(upgraded.salt));
  assert.ok(kdf.passwordHashesEqual(upgraded.hash, (await kdf.derivePassword('password', pepper, upgraded.salt)).hash));
  assert.ok(!kdf.passwordHashesEqual(upgraded.hash, (await kdf.derivePassword('wrong', pepper, upgraded.salt)).hash));
  await assert.rejects(kdf.derivePassword('x', pepper, 'scrypt-v1$99999999$8$3$' + salt));
});

test('actual Workers runtime executes the selected scrypt parameters', async () => {
  const mf = new Miniflare({ modules: true, compatibilityDate: '2026-05-22', compatibilityFlags: ['nodejs_compat'],
    script: compile(kdfSource) + `\nexport default {async fetch() {const value=await derivePassword('fixture','test-only'); return Response.json({ok:value.salt.startsWith('scrypt-v1$'),length:value.hash.length});}};` });
  try {
    const result = await (await mf.dispatchFetch('http://local.test/')).json();
    assert.deepEqual(result, {ok:true,length:64});
  } finally { await mf.dispose(); }
});

test('KDF concurrency has a bounded queue and recovers after load', async () => {
  const results=await Promise.allSettled(Array.from({length:20},()=>kdf.derivePassword('fixture','test-only')));
  assert.ok(results.some(result=>result.status==='rejected'));
  assert.ok(results.some(result=>result.status==='fulfilled'));
  const next=await kdf.derivePassword('fixture','test-only');
  assert.equal(next.hash.length,64);
});

test('D1 limiter is atomic; malformed requests and limiter failures fail closed', async () => {
  const mf = new Miniflare({ modules: true, compatibilityDate: '2026-05-22', d1Databases: ['DB'], script: 'export default {fetch(){return new Response("test");}}' });
  try {
    const DB = await mf.getD1Database('DB');
    await DB.prepare('CREATE TABLE auth_rate_limits (bucket TEXT PRIMARY KEY,hits INTEGER NOT NULL,expires_at INTEGER NOT NULL)').run();
    globalThis.auditEnv = { DB, PASSWORD_PEPPER: 'test-only-pepper' };
    const source = (await readFile('db/authRateLimit.ts', 'utf8')).replace('import { env } from "cloudflare:workers";', 'const env = globalThis.auditEnv;');
    const {guardAuthRequest} = await load(source);
    const crossOrigin=new Request('https://local.test/login',{method:'POST',headers:{origin:'https://foreign.invalid'},body:'{}'});
    assert.equal((await guardAuthRequest(crossOrigin,'login')).status,403);
    assert.equal((await DB.prepare('SELECT count(*) n FROM auth_rate_limits').first()).n,0);
    const request = () => new Request('https://local.test/login', {method:'POST', headers:{'cf-connecting-ip':'192.0.2.1'}, body:JSON.stringify({identifier:'fixture',password:'test'})});
    const results = await Promise.all(Array.from({length:200}, () => guardAuthRequest(request(), 'login')));
    assert.equal(results.filter(x => x instanceof Request).length, 15);
    assert.equal(results.filter(x => x instanceof Response && x.status===429).length, 185);
    for(const result of results.filter(x => x instanceof Response)) assert.ok(Number(result.headers.get('Retry-After'))>0);
    const malformed = new Request('https://local.test/login', {method:'POST',body:'{'});
    assert.equal((await guardAuthRequest(malformed,'login')).status,400);
    globalThis.auditEnv.DB = {prepare(){throw new Error('fixture');}};
    assert.equal((await guardAuthRequest(request(),'login')).status,503);
    globalThis.auditEnv.DB = DB;
    const recovered = new Request('https://local.test/login', {method:'POST',
      headers:{'cf-connecting-ip':'192.0.2.2'}, body:JSON.stringify({identifier:'recovered',password:'test'})});
    assert.ok(await guardAuthRequest(recovered,'login') instanceof Request);
  } finally { delete globalThis.auditEnv; await mf.dispose(); }
});

test('D1 concurrent device claims have one owner and legacy rehash uses compare-and-swap', async () => {
  const mf = new Miniflare({ modules: true, compatibilityDate: '2026-05-22', d1Databases: ['DB'], script: 'export default {fetch(){return new Response("test");}}' });
  try {
    const DB = await mf.getD1Database('DB');
    globalThis.auditEnv = {DB, PASSWORD_PEPPER:'test-only-pepper'};
    globalThis.auditKdf = kdf;
    const source = (await readFile('db/auth.ts','utf8'))
      .replace('import { env } from "cloudflare:workers";', 'const env = globalThis.auditEnv;')
      .replace('import { derivePassword, needsPasswordRehash, passwordHashesEqual } from "./passwordKdf";', 'const {derivePassword,needsPasswordRehash,passwordHashesEqual} = globalThis.auditKdf;');
    const auth = await load(source);
    await DB.prepare('CREATE TABLE account_device_links (device_hash TEXT PRIMARY KEY,user_id TEXT,source TEXT,created_at INTEGER,last_seen_at INTEGER)').run();
    const claims = await Promise.all(Array.from({length:200}, (_,i) => auth.bindAccountDevice(`user-${i}`,'same-device','test')));
    assert.equal(claims.filter(Boolean).length,1);
    const owner = await DB.prepare('SELECT user_id FROM account_device_links').first();
    assert.equal(await auth.bindAccountDevice(owner.user_id,'same-device','test'),true);
    assert.equal(await auth.bindAccountDevice('other','same-device','test'),false);
    await DB.prepare('CREATE TABLE users (id TEXT PRIMARY KEY,password_hash TEXT,password_salt TEXT)').run();
    const old = await auth.hashPassword('password','12'.repeat(16));
    const user = {id:'fixture',password_hash:old.hash,password_salt:old.salt};
    await DB.prepare('INSERT INTO users VALUES (?,?,?)').bind(user.id,old.hash,old.salt).run();
    assert.equal(await auth.verifyAndUpgradePassword('wrong',user),false);
    assert.equal(await auth.verifyAndUpgradePassword('password',user),true);
    const upgraded = await DB.prepare('SELECT * FROM users').first();
    assert.ok(!kdf.needsPasswordRehash(upgraded.password_salt));
    assert.equal(await auth.verifyAndUpgradePassword('password',upgraded),true);
    // A stale record cannot overwrite a later rehash/password reset.
    assert.equal(await auth.verifyAndUpgradePassword('password',user),false);
    assert.deepEqual(await DB.prepare('SELECT * FROM users').first(),upgraded);
  } finally {delete globalThis.auditEnv; delete globalThis.auditKdf; await mf.dispose();}
});

test('password reset consumes one challenge atomically and revokes all session types', async () => {
  const mf = new Miniflare({modules:true, compatibilityDate:'2026-05-22', d1Databases:['DB'], script:'export default {fetch(){return new Response("test");}}'});
  try {
    const DB = await mf.getD1Database('DB');
    globalThis.resetTestEnv={DB};
    const source=(await readFile('app/api/auth/password-reset/confirm/route.ts','utf8'))
      .replace('import { env } from "cloudflare:workers";','const env=globalThis.resetTestEnv;')
      .replace('import { ensureAuthTables, hashPassword, hashVerificationCode } from "../../../../../db/auth";',
        'const ensureAuthTables=async()=>{}; const hashPassword=async()=>({hash:"new-test-hash",salt:"new-test-salt"}); const hashVerificationCode=async(id,code)=>`${id}:${code}`;')
      .replace('import { guardAuthRequest } from "../../../../../db/authRateLimit";', 'const guardAuthRequest=async request=>request;');
    const {POST}=await load(source);
    await DB.batch([
      DB.prepare('CREATE TABLE users (id TEXT PRIMARY KEY,email TEXT,password_hash TEXT,password_salt TEXT)'),
      DB.prepare('CREATE TABLE password_reset_codes (id TEXT PRIMARY KEY,email TEXT,code_hash TEXT,attempts INTEGER,expires_at INTEGER)'),
      ...['sessions','launcher_sessions','game_login_tickets'].map(table=>DB.prepare(`CREATE TABLE ${table} (user_id TEXT)`)),
    ]);
    await DB.prepare('INSERT INTO users VALUES (?,?,?,?)').bind('u','test@example.test','old','old-salt').run();
    await DB.prepare('INSERT INTO password_reset_codes VALUES (?,?,?,?,?)').bind('c','test@example.test','c:123456',0,Date.now()+60000).run();
    for(const table of ['sessions','launcher_sessions','game_login_tickets']) await DB.prepare(`INSERT INTO ${table} VALUES (?)`).bind('u').run();
    const request=code=>new Request('https://local.test/reset',{method:'POST',body:JSON.stringify({email:'test@example.test',challengeId:'c',verificationCode:code,password:'test-password'})});
    const responses=await Promise.all([POST(request('123456')),POST(request('123456'))]);
    assert.deepEqual(responses.map(r=>r.status).sort(),[200,400]);
    for(const table of ['sessions','launcher_sessions','game_login_tickets']) assert.equal(await DB.prepare(`SELECT * FROM ${table}`).first(),null);
    assert.equal((await DB.prepare('SELECT password_hash FROM users').first()).password_hash,'new-test-hash');
    await DB.prepare('INSERT INTO password_reset_codes VALUES (?,?,?,?,?)').bind('c','test@example.test','c:123456',0,Date.now()+60000).run();
    const wrong=await Promise.all(Array.from({length:20},()=>POST(request('999999'))));
    assert.ok(wrong.every(r=>r.status===400));
    assert.equal((await DB.prepare('SELECT attempts FROM password_reset_codes').first()).attempts,5);
  } finally {delete globalThis.resetTestEnv; await mf.dispose();}
});
