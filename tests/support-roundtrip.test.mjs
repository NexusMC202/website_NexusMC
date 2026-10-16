import {loadReadGuard} from './helpers/rbac-read-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import ts from 'typescript';
import {Miniflare} from 'miniflare';
const load=s=>import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64'));
test('Python adapter -> actual Worker HTTP + D1 -> staff reply -> launcher and website', {timeout:60000}, async()=>{
 const mf=new Miniflare({modules:true,d1Databases:['DB'],script:'export default {fetch(){return new Response("fixture")}}'});
 let child;
 try {
  const DB=await mf.getD1Database('DB');await DB.prepare('CREATE TABLE users(id TEXT PRIMARY KEY,status TEXT)').run();
  await DB.prepare("INSERT INTO users VALUES('alice','active'),('staff','active')").run();
  for(const sql of (await readFile('drizzle/0021_nexus_support.sql','utf8')).replace(/--[^\n]*/g,'').split(';').filter(s=>s.trim()))await DB.prepare(sql).run();
  await DB.prepare("INSERT INTO nexus_support_staff VALUES('staff','99',1,1,'alice',0)").run();
  globalThis.roundtripEnv={DB,NEXUS_SUPPORT_ENABLED:'true',SUPPORT_BRIDGE_KEY:'fixture-only-server-key-not-real-12345678',SUPPORT_BOT_ID:'1',SUPPORT_CHAT_ID:'-100123',SUPPORT_TOPIC_ID:'42'};
  globalThis.roundtripService=await load(await readFile('db/support/service.ts','utf8'));
  for(const sql of (await readFile('drizzle/0022_rbac_read_boundary.sql','utf8')).replace(/--[^\n]*/g,'').split(';').filter(s=>s.trim()))await DB.prepare(sql).run();
  globalThis.roundtripGuard=await loadReadGuard(globalThis.roundtripService,'roundtripReadGuardError');
  globalThis.roundtripAuth={authenticatedLauncherUser:async r=>r.headers.get('authorization')==='Bearer fixture-account'?{id:'alice',is_admin:0,session_expires_at:Date.now()+600000}:null,authenticatedUser:async r=>r.headers.get('cookie')==='nexus_session=fixture'?{id:'alice',is_admin:0,session_expires_at:Date.now()+600000}:null};
  const source=(await readFile('db/support/http.ts','utf8')).replace("import {requireOwnTicketRead,requireOwnTicketPermission} from '../rbac/ticketRead';",'const {requireOwnTicketRead,requireOwnTicketPermission}=globalThis.roundtripGuard;').replace(/import \{env\} from 'cloudflare:workers';/,'const env=globalThis.roundtripEnv;').replace(/import \{authenticatedLauncherUser,authenticatedUser\} from '..\/auth';/,'const {authenticatedLauncherUser,authenticatedUser}=globalThis.roundtripAuth;').replace(/import \{support,SupportError,digest,key,type Destination,type Actor\} from '.\/service';/,'const {support,SupportError,digest,key}=globalThis.roundtripService;');
  const {supportHTTP}=await load(source);
  const executable=process.env.SUPPORT_TEST_PYTHON;
  assert.ok(executable,'Set SUPPORT_TEST_PYTHON to a verified local Python 3.12 interpreter');
  child=spawn(executable,['-B','tests/support_roundtrip_fixture.py'],{cwd:'D:/nexus-work',env:{...process.env,PYTHONPATH:'D:/nexus-work'}});
  let stderr='';child.stderr.on('data',s=>{stderr+=s;});
  let done;
  for await(const line of createInterface({input:child.stdout})){
   const item=JSON.parse(line);if(item.done){done=item;continue;}
   const headers=item.kind==='bridge'?{Authorization:'Bearer '+globalThis.roundtripEnv.SUPPORT_BRIDGE_KEY}:item.kind==='launcher'?{Authorization:'Bearer fixture-account','Idempotency-Key':'roundtrip-create-key'}:{Cookie:'nexus_session=fixture'};
   const response=await supportHTTP(new Request('https://isolated.test'+item.path,{method:item.body===null?'GET':'POST',headers:{'Content-Type':'application/json',...headers},body:item.body===null?undefined:JSON.stringify(item.body)}));
   child.stdin.write(JSON.stringify({status:response.status,body:await response.json()})+'\n');
  }
  assert.deepEqual(done,{done:true,sent:1,messages:2},stderr);
 } finally {child?.kill();delete globalThis.roundtripEnv;delete globalThis.roundtripService;delete globalThis.roundtripAuth;await mf.dispose();}
});
