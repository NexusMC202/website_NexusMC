import {skinBytes} from './helpers/skin-fixture.mjs';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
test('actual frame/background endpoints fence session, entitlement revocation, expiry and atomic audit',async()=>{
 const mf=new Miniflare({modules:true,d1Databases:['DB'],script:'export default {fetch(){return new Response("fixture")}}',outboundService:()=>{throw Error('external forbidden');}});
 try{
 const db=await mf.getD1Database('DB'),now=Date.now();globalThis.profileFixture={DB:db};
 await db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,status TEXT,active_frame TEXT,active_background TEXT); CREATE TABLE sessions(id TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER,remaining_entries INTEGER); CREATE TABLE products(id TEXT PRIMARY KEY,type TEXT); CREATE TABLE entitlements(id TEXT PRIMARY KEY,user_id TEXT,resource_id TEXT,revoked_at INTEGER,expires_at INTEGER); CREATE TABLE user_activity(id TEXT PRIMARY KEY,user_id TEXT,kind TEXT,detail TEXT,source TEXT,created_at INTEGER); CREATE TABLE store_audit_log(id TEXT PRIMARY KEY,actor_id TEXT,action TEXT,target_type TEXT,target_id TEXT,detail_json TEXT,created_at INTEGER); INSERT INTO users VALUES('alice','active',NULL,NULL); INSERT INTO products VALUES('frame','PROFILE_FRAME'),('background','PROFILE_BACKGROUND'); INSERT INTO entitlements VALUES('f','alice','frame',NULL,NULL),('b','bob','background',NULL,NULL)");
 for(const sql of (await readFile('drizzle/0032_cosmetic_operation_receipts.sql','utf8')).split(';').filter(x=>x.trim()))await db.prepare(sql).run();
 await db.prepare("INSERT INTO sessions VALUES('session','alice',?,2)").bind(now+600000).run();
 const b=await build({entryPoints:['db/profileCosmeticWrite.ts'],bundle:true,write:false,format:'esm',platform:'node',plugins:[{name:'fixture',setup(b){b.onResolve({filter:/cloudflare:workers$|^\.\/auth$/},a=>({path:a.path,namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:a.path==='cloudflare:workers'?'export const env=globalThis.profileFixture;':'export const ensureAuthTables=async()=>{};export const authenticatedUser=async()=>({id:"alice"});export const readSessionId=()=>"session";'}));}}]});
 const api=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
 const send=(kind,productId)=>api.selectProfileCosmetic(new Request('https://fixture.invalid/',{method:'PATCH',headers:{'content-type':'application/json','x-cosmetic-context':'alice:3f3af1ecebbd1410ab417ec0d27bbfcb5d340e177ae159b59fc8626c2dfd9175','idempotency-key':'select-'+kind+'-'+String(productId)},body:JSON.stringify({productId})}),kind);
 assert.equal((await send('background','background')).status,403);
 assert.equal((await send('frame','frame')).status,200);assert.equal((await send('frame','frame')).status,200);
 await db.exec("UPDATE entitlements SET revoked_at=1 WHERE id='f'");assert.equal((await send('frame','frame')).status,403);
 await db.exec("UPDATE entitlements SET revoked_at=NULL,expires_at=1 WHERE id='f'");assert.equal((await send('frame','frame')).status,403);
 await db.exec("UPDATE entitlements SET expires_at=NULL WHERE id='f'; DELETE FROM sessions");assert.equal((await send('frame',null)).status,403);
 await db.prepare("INSERT INTO sessions VALUES('session','alice',?,2)").bind(now+600000).run();
 await db.exec("CREATE TRIGGER reject_audit BEFORE INSERT ON store_audit_log BEGIN SELECT RAISE(ABORT,'private fixture detail'); END");
 const failure=await send('frame',null);assert.equal(failure.status,503);assert.equal((await failure.text()).includes('private fixture'),false);
 assert.equal((await db.prepare('SELECT active_frame FROM users').first()).active_frame,'frame');assert.equal((await db.prepare('SELECT count(*) n FROM user_activity').first()).n,1);
 await db.exec('DROP TRIGGER reject_audit');assert.equal((await send('frame',null)).status,200);
 assert.equal((await db.prepare('SELECT count(*) n FROM store_audit_log').first()).n,2);
 await db.exec("ALTER TABLE users ADD COLUMN skin_key TEXT; ALTER TABLE users ADD COLUMN skin_model TEXT; UPDATE users SET skin_key='old-key',skin_model='default'");
 await db.exec('CREATE TABLE figura_avatars(player_uuid TEXT PRIMARY KEY,object_key TEXT)');for(const q of (await readFile('drizzle/0034_upload_effect_ledger.sql','utf8')).split(';').filter(s=>s.trim()))await db.prepare(q).run();
 const objects=new Map([['old-key',new Uint8Array([1])]]);
 globalThis.profileFixture.SKINS={put:async(key,bytes)=>{objects.set(key,bytes);await db.exec('DELETE FROM sessions');}};
 const skinBundle=await build({entryPoints:['app/api/profile/skin/route.ts'],bundle:true,write:false,format:'esm',platform:'node',plugins:[{name:'fixture-skin',setup(b){b.onResolve({filter:/cloudflare:workers$|db\/auth$/},a=>({path:a.path,namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:a.path==='cloudflare:workers'?'export const env=globalThis.profileFixture;':'export const ensureAuthTables=async()=>{};export const authenticatedUser=async()=>({id:"alice",skin_key:"old-key",skin_model:"default"});export const readSessionId=()=>"session";export const validateMinecraftSkin=()=>true;'}));}}]});
 const skin=await import('data:text/javascript;base64,'+Buffer.from(skinBundle.outputFiles[0].text).toString('base64'));
 const bytes=skinBytes();const form=new FormData();form.set('skin',new File([bytes],'fixture.png',{type:'image/png'}));
 assert.equal((await skin.PUT(new Request('https://fixture.invalid/',{method:'PUT',body:form}))).status,409);
 assert.equal((await db.prepare('SELECT skin_key FROM users').first()).skin_key,'old-key');assert.deepEqual(objects.get('old-key'),new Uint8Array([1]));assert.equal(objects.size,2);
 assert.ok([...objects.keys()].find(k=>k.startsWith('skins/alice/')&&k!=='old-key'));
 assert.equal((await skin.PATCH(new Request('https://fixture.invalid/',{method:'PATCH',headers:{'content-type':'application/json'},body:'{"model":"slim"}'}))).status,409);
 assert.equal((await db.prepare('SELECT skin_model FROM users').first()).skin_model,'default');
 await db.exec("ALTER TABLE users ADD COLUMN active_name_color TEXT; ALTER TABLE users ADD COLUMN name_style_mode TEXT; CREATE TABLE user_entitlements(user_id TEXT,entitlement_key TEXT,expires_at INTEGER); CREATE TABLE subscriptions(user_id TEXT,status TEXT,current_period_end INTEGER,plan_id TEXT); INSERT INTO user_entitlements VALUES('alice','NAME_COLOR_CUSTOM',NULL)");
 await db.prepare("INSERT INTO sessions VALUES('session','alice',?,2)").bind(now+600000).run();
 const colorBundle=await build({entryPoints:['app/api/profile/name-color/route.ts'],bundle:true,write:false,format:'esm',platform:'node',plugins:[{name:'fixture-color',setup(b){b.onResolve({filter:/cloudflare:workers$|db\/auth$/},a=>({path:a.path,namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:a.path==='cloudflare:workers'?'export const env=globalThis.profileFixture;':'export const ensureAuthTables=async()=>{};export const authenticatedUser=async()=>({id:"alice"});export const readSessionId=()=>"session";'}));}}]});
 const color=await import('data:text/javascript;base64,'+Buffer.from(colorBundle.outputFiles[0].text).toString('base64'));
 const setColor=()=>color.PATCH(new Request('https://fixture.invalid/',{method:'PATCH',headers:{'content-type':'application/json','x-cosmetic-context':'alice:3f3af1ecebbd1410ab417ec0d27bbfcb5d340e177ae159b59fc8626c2dfd9175','idempotency-key':'color-fixture-key'},body:'{"color":"#ABCDEF"}'}));
 globalThis.profileFixture.DB={prepare:q=>db.prepare(q),batch:async qs=>{await db.exec('DELETE FROM user_entitlements');return db.batch(qs);}};
 assert.equal((await setColor()).status,403);assert.equal((await db.prepare('SELECT active_name_color FROM users').first()).active_name_color,null);
 globalThis.profileFixture.DB=db;await db.exec("INSERT INTO user_entitlements VALUES('alice','NAME_COLOR_CUSTOM',NULL)");assert.equal((await setColor()).status,200);assert.equal((await setColor()).status,200);
 assert.equal((await db.prepare('SELECT name_style_mode FROM users').first()).name_style_mode,'COLOR');
 await db.exec("ALTER TABLE users ADD COLUMN active_tag TEXT; CREATE TABLE server_design_credits(user_id TEXT,server_id TEXT,kind TEXT,balance INTEGER); CREATE TABLE user_tags(user_id TEXT,tag_id TEXT,expires_at INTEGER); CREATE TABLE cosmetic_tags(id TEXT,display_text TEXT,prefix TEXT,suffix TEXT,color TEXT,available INTEGER); CREATE TABLE personal_tags(user_id TEXT,style_json TEXT); INSERT INTO user_tags VALUES('alice','fixture-tag',NULL); INSERT INTO cosmetic_tags VALUES('fixture-tag','Fixture','[',']','#FFFFFF',1)");
 const tagBundle=await build({entryPoints:['app/api/profile/cosmetics/route.ts'],bundle:true,write:false,format:'esm',platform:'node',plugins:[{name:'fixture-tag',setup(b){b.onResolve({filter:/cloudflare:workers$|db\/auth$/},a=>({path:a.path,namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:a.path==='cloudflare:workers'?'export const env=globalThis.profileFixture;':'export const ensureAuthTables=async()=>{};export const authenticatedUser=async()=>({id:"alice"});export const readSessionId=()=>"session";'}));}}]});
 const tagApi=await import('data:text/javascript;base64,'+Buffer.from(tagBundle.outputFiles[0].text).toString('base64'));
 const chooseTag=()=>tagApi.PATCH(new Request('https://fixture.invalid/',{method:'PATCH',headers:{'content-type':'application/json','x-cosmetic-context':'alice:3f3af1ecebbd1410ab417ec0d27bbfcb5d340e177ae159b59fc8626c2dfd9175','idempotency-key':'active-tag-key'},body:'{"activeTag":"fixture-tag"}'}));
 globalThis.profileFixture.DB={prepare:q=>db.prepare(q),batch:async qs=>{await db.exec('DELETE FROM user_tags');return db.batch(qs);}};
 assert.equal((await chooseTag()).status,403);assert.equal((await db.prepare('SELECT active_tag FROM users').first()).active_tag,null);
 globalThis.profileFixture.DB=db;await db.exec("INSERT INTO user_tags VALUES('alice','fixture-tag',NULL)");assert.equal((await chooseTag()).status,200);assert.equal((await chooseTag()).status,200);assert.equal((await db.prepare('SELECT active_tag FROM users').first()).active_tag,'fixture-tag');



 }finally{delete globalThis.profileFixture;await mf.dispose();}
});
