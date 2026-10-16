import {build} from 'esbuild';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
import {Miniflare} from 'miniflare';
const load=s=>import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64'));
test('real support HTTP service: auth, CSRF, strict bodies, bridge authentication and paginated concurrency',async()=>{
 const mf=new Miniflare({modules:true,d1Databases:['DB'],script:'export default {fetch(){return new Response("fixture")}}'});
 try{
  const DB=await mf.getD1Database('DB');await DB.prepare('CREATE TABLE users(id TEXT PRIMARY KEY,status TEXT)').run();
  for(const id of ['alice','bob','staff'])await DB.prepare("INSERT INTO users VALUES(?,'active')").bind(id).run();
  for(const sql of (await readFile('drizzle/0021_nexus_support.sql','utf8')).replace(/--[^\n]*/g,'').split(';').filter(s=>s.trim()))await DB.prepare(sql).run();
  for(const sql of (await readFile('drizzle/0022_rbac_read_boundary.sql','utf8')).replace(/--[^\n]*/g,'').split(';').filter(s=>s.trim()))await DB.prepare(sql).run();
  await DB.exec('CREATE TABLE sessions(id TEXT PRIMARY KEY,user_id TEXT,remaining_entries INTEGER,expires_at INTEGER); CREATE TABLE launcher_sessions(token_hash TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER)');
  await DB.prepare('INSERT INTO sessions VALUES(?,?,2,?)').bind('fixture','bob',Date.now()+600000).run();
  await DB.prepare('INSERT INTO launcher_sessions VALUES(?,?,?)').bind('fixture-token-hash','alice',Date.now()+600000).run();
  globalThis.supportFixtureService=await load(await readFile('db/support/service.ts','utf8'));
  const guardBundle=await build({plugins:[{name:'shared-error',setup(b){b.onResolve({filter:/support\/service$/},()=>({path:'shared-error',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const SupportError=globalThis.supportFixtureService.SupportError;'}));}}],entryPoints:['db/rbac/ticketRead.ts'],bundle:true,write:false,format:'esm',platform:'node'});
  globalThis.supportFixtureGuard=await import('data:text/javascript;base64,'+Buffer.from(guardBundle.outputFiles[0].text).toString('base64'));
  const service=globalThis.supportFixtureService;
  globalThis.supportFixtureEnv={DB,NEXUS_SUPPORT_ENABLED:'true',SUPPORT_BRIDGE_KEY:'fixture-only-not-a-real-credential-12345',SUPPORT_BOT_ID:'1',SUPPORT_CHAT_ID:'-100123',SUPPORT_TOPIC_ID:'42'};
  globalThis.supportFixtureService=service;
  // Principal adapters are deterministic fixture auth; actual account/D1 auth
  // paths run separately in account-flow.test.mjs without external services.
  globalThis.supportFixtureAuth={readSessionId:r=>r.headers.get('cookie')==='nexus_session=fixture'?'fixture':null,authenticatedLauncherUser:async r=>r.headers.get('authorization')==='Bearer fixture-user'?{id:'alice',token_hash:'fixture-token-hash',is_admin:0,session_expires_at:Date.now()+600000}:null,authenticatedUser:async r=>r.headers.get('cookie')==='nexus_session=fixture'?{id:'bob',is_admin:0,session_expires_at:Date.now()+600000}:null};
  const src=(await readFile('db/support/http.ts','utf8')).replace("import {requireOwnTicketRead,requireOwnTicketPermission} from '../rbac/ticketRead';",'const {requireOwnTicketRead,requireOwnTicketPermission}=globalThis.supportFixtureGuard;').replace(/import \{env\} from 'cloudflare:workers';/,'const env=globalThis.supportFixtureEnv;').replace(/import \{authenticatedLauncherUser,authenticatedUser,readSessionId\} from '..\/auth';/,'const {authenticatedLauncherUser,authenticatedUser,readSessionId}=globalThis.supportFixtureAuth;').replace(/import \{support,SupportError,digest,key,type Destination,type Actor\} from '.\/service';/,'const {support,SupportError,digest,key}=globalThis.supportFixtureService;');
  const {supportHTTP}=await load(src);
  const req=(path,body,headers={})=>new Request('https://isolated.test/api/v1/support/'+path,{method:body===undefined?'GET':'POST',headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},body:body===undefined?undefined:JSON.stringify(body)});
  assert.equal((await supportHTTP(req('tickets'))).status,401);
  assert.equal((await supportHTTP(req('tickets',{subject:'Issue',text:'Help'},{Cookie:'nexus_session=fixture'}))).status,403);
  const browser={Cookie:'nexus_session=fixture',Origin:'https://isolated.test','X-Nexus-CSRF':'1','Idempotency-Key':'fixture-create-key'};
  const created=await supportHTTP(req('tickets',{subject:'Issue',text:'Help'},browser));assert.equal(created.status,201);const ticket=await created.json();
  assert.equal((await supportHTTP(req(`tickets/${ticket.id}/messages`,undefined,{Authorization:'Bearer fixture-user'}))).status,404);
  assert.equal((await supportHTTP(req('tickets',{subject:'Issue',text:'Help',owner_id:'alice'},browser))).status,422);
  assert.equal((await supportHTTP(req('tickets',{subject:'Issue',text:'x'.repeat(40000)},browser))).status,413);
  assert.equal((await supportHTTP(req('bridge/tasks/claim',{requestId:'fixture-claim-key'}))).status,401);
  const bridge={Authorization:'Bearer '+globalThis.supportFixtureEnv.SUPPORT_BRIDGE_KEY};
  const first=await (await supportHTTP(req('bridge/tasks/claim',{requestId:'fixture-claim-key'},bridge))).json();
  const replay=await (await supportHTTP(req('bridge/tasks/claim',{requestId:'fixture-claim-key'},bridge))).json();assert.equal(first.tasks[0].id,replay.tasks[0].id);assert.equal(first.tasks[0].attempts,replay.tasks[0].attempts);
  const api=service.support(DB),actor={id:'bob',source:'website'};
  const attempts=await Promise.allSettled(Array.from({length:8},(_,i)=>api.message(actor,ticket.id,{text:'Reply '+i,version:1},'concurrent-key-'+i)));
  const sent=[];
  for(let i=0;i<attempts.length;i++){const attempt=attempts[i];if(attempt.status==='fulfilled')sent.push(attempt.value);else{assert.equal(attempt.reason.code,'VERSION_CONFLICT');sent.push(await api.message(actor,ticket.id,{text:'Reply '+i,version:(await api.history(actor,ticket.id)).ticket.version},'concurrent-key-'+i));}}
  assert.equal(new Set(sent.map(x=>x.sequence)).size,8);
  const hist=await api.history(actor,ticket.id);assert.equal(hist.messages.length,9);assert.equal((await api.history(actor,ticket.id,hist.messages[3].sequence)).messages.length,5);
  // Same timestamp tie must not skip list rows across cursors.
  for(let i=0;i<23;i++)await DB.prepare("INSERT INTO nexus_support_tickets VALUES(?,'bob','website','Old','general','closed',NULL,1,1,1,1)").bind(String(i).padStart(64,'0')).run();
  const page1=await api.list(actor),page2=await api.list(actor,page1.nextCursor);assert.equal(page1.tickets.length+page2.tickets.length,24);
  await api.limit('fixture-limiter','test',2);await api.limit('fixture-limiter','test',2);await assert.rejects(api.limit('fixture-limiter','test',2),e=>e.status===429);
  globalThis.supportFixtureEnv.DB={prepare(){throw new Error('private fixture exception should never be returned');}};
  const outage=await supportHTTP(req('tickets',undefined,{Authorization:'Bearer fixture-user'}));assert.equal(outage.status,503);assert.equal((await outage.json()).code,'SUPPORT_STORAGE_UNAVAILABLE');
  globalThis.supportFixtureEnv.NEXUS_SUPPORT_ENABLED='false';assert.equal((await supportHTTP(req('tickets'))).status,503);
 }finally{delete globalThis.supportFixtureEnv;delete globalThis.supportFixtureAuth;delete globalThis.supportFixtureService;await mf.dispose();}
});
