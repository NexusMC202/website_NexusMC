import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import {readFile} from 'node:fs/promises';
import { Miniflare } from 'miniflare';
const bundle=await build({entryPoints:['db/cosmeticWrite.ts'],bundle:true,write:false,format:'esm',platform:'node'});
const {cosmeticWriteFence}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
test('real D1 cosmetic batch closes credit-only writes and retains live entitlement/session fences',async()=>{
 const mf=new Miniflare({modules:true,d1Databases:['DB'],script:'export default {fetch(){return new Response("fixture")}}',outboundService:()=>{throw Error('External forbidden');}});
 try {
 const db=await mf.getD1Database('DB'),now=Date.now();
 await db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,status TEXT,active_tag TEXT); CREATE TABLE sessions(id TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER,remaining_entries INTEGER); CREATE TABLE user_entitlements(user_id TEXT,entitlement_key TEXT,expires_at INTEGER); CREATE TABLE subscriptions(user_id TEXT,status TEXT,current_period_end INTEGER,plan_id TEXT); CREATE TABLE server_design_credits(user_id TEXT,server_id TEXT,kind TEXT,balance INTEGER,updated_at INTEGER); CREATE TABLE personal_tags(user_id TEXT PRIMARY KEY,style_json TEXT,updated_at INTEGER); INSERT INTO users VALUES('a','active',NULL),('b','active',NULL); INSERT INTO server_design_credits VALUES('a','main','CUSTOM_TAG',1,0);");
 await db.prepare('INSERT INTO sessions VALUES(?,?,?,2)').bind('session-a','a',now+60000).run();
 const write=async(session='session-a',tag='new')=>{
  const f=cosmeticWriteFence('a',session,now,'TAG_CUSTOM','CUSTOM_TAG');
  return db.batch([
   db.prepare(`UPDATE users SET active_tag=? WHERE id=? AND ${f.predicate}`).bind(tag,'a',...f.bindings),
   db.prepare('INSERT INTO personal_tags SELECT ?,?,? WHERE changes()>0 ON CONFLICT(user_id) DO UPDATE SET style_json=excluded.style_json').bind('a',tag,now),
   db.prepare(f.debitSql).bind(...f.debitBindings),
  ]);
 };
 assert.equal((await write('session-b'))[0].meta.changes,0);
 assert.equal((await db.prepare('SELECT balance FROM server_design_credits').first()).balance,1);
 await db.exec("CREATE TRIGGER fail_debit BEFORE UPDATE ON server_design_credits BEGIN SELECT RAISE(ABORT,'fixture failure'); END;");
 assert.equal((await write())[0].meta.changes,0);
 assert.equal((await db.prepare("SELECT active_tag FROM users WHERE id='a'").first()).active_tag,null);
 assert.equal((await db.prepare('SELECT count(*) n FROM personal_tags').first()).n,0);
 assert.equal((await db.prepare('SELECT balance FROM server_design_credits').first()).balance,1);
 await db.exec('DROP TRIGGER fail_debit');
 const results=await Promise.all([write('session-a','first'),write('session-a','second')]);
 assert.equal(results.reduce((n,r)=>n+r[0].meta.changes,0),0);
 assert.equal((await db.prepare('SELECT balance FROM server_design_credits').first()).balance,1);
 await db.exec("INSERT INTO user_entitlements VALUES('a','TAG_CUSTOM',NULL)");
 assert.equal((await write())[0].meta.changes,1);
 assert.equal((await db.prepare('SELECT balance FROM server_design_credits').first()).balance,1);
 await db.exec("UPDATE users SET status='blocked' WHERE id='a'");
 assert.equal((await write())[0].meta.changes,0);
 await db.exec("UPDATE users SET status='active' WHERE id='a'; DELETE FROM sessions");
 assert.equal((await write())[0].meta.changes,0);
 } finally {await mf.dispose();}
});
async function cosmeticRoute(path){
 const b=await build({entryPoints:[path],bundle:true,write:false,format:'esm',platform:'node',plugins:[{name:'fixture-auth',setup(b){
 b.onResolve({filter:/cloudflare:workers$|db\/auth$/},a=>({path:a.path,namespace:'fixture'}));
 b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:a.path==='cloudflare:workers'?'export const env=globalThis.cosmeticFixture;':'export const ensureAuthTables=async()=>{};export const authenticatedUser=async()=>({id:globalThis.cosmeticFixture.actor??"a"});export const readSessionId=()=>globalThis.cosmeticFixture.session??"session-a";'}));
 }}]});return import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
}
test('actual cosmetic handlers reject credit replay, preserve balances and roll back entitlement activity failures',async()=>{
 const mf=new Miniflare({modules:true,d1Databases:['DB'],script:'export default {fetch(){return new Response("fixture")}}',outboundService:()=>{throw Error('External forbidden');}});
 try{
 const db=await mf.getD1Database('DB'),now=Date.now();globalThis.cosmeticFixture={DB:db};
 await db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,status TEXT,active_tag TEXT,name_style_mode TEXT,active_name_color TEXT,name_style_secondary TEXT,name_gradient_json TEXT,name_rainbow_json TEXT,name_glyph TEXT); CREATE TABLE sessions(id TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER,remaining_entries INTEGER); CREATE TABLE user_entitlements(user_id TEXT,entitlement_key TEXT,expires_at INTEGER); CREATE TABLE subscriptions(user_id TEXT,status TEXT,current_period_end INTEGER,plan_id TEXT); CREATE TABLE server_design_credits(user_id TEXT,server_id TEXT,kind TEXT,balance INTEGER,updated_at INTEGER); CREATE TABLE personal_tags(user_id TEXT PRIMARY KEY,style_json TEXT,updated_at INTEGER); CREATE TABLE user_activity(id TEXT PRIMARY KEY,user_id TEXT,kind TEXT,detail TEXT,source TEXT,created_at INTEGER); INSERT INTO users(id,status) VALUES('a','active'); INSERT INTO server_design_credits VALUES('a','main','CUSTOM_TAG',1,0),('a','main','NICKNAME_DESIGN',1,0);");
 await db.prepare('INSERT INTO sessions VALUES(?,?,?,2)').bind('session-a','a',now+60000).run();
 for(const sql of (await readFile('drizzle/0032_cosmetic_operation_receipts.sql','utf8')).split(';').filter(x=>x.trim()))await db.prepare(sql).run();
 for(const [path,kind,payload] of [
  ['app/api/profile/tag/route.ts','CUSTOM_TAG',{text:'Fixture',mode:'COLOR',color:'#FFFFFF',colors:['#FFFFFF','#A855F7'],direction:'LEFT_TO_RIGHT'}],
  ['app/api/profile/name-style/route.ts','NICKNAME_DESIGN',{mode:'COLOR',primary:'#FFFFFF',secondary:'#A855F7',glyph:'DEFAULT'}],
 ]){
  const api=await cosmeticRoute(path),req=()=>new Request('https://fixture.invalid/',{method:'PATCH',headers:{'content-type':'application/json','x-cosmetic-context':'a:fa57a52dbf08190218529730a3e99db6946c6c29220fb6e0551e21598b0b05db','idempotency-key':'cosmetic-key-'+kind},body:JSON.stringify(payload)});
  for(let attempt=0;attempt<2;attempt++)assert.equal((await api.PATCH(req())).status,403);
  assert.equal((await db.prepare('SELECT balance FROM server_design_credits WHERE kind=?').bind(kind).first()).balance,1);
  assert.equal((await db.prepare('SELECT count(*) n FROM user_activity').first()).n,kind==='CUSTOM_TAG'?0:1);
  await db.prepare('INSERT INTO user_entitlements VALUES(?,?,NULL)').bind('a',kind==='CUSTOM_TAG'?'TAG_CUSTOM':'NAME_COLOR_CUSTOM').run();
  await db.exec("CREATE TRIGGER reject_activity BEFORE INSERT ON user_activity BEGIN SELECT RAISE(ABORT,'fixture'); END");
  assert.equal((await api.PATCH(req())).status,503);
  assert.equal((await db.prepare('SELECT balance FROM server_design_credits WHERE kind=?').bind(kind).first()).balance,1);
  await db.exec('DROP TRIGGER reject_activity');
  for(const [name,sql] of [['receipt',"CREATE TRIGGER reject_receipt BEFORE UPDATE ON cosmetic_operation_receipts BEGIN SELECT RAISE(ABORT,'receipt private'); END"],['setting',"CREATE TRIGGER reject_setting BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'setting private'); END"]]){
   await db.exec(sql);assert.equal((await api.PATCH(req())).status,503);assert.equal((await db.prepare('SELECT balance FROM server_design_credits WHERE kind=?').bind(kind).first()).balance,1);await db.exec('DROP TRIGGER reject_'+name);
  }
  const first=await Promise.all([api.PATCH(req()),api.PATCH(req())]);const result=first[0];assert.equal(result.status,200);const original=await result.json();assert.equal(first[1].status,200);assert.deepEqual(await first[1].json(),original);
  const repeats=await Promise.all([api.PATCH(req()),api.PATCH(req())]);for(const repeat of repeats){assert.equal(repeat.status,200);assert.deepEqual(await repeat.json(),original);}
  const changed={...payload,...(kind==='CUSTOM_TAG'?{text:'Different'}:{primary:'#000000'})};assert.equal((await api.PATCH(new Request('https://fixture.invalid/',{method:'PATCH',headers:{'content-type':'application/json','x-cosmetic-context':'a:fa57a52dbf08190218529730a3e99db6946c6c29220fb6e0551e21598b0b05db','idempotency-key':'cosmetic-key-'+kind},body:JSON.stringify(changed)}))).status,409);
  assert.equal((await db.prepare('SELECT balance FROM server_design_credits WHERE kind=?').bind(kind).first()).balance,1);
  globalThis.cosmeticFixture.session='other-session';assert.equal((await api.PATCH(req())).status,403);delete globalThis.cosmeticFixture.session;
  globalThis.cosmeticFixture.actor='b';assert.equal((await api.PATCH(req())).status,403);delete globalThis.cosmeticFixture.actor;
  await db.prepare('DELETE FROM user_entitlements WHERE entitlement_key=?').bind(kind==='CUSTOM_TAG'?'TAG_CUSTOM':'NAME_COLOR_CUSTOM').run();
  assert.equal((await api.PATCH(req())).status,403);
 }
 assert.equal((await db.prepare('SELECT count(*) n FROM user_activity').first()).n,2);
 assert.equal((await db.prepare("SELECT count(*) n FROM cosmetic_operation_receipts WHERE state='COMMITTED'").first()).n,2);
 await assert.rejects(db.prepare('CREATE TABLE cosmetic_operation_receipts(id TEXT)').run(),/already exists/);
 await assert.rejects(db.prepare("INSERT INTO cosmetic_operation_receipts SELECT actor_id,operation,resource,operation_key,issuer_binding,payload_hash,state,execution_id,response_json,created_at FROM cosmetic_operation_receipts LIMIT 1").run(),/UNIQUE/);
 await assert.rejects(db.prepare("INSERT INTO cosmetic_operation_receipts VALUES('absent','tag','main:user:absent','foreign-key-fixture','fixture','fixture','RESERVED','fixture','{}',1)").run(),/FOREIGN KEY/);
 await db.exec('DELETE FROM sessions');
 const tagApi=await cosmeticRoute('app/api/profile/tag/route.ts');assert.equal((await tagApi.PATCH(new Request('https://fixture.invalid/',{method:'PATCH',headers:{'content-type':'application/json','x-cosmetic-context':'a:fa57a52dbf08190218529730a3e99db6946c6c29220fb6e0551e21598b0b05db','idempotency-key':'cosmetic-key-CUSTOM_TAG'},body:JSON.stringify({text:'Fixture',mode:'COLOR',color:'#FFFFFF',colors:['#FFFFFF','#A855F7'],direction:'LEFT_TO_RIGHT'})}))).status,403);
 }finally{delete globalThis.cosmeticFixture;await mf.dispose();}
});
test('cosmetic SQL builder rejects prototype keys, unknown credit kinds and non-finite timestamps',()=>{
 for(const key of ['__proto__','constructor','UNKNOWN'])assert.throws(()=>cosmeticWriteFence('a','s',1,key,'CUSTOM_TAG'),/INVALID_COSMETIC_PERMISSION/);
 assert.throws(()=>cosmeticWriteFence('a','s',1,'TAG_CUSTOM','UNKNOWN'),/INVALID_CREDIT_KIND/);
 assert.throws(()=>cosmeticWriteFence('a','s',NaN,'TAG_CUSTOM','CUSTOM_TAG'),/INVALID_TIME/);
});
