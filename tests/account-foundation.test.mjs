import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { Miniflare } from 'miniflare';
const source = await readFile('db/accountPolicy.ts','utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {accountFields}=await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
test('identity normalization and reserved/input limits',()=>{
 assert.deepEqual(accountFields(' Player@Example.com ','Player_1','long password','Имя'),{email:'player@example.com',username:'player_1',displayName:'Имя'});
 for(const nick of ['ADMIN','system','', 'bad nick']) assert.throws(()=>accountFields('p@example.com',nick,'password'));
 for(const email of ['bad','x'.repeat(255)+'@example.com']) assert.throws(()=>accountFields(email,'Player','password'));
 for(const password of ['short','        ','x'.repeat(1025)]) assert.throws(()=>accountFields('p@example.com','Player',password));
});
test('D1 additive migration preserves accounts and enforces case-insensitive uniqueness',async()=>{
 const mf=new Miniflare({modules:true,d1Databases:['DB'],script:'export default {fetch(){return new Response("test")}}'});
 try{
  const db=await mf.getD1Database('DB');
  await db.prepare('CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT UNIQUE,minecraft_nick TEXT,password_hash TEXT,password_salt TEXT,created_at INTEGER)').run();
  await db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').bind('existing','Player@example.com','Player','hash','salt',123).run();
  const migration=await readFile('drizzle/0018_account_foundation.sql','utf8');
  for(const sql of migration.replace(/--[^\n]*/g,'').split(';').filter(x=>x.trim())) await db.prepare(sql).run();
  const user=await db.prepare('SELECT * FROM users').first();
  assert.equal(user.username,'player');assert.equal(user.display_name,'Player');assert.equal(user.password_hash,'hash');assert.equal(user.updated_at,123);assert.equal(user.tester,0);assert.equal(user.status,'active');
  await assert.rejects(db.prepare('INSERT INTO users(id,email,minecraft_nick,username) VALUES (?,?,?,?)').bind('other','other@example.com','other','PLAYER').run());
  await assert.rejects(db.prepare('INSERT INTO users(id,email,minecraft_nick,username) VALUES (?,?,?,?)').bind('other','player@EXAMPLE.com','other','other').run());
  await assert.rejects(db.prepare("UPDATE users SET status='invalid'").run());
 }finally{await mf.dispose();}
});

test('deferred-profile migration preserves old identities and allows multiple empty pending nicks',async()=>{
 const mf=new Miniflare({modules:true,d1Databases:['DB'],script:'export default {fetch(){return new Response("test")}}'});
 try{const db=await mf.getD1Database('DB');await db.prepare('CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT UNIQUE,minecraft_nick TEXT NOT NULL,password_hash TEXT)').run();await db.prepare('CREATE UNIQUE INDEX users_minecraft_nick_unique_idx ON users(minecraft_nick COLLATE NOCASE)').run();await db.prepare("INSERT INTO users VALUES ('existing','old@example.invalid','Old_Player','retained-hash')").run();const sql=await readFile('drizzle/0019_deferred_game_profile.sql','utf8');for(const statement of sql.replace(/--[^\n]*/g,'').split(';').filter(s=>s.trim()))await db.prepare(statement).run();await db.prepare("INSERT INTO users VALUES ('a','a@example.invalid','','a-hash'),('b','b@example.invalid','','b-hash')").run();assert.equal((await db.prepare("SELECT password_hash FROM users WHERE id='existing'").first()).password_hash,'retained-hash');await assert.rejects(db.prepare("UPDATE users SET minecraft_nick='OLD_PLAYER' WHERE id='a'").run());await db.prepare("UPDATE users SET minecraft_nick='New_Player' WHERE id='a'").run();await assert.rejects(db.prepare("UPDATE users SET minecraft_nick='new_player' WHERE id='b'").run());}finally{await mf.dispose()}
});
