import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
import {Miniflare} from 'miniflare';
const statements=(await readFile('drizzle/0021_nexus_support.sql','utf8')).replace(/--[^\n]*/g,'').split(';').filter(s=>s.trim());
const source=await readFile('db/support/service.ts','utf8');
const {support}=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64'));
test('support schema: empty initialized accounts, upgrade preserves old rows, atomic repeat failure and staff uniqueness',async()=>{
 const mf=new Miniflare({modules:true,d1Databases:['DB'],script:'export default {fetch(){return new Response("fixture")}}'});
 try{
  const db=await mf.getD1Database('DB');await db.prepare('CREATE TABLE users(id TEXT PRIMARY KEY,status TEXT,email TEXT,password_hash TEXT)').run();
  await db.prepare("INSERT INTO users VALUES('old','active','old@example.invalid','fixture-hash')").run();
  await db.prepare('CREATE TABLE legacy_tickets(id TEXT PRIMARY KEY,body TEXT)').run();await db.prepare("INSERT INTO legacy_tickets VALUES('old-ticket','retained')").run();
  const before=await db.prepare('SELECT * FROM users').all();await db.batch(statements.map(s=>db.prepare(s)));
  assert.deepEqual((await db.prepare('SELECT * FROM users').all()).results,before.results);
  assert.equal((await db.prepare('SELECT body FROM legacy_tickets').first()).body,'retained');
  const actor={id:'old',source:'website'},api=support(db),data={subject:'Upgrade test',text:'Keep history'};
  const first=await api.create(actor,data,'upgrade-test-key');assert.equal((await api.create(actor,data,'upgrade-test-key')).id,first.id);
  await assert.rejects(db.batch(statements.map(s=>db.prepare(s))));assert.equal((await api.history(actor,first.id)).messages.length,1);
  await db.prepare("INSERT INTO users VALUES('other','active','other@example.invalid','fixture')").run();
  await db.prepare("INSERT INTO nexus_support_staff VALUES('old','99',1,1,'old',0)").run();
  await assert.rejects(db.prepare("INSERT INTO nexus_support_staff VALUES('other','99',1,1,'old',0)").run());
  await db.prepare('ALTER TABLE users RENAME COLUMN status TO legacy_status').run();
  await assert.rejects(api.event({eventId:'missing-column-test',actorId:'99',chatId:'-100123',topicId:'42',text:'Reply',replyToMessageId:'10'},{botId:'1',chatId:'-100123',topicId:'42'}));
  assert.equal((await db.prepare('SELECT count(*) n FROM nexus_support_messages').first()).n,1);
 }finally{await mf.dispose();}
});
