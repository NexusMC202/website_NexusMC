import test from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import {Miniflare} from 'miniflare';
test('actual session restoration atomically consumes entries and rejects revoked identity between lookup and commit',async()=>{
 const mf=new Miniflare({modules:true,d1Databases:['DB'],script:'export default {fetch(){return new Response("fixture")}}',outboundService:()=>{throw Error('external forbidden');}});
 try{
 const db=await mf.getD1Database('DB');globalThis.sessionFixture={DB:db};
 await db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,status TEXT,email TEXT,minecraft_nick TEXT,skin_key TEXT,skin_model TEXT,active_name_color TEXT,name_style_mode TEXT,name_style_secondary TEXT,name_glyph TEXT,is_admin INTEGER); CREATE TABLE sessions(id TEXT PRIMARY KEY,user_id TEXT,remaining_entries INTEGER,expires_at INTEGER); INSERT INTO users(id,status,email,minecraft_nick) VALUES('alice','active','fixture@example.invalid','Fixture');");
 await db.prepare("INSERT INTO sessions VALUES('fixture','alice',2,?)").bind(Date.now()+600000).run();
 const b=await build({entryPoints:['app/api/auth/session/route.ts'],bundle:true,write:false,format:'esm',platform:'node',plugins:[{name:'fixture',setup(b){b.onResolve({filter:/cloudflare:workers$|db\/auth$|db\/authRateLimit$|db\/nicknameAccess$/},a=>({path:a.path,namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:a.path==='cloudflare:workers'?'export const env=globalThis.sessionFixture;':a.path.endsWith('authRateLimit')?'export const guardAuthRequest=async r=>r;':a.path.endsWith('nicknameAccess')?'export const canChangeNickname=async()=>false;':'export const ensureAuthTables=async()=>{};export const readSessionId=()=>"fixture";export const sessionCookie=()=>"fixture=; Max-Age=0";'}));}}]});
 const api=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
 const send=()=>api.POST(new Request('https://fixture.invalid/',{method:'POST'}));
 const results=await Promise.all([send(),send(),send()]);assert.equal(results.filter(r=>r.status===200).length,2);assert.equal(results.filter(r=>r.status===401).length,1);
 assert.equal((await db.prepare('SELECT remaining_entries FROM sessions').first())?.remaining_entries??0,0);
 await db.prepare("INSERT OR REPLACE INTO sessions VALUES('fixture','alice',2,?)").bind(Date.now()+600000).run();
 globalThis.sessionFixture.DB={prepare(sql){if(sql.startsWith('UPDATE sessions'))return {bind(...args){return {async first(){await db.exec("UPDATE users SET status='blocked'");return db.prepare(sql).bind(...args).first();}};}};return db.prepare(sql);}};
 assert.equal((await send()).status,401);assert.equal((await db.prepare('SELECT remaining_entries FROM sessions').first()).remaining_entries,2);
 }finally{delete globalThis.sessionFixture;await mf.dispose();}
});
