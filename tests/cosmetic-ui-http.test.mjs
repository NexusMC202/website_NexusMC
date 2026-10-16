import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
const auth=await readFile('db/auth.ts','utf8');
const actualUser=auth.slice(auth.indexOf('export async function authenticatedUser'),auth.indexOf('export function validateMinecraftSkin'));
const actualSession=auth.slice(auth.indexOf('export function readSessionId'),auth.indexOf('export function accountResponse'));
async function route(path){
 const b=await build({entryPoints:[path],bundle:true,write:false,format:'esm',platform:'node',plugins:[{name:'local-auth',setup(b){
 b.onResolve({filter:/cloudflare:workers$|db\/auth$/},a=>({path:a.path,namespace:'fixture'}));
 b.onLoad({filter:/.*/,namespace:'fixture'},a=>({loader:'ts',contents:a.path==='cloudflare:workers'?'export const env=globalThis.uiFixture;':'const env=globalThis.uiFixture;export const ensureAuthTables=async()=>{};'+actualUser+actualSession}));
 }}]});return import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
}
test('actual cookie principal, cosmetic HTTP handlers and read-only receipt recovery with isolated D1',async()=>{
 const mf=new Miniflare({modules:true,d1Databases:['DB'],script:'export default {fetch(){return new Response("fixture")}}',outboundService:()=>{throw Error('external forbidden');}});
 try{
 const db=await mf.getD1Database('DB');globalThis.uiFixture={DB:db};
 const fields=['email','minecraft_nick','minecraft_uuid','skin_key','skin_model','active_name_color','name_style_mode','name_style_secondary','name_gradient_json','name_rainbow_json','name_glyph','active_tag','active_background','active_frame','is_admin'];
 await db.exec('CREATE TABLE users(id TEXT PRIMARY KEY,status TEXT,'+fields.map(k=>k+' TEXT').join(',')+'); CREATE TABLE sessions(id TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER,remaining_entries INTEGER); CREATE TABLE products(id TEXT PRIMARY KEY,type TEXT); CREATE TABLE entitlements(id TEXT PRIMARY KEY,user_id TEXT,resource_id TEXT,revoked_at INTEGER,expires_at INTEGER); CREATE TABLE user_activity(id TEXT PRIMARY KEY,user_id TEXT,kind TEXT,detail TEXT,source TEXT,created_at INTEGER); CREATE TABLE store_audit_log(id TEXT PRIMARY KEY,actor_id TEXT,action TEXT,target_type TEXT,target_id TEXT,detail_json TEXT,created_at INTEGER); CREATE TABLE user_entitlements(user_id TEXT,entitlement_key TEXT,expires_at INTEGER); CREATE TABLE subscriptions(user_id TEXT,status TEXT,current_period_end INTEGER,plan_id TEXT); CREATE TABLE server_design_credits(user_id TEXT,server_id TEXT,kind TEXT,balance INTEGER,updated_at INTEGER); CREATE TABLE personal_tags(user_id TEXT PRIMARY KEY,style_json TEXT,updated_at INTEGER); CREATE TABLE user_tags(user_id TEXT,tag_id TEXT,expires_at INTEGER); CREATE TABLE cosmetic_tags(id TEXT,display_text TEXT,prefix TEXT,suffix TEXT,color TEXT,available INTEGER);');
 await db.exec("INSERT INTO users(id,status) VALUES('alice','active'),('bob','active'); INSERT INTO products VALUES('frame','PROFILE_FRAME'),('background','PROFILE_BACKGROUND'); INSERT INTO entitlements VALUES('f','alice','frame',NULL,NULL),('b','alice','background',NULL,NULL); INSERT INTO user_entitlements VALUES('alice','NAME_COLOR_CUSTOM',NULL),('alice','TAG_CUSTOM',NULL); INSERT INTO server_design_credits VALUES('alice','main','CUSTOM_TAG',1,0),('alice','main','NICKNAME_DESIGN',1,0);");
 await db.prepare('INSERT INTO sessions VALUES(?,?,?,2),(?,?,?,2)').bind('session','alice',Date.now()+600000,'session-b','bob',Date.now()+600000).run();
 for(const sql of (await readFile('drizzle/0032_cosmetic_operation_receipts.sql','utf8')).split(';').filter(x=>x.trim()))await db.prepare(sql).run();
 const status=await route('app/api/profile/operations/route.ts');
 const handlers={frame:await route('app/api/me/cosmetics/frame/route.ts'),background:await route('app/api/me/cosmetics/background/route.ts'),tag:await route('app/api/profile/tag/route.ts'),'name-style':await route('app/api/profile/name-style/route.ts'),'name-color':await route('app/api/profile/name-color/route.ts'),'active-tag':await route('app/api/profile/cosmetics/route.ts')};
 const clientBundle=await build({entryPoints:['app/profile/cosmetic-journal.ts'],bundle:true,write:false,format:'esm',platform:'node'});
 const {CosmeticJournal,cosmeticHash,canonicalCosmetic}=await import('data:text/javascript;base64,'+Buffer.from(clientBundle.outputFiles[0].text).toString('base64'));
 let cookie='session',raw=null,posts=0,loseReply=false;
 const pathOps={'/api/me/cosmetics/frame':'frame','/api/me/cosmetics/background':'background','/api/profile/tag':'tag','/api/profile/name-style':'name-style','/api/profile/name-color':'name-color','/api/profile/cosmetics':'active-tag'};
 const transport=async(url,init={})=>{
  const headers=new Headers(init.headers);headers.set('cookie','nexus_session='+cookie);
  const request=new Request('https://fixture.invalid'+url,{...init,headers});
  if(url.startsWith('/api/profile/operations'))return status.GET(request);
  posts++;assert.ok(raw);const response=await handlers[pathOps[url]].PATCH(request);if(loseReply&&response.ok){loseReply=false;throw Error('lost committed response');}return response;
 };
 const journal=new CosmeticJournal({getItem:()=>raw,setItem:(_,v)=>{raw=v;}},transport,async(_,work)=>work());
 const context=await journal.verifiedIdentity();assert.equal(context.accountId,'alice');assert.equal(context.resource,'main:user:alice');assert.equal(context.sessionBinding,await cosmeticHash('session'));
 const before=(await db.prepare('SELECT remaining_entries n FROM sessions WHERE id=?').bind('session').first()).n;await journal.verifiedIdentity();assert.equal((await db.prepare('SELECT remaining_entries n FROM sessions WHERE id=?').bind('session').first()).n,before);
 const payload={productId:'frame'};loseReply=true;assert.equal((await journal.submit(context,'frame',payload)).activeFrame,'frame');assert.equal(posts,1);
 await journal.submit(context,'frame',payload);assert.equal(posts,1);assert.equal((await db.prepare('SELECT count(*) n FROM user_activity').first()).n,1);assert.equal((await db.prepare('SELECT count(*) n FROM store_audit_log').first()).n,1);
 const e=JSON.parse(raw).entries[0],hash=await cosmeticHash(canonicalCosmetic(payload));
 const send=(body,key=e.key,ctx=context,c=cookie)=>handlers.frame.PATCH(new Request('https://fixture.invalid/',{method:'PATCH',headers:{cookie:'nexus_session='+c,'content-type':'application/json','idempotency-key':key,'x-cosmetic-context':ctx.accountId+':'+ctx.sessionBinding,'x-cosmetic-payload-hash':hash},body:JSON.stringify(body)}));
 const parallel=await Promise.all([send(payload),send(payload)]);assert.deepEqual(parallel.map(r=>r.status),[200,200]);assert.equal((await db.prepare('SELECT count(*) n FROM user_activity').first()).n,1);assert.equal((await db.prepare('SELECT count(*) n FROM store_audit_log').first()).n,1);
 assert.equal((await send({productId:'background'})).status,409);assert.equal((await send(payload,'different-operation',context,'session-b')).status,403);
 assert.equal((await handlers.frame.PATCH(new Request('https://fixture.invalid/',{method:'PATCH',headers:{cookie:'nexus_session=session','content-type':'application/json'},body:JSON.stringify(payload)}))).status,428);
 assert.equal((await handlers.frame.PATCH(new Request('https://fixture.invalid/',{method:'PATCH',headers:{cookie:'nexus_session=session','content-type':'application/json','idempotency-key':'legacy-key-no-context'},body:JSON.stringify(payload)}))).status,428);
 const lookup=(key=e.key,h=hash,resource=context.resource)=>status.GET(new Request('https://fixture.invalid/api/profile/operations?'+new URLSearchParams({operation:'frame',resource,key,payloadHash:h}),{headers:{cookie:'nexus_session='+cookie,'x-cosmetic-context':context.accountId+':'+context.sessionBinding}}));
 assert.equal((await (await lookup('absent-key')).json()).state,'UNKNOWN');assert.equal((await lookup(e.key,'0'.repeat(64))).status,409);assert.equal((await lookup(e.key,hash,'main:user:bob')).status,403);
 // Other real operations use raw request hashes despite backend normalization.
 for(const [op,body] of [['background',{productId:'background'}],['tag',{text:' Fixture ',mode:'COLOR',color:'#ffffff',colors:['#ffffff','#a855f7'],direction:'LEFT_TO_RIGHT'}],['name-style',{mode:'COLOR',primary:'#ffffff',secondary:'#a855f7',glyph:'DEFAULT'}],['name-color',{color:' #abcdef '}],['active-tag',{activeTag:null}]])assert.equal((await journal.submit(context,op,body)).ok,true);
 assert.equal((await db.prepare('SELECT balance FROM server_design_credits WHERE kind=?').bind('CUSTOM_TAG').first()).balance,1);
 // All writes roll back under setting/activity/audit/receipt errors. Debit stays closed.
 for(const [table,event] of [['users','UPDATE'],['user_activity','INSERT'],['store_audit_log','INSERT'],['cosmetic_operation_receipts','UPDATE']]){
  await db.exec(`CREATE TRIGGER failure BEFORE ${event} ON ${table} BEGIN SELECT RAISE(ABORT,'private fixture error'); END`);
  const oldCounts=await db.prepare('SELECT (SELECT count(*) FROM user_activity) activity,(SELECT count(*) FROM store_audit_log) audit,(SELECT count(*) FROM cosmetic_operation_receipts) receipts').first();
  assert.equal((await send({productId:null},'rollback-key-'+table,context)).status,409); // Wrong raw hash rejected before batch.
  const nullHash=await cosmeticHash('{"productId":null}');
  const r=await handlers.frame.PATCH(new Request('https://fixture.invalid/',{method:'PATCH',headers:{cookie:'nexus_session=session','content-type':'application/json','idempotency-key':'rollback-key-'+table,'x-cosmetic-context':context.accountId+':'+context.sessionBinding,'x-cosmetic-payload-hash':nullHash},body:'{"productId":null}'}));
  assert.equal(r.status,503);assert.doesNotMatch(await r.text(),/private fixture/);assert.deepEqual(await db.prepare('SELECT (SELECT count(*) FROM user_activity) activity,(SELECT count(*) FROM store_audit_log) audit,(SELECT count(*) FROM cosmetic_operation_receipts) receipts').first(),oldCounts);await db.exec('DROP TRIGGER failure');
 }
 // A fresh cookie for the same actor cannot carry the old operation context.
 await db.prepare('INSERT INTO sessions VALUES(?,?,?,2)').bind('new-session','alice',Date.now()+600000).run();
 assert.equal((await send(payload,'stale-session-key',context,'new-session')).status,403);
 const oldJson=(await db.prepare("SELECT response_json FROM cosmetic_operation_receipts WHERE operation='frame'").first()).response_json;
 await db.prepare("UPDATE cosmetic_operation_receipts SET response_json=? WHERE operation='frame'").bind('{"ok":true,"activeFrame":"frame","token":"private-secret"}').run();
 const corrupt=await lookup();assert.equal(corrupt.status,503);assert.doesNotMatch(await corrupt.text(),/private-secret|token/);
 await db.prepare("UPDATE cosmetic_operation_receipts SET response_json=? WHERE operation='frame'").bind(oldJson).run();
 assert.equal((await status.GET(new Request('https://fixture.invalid/api/profile/operations?operation=frame&operation=tag',{headers:{cookie:'nexus_session=session'}}))).status,400);
 // Credit-only remains rejected despite a valid journal protocol.
 await db.exec('DELETE FROM user_entitlements');
 const creditPayload={text:'Credit',mode:'COLOR',color:'#FFFFFF',colors:['#FFFFFF','#A855F7'],direction:'LEFT_TO_RIGHT'};
 const creditResponse=await handlers.tag.PATCH(new Request('https://fixture.invalid/',{method:'PATCH',headers:{cookie:'nexus_session=session','content-type':'application/json','idempotency-key':'closed-credit-key','x-cosmetic-context':context.accountId+':'+context.sessionBinding,'x-cosmetic-payload-hash':await cosmeticHash(canonicalCosmetic(creditPayload))},body:canonicalCosmetic(creditPayload)}));
 assert.equal(creditResponse.status,403);assert.equal((await db.prepare('SELECT balance FROM server_design_credits WHERE kind=?').bind('CUSTOM_TAG').first()).balance,1);
 cookie='session-b';await assert.rejects(journal.submit(context,'frame',payload),{code:'ACCOUNT_CHANGED'});
 cookie='session';await db.exec("DELETE FROM sessions WHERE id='session'");await assert.rejects(journal.submit(context,'frame',payload),{code:'IDENTITY_UNAVAILABLE'});assert.equal((await lookup()).status,401);
 }finally{delete globalThis.uiFixture;await mf.dispose();}
});
