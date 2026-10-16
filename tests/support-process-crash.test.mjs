import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';

const origin='https://support-phase3.invalid';
const credentials={launcher:'a'.repeat(64),other:'b'.repeat(64),cookie:'phase3-web-fixture',bridge:'phase3-fixture-server-key-000000000000'};
const hash=s=>createHash('sha256').update(s).digest('hex');

test('actual process kills: durable spool, lease fencing and uncertain dispatch', {timeout:90000},async()=>{
 const directory=await mkdtemp(join(tmpdir(),'nexus-support-phase3-'));
 let mf;let outbound=0;
 try{
  const bundle=await build({stdin:{contents:`
   import {ensureAuthTables} from './db/auth';
   import {supportHTTP} from './db/support/http';
   import {GET as profile} from './app/api/launcher/profile/route';
   export default {async fetch(request){
    const path=new URL(request.url).pathname;
    if(path==='/fixture/bootstrap'){await ensureAuthTables();return Response.json({local:true});}
    if(path==='/api/launcher/profile')return profile(request);
    if(path.startsWith('/api/v1/support/'))return supportHTTP(request);
    return new Response('Not found',{status:404});
   }};`,resolveDir:process.cwd(),sourcefile:'phase3-fixture-worker.ts',loader:'ts'},bundle:true,write:false,format:'esm',platform:'browser',external:['cloudflare:workers','node:*']});
  mf=new Miniflare({host:'127.0.0.1',port:0,modules:true,script:bundle.outputFiles[0].text,compatibilityDate:'2026-05-22',compatibilityFlags:['nodejs_compat'],
   d1Databases:{DB:'phase3-new-local-database'},d1Persist:directory,
   bindings:{PASSWORD_PEPPER:'phase3-only-pepper',NEXUS_SUPPORT_ENABLED:'true',SUPPORT_BRIDGE_KEY:credentials.bridge,SUPPORT_BOT_ID:'1',SUPPORT_CHAT_ID:'-100123',SUPPORT_TOPIC_ID:'42'},
   outboundService:()=>{outbound++;return new Response('External access forbidden',{status:503});}});
  assert.ok(['127.0.0.1','localhost'].includes((await mf.ready).hostname));
  assert.equal((await mf.dispatchFetch(origin+'/fixture/bootstrap')).status,200);
  const db=await mf.getD1Database('DB');
  await db.prepare('CREATE TABLE auth_rate_limits(bucket TEXT PRIMARY KEY,hits INTEGER NOT NULL,expires_at INTEGER NOT NULL)').run();
  const split=s=>s.replace(/--[^\n]*/g,'').split(';').filter(x=>x.trim());
  for(const file of ['0018_account_foundation.sql','0019_deferred_game_profile.sql'])await db.batch(split(await readFile('drizzle/'+file,'utf8')).map(s=>db.prepare(s)));
  const migration=split(await readFile('drizzle/0021_nexus_support.sql','utf8'));
  await db.batch(migration.map(s=>db.prepare(s)));
  await db.batch(split(await readFile('drizzle/0022_rbac_read_boundary.sql','utf8')).map(s=>db.prepare(s)));
  assert.equal((await db.prepare('PRAGMA foreign_key_check').all()).results.length,0);
  assert.ok((await db.prepare("PRAGMA index_list('nexus_support_messages')").all()).results.some(r=>r.name==='support_history'));
  assert.ok((await db.prepare("PRAGMA foreign_key_list('nexus_support_messages')").all()).results.some(r=>r.table==='users'));
  await assert.rejects(db.batch(migration.map(s=>db.prepare(s))));
  for(const index of ['support_owner','support_history','support_due','support_topic'])assert.ok(await db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name=?").bind(index).first());
  await assert.rejects(db.prepare("INSERT INTO nexus_support_tickets(id,owner_id,source,subject,category,status,created_at,updated_at) VALUES('orphan','absent','launcher','fixture','general','open',0,0)").run());
  for(const id of ['alice','bob','staff'])await db.prepare("INSERT INTO users(id,email,minecraft_nick,password_hash,password_salt,created_at,status,username,display_name) VALUES(?,?,'','fixture-unusable','fixture',?,'active',?,?)").bind(id,id+'@example.invalid',Date.now(),id,id).run();
  for(const [token,user] of [[credentials.launcher,'alice'],[credentials.other,'bob']])await db.prepare('INSERT INTO launcher_sessions VALUES(?,?,?,?,?)').bind(hash(token),user,Date.now()+600000,Date.now(),Date.now()).run();
  await db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?)').bind(credentials.cookie,'alice',2,Date.now()+600000,Date.now()).run();
  await db.prepare("INSERT INTO nexus_support_staff VALUES('staff','99',1,1,'alice',0)").run();
  const python=process.env.SUPPORT_TEST_PYTHON;assert.ok(python);
  const post=async(path,body,bridge=false)=>{const r=await mf.dispatchFetch(origin+'/api/v1/support/'+path,{method:'POST',headers:{Authorization:'Bearer '+(bridge?credentials.bridge:credentials.launcher),'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},body:JSON.stringify(body)});assert.equal(r.status,200+(path==='tickets'?1:0));return r.json();};
  const processEnv=process.env;
  const launch=async(mode,task={},killAt=null)=>{
   const proc=spawn(python,['-B','tests/support_crash_fixture.py',mode,join(directory,'spool.db'),JSON.stringify(task)],{cwd:'D:/nexus-work',env:{SYSTEMROOT:processEnv.SYSTEMROOT,PYTHONPATH:'D:/nexus-work'}});
   let checkpoint=false,done=false,stderr='';proc.stderr.on('data',s=>stderr+=s);
   const exited=new Promise(resolve=>proc.on('exit',(code,signal)=>resolve({code,signal})));
   for await(const line of createInterface({input:proc.stdout})){
    const item=JSON.parse(line);
    if(item.checkpoint){assert.equal(item.checkpoint,killAt);checkpoint=true;proc.kill('SIGKILL');continue;}
    if(item.done){done=true;continue;}
    assert.ok(item.url.startsWith(origin+'/api/v1/support/bridge/'));
    assert.equal(new Headers(item.headers).get('authorization'),'Bearer '+credentials.bridge);
    const response=await mf.dispatchFetch(item.url,{method:item.method,headers:item.headers,body:item.body});
    proc.stdin.write(JSON.stringify({status:response.status,body:await response.json()})+'\n');
   }
   const exit=await exited;
   if(killAt)assert.ok(checkpoint&&!done);else{assert.ok(done,stderr);assert.equal(exit.code,0,stderr);}
  };
  const create=async text=>post('tickets',{subject:text,text});
  const claim=async()=>post('bridge/tasks/claim',{requestId:crypto.randomUUID()},true);
  const first=await create('Before send');const leased=(await claim()).tasks[0];
  await launch('lease',leased,'lease');assert.equal((await claim()).tasks.length,0);
  await db.prepare('UPDATE nexus_support_outbox SET lease_until=0 WHERE id=?').bind(leased.id).run();
  const renewed=(await claim()).tasks[0];assert.equal(renewed.id,leased.id);assert.notEqual(renewed.lease_token,leased.lease_token);
  await launch('deliver',renewed);
  await launch('spool',{},'spool');await launch('flush-events');
  // Duplicate update re-enters a new process and stays deduplicated.
  await launch('spool',{},'spool');await launch('flush-events');
  assert.equal((await db.prepare('SELECT count(*) AS n FROM nexus_support_messages WHERE ticket_id=?').bind(first.id).first()).n,2);
  await create('Unknown dispatch');const sending=(await claim()).tasks[0];
  await launch('dispatch',sending,'dispatch');
  await db.prepare('UPDATE nexus_support_outbox SET lease_until=0 WHERE id=?').bind(sending.id).run();
  assert.equal((await claim()).tasks.length,0);
  assert.equal((await db.prepare('SELECT state FROM nexus_support_outbox WHERE id=?').bind(sending.id).first()).state,'uncertain');
  const third=await create('ACK recovery');const ackTask=(await claim()).tasks[0];assert.equal(ackTask.ticket_id,third.id);
  await launch('receipt',ackTask,'receipt');await launch('flush-receipts');
  assert.equal((await db.prepare('SELECT state FROM nexus_support_outbox WHERE id=?').bind(ackTask.id).first()).state,'delivered');
  assert.equal((await readFile(join(directory,'spool.db.sent'),'utf8')).trim().split('\n').length,3);
  assert.equal(outbound,0);
 }finally{await mf?.dispose();await rm(directory,{recursive:true,force:true});}
});
