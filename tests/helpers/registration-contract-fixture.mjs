import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import ts from 'typescript';

// SQLite is in-memory only. This adapter models transactional D1 batch semantics;
// it does not model the remote service, network, or independent Worker isolates.
export async function registrationFixture({legacyIndex = false, foundation = true} = {}) {
 const sqlite = new DatabaseSync(':memory:');
 const DB = {
  prepare(sql) {
   return {
    args: [],
    bind(...args) { this.args = args; return this; },
    execute() {
     const statement = sqlite.prepare(sql);
     if (statement.columns().length) return {results: statement.all(...this.args)};
     return {results: [], meta: statement.run(...this.args)};
    },
    async first() { return this.execute().results[0] ?? null; },
    async all() { return this.execute(); },
    async run() { return this.execute(); },
   };
  },
  async batch(statements) {
   sqlite.exec('BEGIN');
   try { const result = statements.map(s => s.execute()); sqlite.exec('COMMIT'); return result; }
   catch (error) { sqlite.exec('ROLLBACK'); throw error; }
  },
 };
 const key = '__registrationFixture' + randomUUID().replaceAll('-', '');
 const effects = {whitelist: 0, mail: 0, provider: 0};
 const denyProvider = () => { effects.provider++; throw Error('FIXTURE_PROVIDER_FORBIDDEN'); };
 const modules = {
  env: {DB, PASSWORD_PEPPER: 'synthetic-registration-pepper'},
  serviceTransport: {approvedServiceURL: denyProvider, serviceFetch: denyProvider},
 };
 globalThis[key] = modules;
 const allowed = new Map([
  ['cloudflare:workers', 'env'], ['passwordKdf', 'kdf'], ['accountPolicy', 'policy'],
  ['auth', 'auth'], ['authRateLimit', 'limiter'], ['minecraftServer', 'minecraftServer'],
  ['serviceTransport', 'serviceTransport'],
 ]);
 async function load(path) {
  const source = (await readFile(path, 'utf8')).replace(
   /import\s*\{([^}]+)\}\s*from\s*["']([^"']+)["'];?/g,
   (line, fields, specifier) => {
    if (specifier.startsWith('node:')) return line;
    const name = specifier === 'cloudflare:workers' ? specifier : specifier.split('/').at(-1);
    if (!allowed.has(name)) throw Error('UNREVIEWED_FIXTURE_IMPORT');
    const names = fields.split(',').map(s => s.trim()).filter(s => !s.startsWith('type '));
    if (name === 'cloudflare:workers') return `const env = globalThis[${JSON.stringify(key)}].env;`;
    return `const {${names.join(',')}} = globalThis[${JSON.stringify(key)}].${allowed.get(name)};`;
   });
  const code = ts.transpileModule(source, {compilerOptions: {module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022}}).outputText;
  return import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
 }
 try {
  modules.kdf = await load('db/passwordKdf.ts');
  modules.policy = await load('db/accountPolicy.ts');
  modules.auth = await load('db/auth.ts');
  await modules.auth.ensureAuthTables();
  if (foundation) sqlite.exec(await readFile('drizzle/0018_account_foundation.sql', 'utf8'));
  sqlite.exec('CREATE UNIQUE INDEX idx_users_minecraft_uuid ON users(minecraft_uuid)');
  const minecraft = await load('db/minecraftServer.ts');
  modules.minecraftServer = {...minecraft, allowMinecraftNick: async (...args) => {
   effects.whitelist++; return minecraft.allowMinecraftNick(...args);
  }};
  sqlite.exec('CREATE TABLE auth_rate_limits(bucket TEXT PRIMARY KEY,hits INTEGER NOT NULL,expires_at INTEGER NOT NULL)');
  if (legacyIndex) {
   sqlite.exec('DROP INDEX users_minecraft_nick_unique_idx; CREATE UNIQUE INDEX users_minecraft_nick_unique_idx ON users(minecraft_nick COLLATE NOCASE)');
  }
  modules.limiter = await load('db/authRateLimit.ts');
  const registration = await load('app/api/auth/register/route.ts');
  const login = await load('app/api/auth/login/route.ts');
  const setup = await load('app/api/profile/setup/route.ts');
  function request(path, body, cookie, ip = '192.0.2.45') {
   return new Request('https://fixture.invalid' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {'content-type': 'application/json', 'cf-connecting-ip': ip, ...(cookie ? {cookie} : {})},
    ...(body === undefined ? {} : {body: JSON.stringify(body)}),
   });
  }
  async function challenge(index, extra = {}) {
   const fields = {email: `synthetic-${index}@example.invalid`, password: 'synthetic-long-password',
    deviceId: `synthetic-device-${index}-123456`, challengeId: randomUUID(), verificationCode: '135790', ...extra};
   const signals = await modules.auth.accountSecuritySignals(request('/register', fields), fields.deviceId);
   const hash = await modules.auth.hashVerificationCode(fields.challengeId, fields.verificationCode);
   await DB.prepare('INSERT INTO email_verification_codes VALUES (?,?,?,?,?,?,?,?)')
    .bind(fields.challengeId, fields.email, hash, 0, Date.now() + 600000, Date.now(), signals.deviceHash, signals.ipHash).run();
   return fields;
  }
  return {DB, sqlite, registration, login, setup, request, challenge, effects,
   async migrateFoundation() {
    sqlite.exec('BEGIN');
    try { sqlite.exec(await readFile('drizzle/0018_account_foundation.sql', 'utf8')); sqlite.exec('COMMIT'); }
    catch (error) { sqlite.exec('ROLLBACK'); throw error; }
   },
   async migrateDeferred() { sqlite.exec(await readFile('drizzle/0019_deferred_game_profile.sql', 'utf8')); },
   close() { delete globalThis[key]; sqlite.close(); if (effects.provider) throw Error('UNEXPECTED_PROVIDER_ATTEMPT'); },
  };
 } catch (error) { delete globalThis[key]; sqlite.close(); throw error; }
}
