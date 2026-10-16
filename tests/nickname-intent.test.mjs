import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
const bundled=await build({entryPoints:['db/nicknameIntent.ts'],bundle:true,write:false,format:'esm',platform:'node'});
const api=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'));
test('nickname durable intents: fenced reservation, uncertain outcomes, safe recovery and no repeat rename',async()=>{
 const mf=new Miniflare({modules:true,d1Databases:['DB'],script:'export default {fetch(){return new Response("fixture")}}',outboundService:()=>{throw Error('EGRESS_FORBIDDEN');}});
 try{
  const db=await mf.getD1Database('DB');
  await db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,status TEXT,minecraft_nick TEXT COLLATE NOCASE UNIQUE,minecraft_uuid TEXT); CREATE TABLE sessions(id TEXT PRIMARY KEY,user_id TEXT,remaining_entries INTEGER,expires_at INTEGER); CREATE TABLE user_entitlements(user_id TEXT,entitlement_key TEXT,expires_at INTEGER); CREATE TABLE user_activity(id TEXT PRIMARY KEY,user_id TEXT,kind TEXT,detail TEXT,source TEXT,created_at INTEGER); INSERT INTO users VALUES('alice','active','OldAlice','old'); INSERT INTO user_entitlements VALUES('alice','NICKNAME_CHANGE',NULL);");
  const sqls=(await readFile('drizzle/0029_nickname_intents.sql','utf8')).replace(/--[^\n]*/g,'').split(';').filter(s=>s.trim());for(const sql of sqls)await db.prepare(sql).run();
  const input={userId:'alice',sessionId:'session',previousNick:'OldAlice',nick:'NewAlice',uuid:'11111111-1111-3111-8111-111111111111',key:'fixture-key'};
  const persisted=()=>db.prepare('SELECT * FROM nickname_change_intents').first();
  let calls=0;const confirmed={rename:async()=>{calls++;return 'CONFIRMED';}};
  await assert.rejects(api.nicknameIntent(db,input,confirmed),e=>e.code==='NICKNAME_AUTH_OR_STATE_CHANGED');assert.equal(await persisted(),null);assert.equal(calls,0);
  const reset=async()=>{await db.exec("DELETE FROM nickname_change_intents; DELETE FROM user_activity; UPDATE users SET status='active',minecraft_nick='OldAlice',minecraft_uuid='old'; DELETE FROM sessions;");await db.prepare("INSERT INTO sessions VALUES('session','alice',2,?)").bind(Date.now()+600000).run();};
  await reset();let result=await api.nicknameIntent(db,input,confirmed);assert.equal(result.state,'FINALIZED');assert.equal((await db.prepare('SELECT minecraft_nick FROM users').first()).minecraft_nick,'NewAlice');assert.equal(calls,1);
  assert.equal((await api.nicknameIntent(db,{...input,previousNick:'NewAlice'},confirmed)).state,'FINALIZED');assert.equal(calls,1);
  await assert.rejects(api.nicknameIntent(db,{...input,nick:'Different'},confirmed),e=>e.code==='IDEMPOTENCY_CONFLICT');
  await assert.rejects(api.finalizeNicknameIntent(db,result.operationId,2),e=>e.code==='RECONCILIATION_VERSION_CONFLICT');
  assert.equal((await db.prepare('SELECT count(*) n FROM user_activity').first()).n,2);
  await reset();const before=calls;const race=await Promise.allSettled([api.nicknameIntent(db,input,confirmed),api.nicknameIntent(db,{...input,key:'second-key',nick:'Second'},confirmed)]);assert.equal(race.filter(r=>r.status==='fulfilled').length,1);assert.equal(calls-before,1);assert.equal((await db.prepare('SELECT count(*) n FROM nickname_change_intents').first()).n,1);
  await reset();result=await api.nicknameIntent(db,input,{rename:async payload=>{assert.equal('issuer_session_id' in payload,false);assert.equal('sessionId' in payload,false);assert.equal('operation_key' in payload,false);assert.equal(payload.requestedNick,input.nick);calls++;return 'REJECTED';}});assert.equal(result.state,'REJECTED');assert.equal((await db.prepare('SELECT minecraft_nick FROM users').first()).minecraft_nick,'OldAlice');
  await reset();result=await api.nicknameIntent(db,input,{rename:async()=> 'CONFLICT'});assert.equal(result.state,'UNKNOWN');assert.equal(result.code,'PROVIDER_CONFLICT');assert.equal((await api.nicknameIntent(db,input,confirmed)).state,'UNKNOWN');
  for(const effect of [false,true]){
   await reset();let effects=0,attempts=0;
   const adapter={rename:async()=>{attempts++;if(effect)effects++;throw Error('PRIVATE_PROVIDER_SENTINEL');}};
   result=await api.nicknameIntent(db,input,adapter);assert.equal(result.state,'UNKNOWN');assert.equal(result.code,'RECONCILIATION_REQUIRED');assert.equal(JSON.stringify(result).includes('PRIVATE'),false);
   await api.nicknameIntent(db,input,adapter);assert.equal(attempts,1);assert.equal(effects,effect?1:0);assert.equal((await db.prepare('SELECT minecraft_nick FROM users').first()).minecraft_nick,'OldAlice');
  }
  await reset();await assert.rejects(api.nicknameIntent(db,input,{rename:async()=>{await db.exec("UPDATE users SET status='blocked'");return 'CONFIRMED';}}),e=>e.code==='RECONCILIATION_AUTH_OR_STATE_CHANGED');assert.equal((await persisted()).state,'CONFIRMED');assert.equal((await db.prepare('SELECT minecraft_nick FROM users').first()).minecraft_nick,'OldAlice');
  await reset();await db.exec("CREATE TRIGGER fixture_audit_fail BEFORE INSERT ON user_activity WHEN NEW.kind='nickname' BEGIN SELECT RAISE(ABORT,'private audit'); END;");
  const initialCalls=calls;await assert.rejects(api.nicknameIntent(db,input,confirmed));assert.equal((await persisted()).state,'CONFIRMED');assert.equal((await db.prepare('SELECT minecraft_nick FROM users').first()).minecraft_nick,'OldAlice');
  await db.exec('DROP TRIGGER fixture_audit_fail');const receipt=await persisted();await api.finalizeNicknameIntent(db,receipt.id,receipt.version);assert.equal((await persisted()).state,'FINALIZED');assert.equal(calls,initialCalls+1);
  await reset();result=await api.nicknameIntent(db,input);assert.equal(result.state,'BLOCKED');assert.equal((await api.nicknameIntent(db,input,confirmed)).state,'BLOCKED');
  await reset();let release;const waiting=new Promise(r=>{release=r;});const sending=api.nicknameIntent(db,input,{rename:async()=>{await waiting;return 'CONFIRMED';}});
  for(let i=0;i<100 && (await persisted())?.state!=='SENDING';i++)await new Promise(r=>setTimeout(r,5));
  const pending=await persisted();assert.equal(pending.state,'SENDING');assert.equal((await api.nicknameIntent(db,input,confirmed)).state,'SENDING');
  await db.prepare("UPDATE nickname_change_intents SET state='UNKNOWN',version=version+1 WHERE id=?").bind(pending.id).run();release();await assert.rejects(sending,e=>e.code==='RECONCILIATION_VERSION_CONFLICT');assert.equal((await persisted()).state,'UNKNOWN');assert.equal((await db.prepare('SELECT minecraft_nick FROM users').first()).minecraft_nick,'OldAlice');
  await assert.rejects(db.prepare("INSERT INTO nickname_change_intents SELECT 'bad','missing',operation_key,payload_hash,issuer_session_id,previous_nick,requested_nick,requested_uuid,'REJECTED',1,result_code,created_at,updated_at FROM nickname_change_intents").run(),/FOREIGN KEY/);
  await assert.rejects(db.prepare(sqls[0]).run(),/already exists/);
 }finally{await mf.dispose();}
});
