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

test('actual Qt SupportPage to local Worker backend with cancelled cross-account send', {timeout:90000},async()=>{
 const directory=await mkdtemp(join(tmpdir(),'nexus-support-phase3-'));
 let mf,child;let outbound=0;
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
  child=spawn(python,['-B','tests/support_launcher_ui_fixture.py'],{cwd:'D:/nexus-work',env:{SYSTEMROOT:process.env.SYSTEMROOT,QT_QPA_PLATFORM:'offscreen',PYTHONPATH:'D:/nexus-work;D:/nexus2/launcher-next;D:/nexus2/content-deps;D:/nexus-work/.build-venv-py312/Lib/site-packages'}});
  let done,stderr='';child.stderr.on('data',s=>{stderr+=s;});
  const exited=new Promise(resolve=>child.on('exit',resolve));
  for await(const line of createInterface({input:child.stdout})){
   const item=JSON.parse(line);
   if(item.done){done=item;continue;}
   assert.ok(item.url.startsWith(origin+'/'));assert.ok(!item.url.includes('workers.dev'));
   if(item.fixture==='revoke'){await db.prepare('UPDATE nexus_support_staff SET can_reply=0,can_manage=0').run();child.stdin.write('{"status":200,"body":{"ok":true}}\n');continue;}
   const headers=new Headers(item.headers);
   if(headers.has('authorization'))assert.ok([credentials.launcher,credentials.other,credentials.bridge].some(v=>headers.get('authorization')==='Bearer '+v));
   if(headers.has('cookie'))assert.equal(headers.get('cookie'),'nexus_session='+credentials.cookie);
   const response=await mf.dispatchFetch(item.url,{method:item.method,headers:item.headers,body:item.body});
   child.stdin.write(JSON.stringify({status:response.status,body:await response.json()})+'\n');
  }
  assert.equal(await exited,0,stderr);assert.deepEqual(done,{done:true,gui:true,cancelled:true});assert.equal(outbound,0);
 }finally{child?.kill();await mf?.dispose();await rm(directory,{recursive:true,force:true});}
});
