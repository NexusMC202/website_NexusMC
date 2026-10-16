import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
async function load(path){
 const b=await build({entryPoints:[path],bundle:true,write:false,format:'esm',platform:'node',plugins:[{name:'isolated',setup(b){
 b.onResolve({filter:/cloudflare:workers$|db\/auth$|db\/authRateLimit$|db\/minecraftServer$/},a=>({path:a.path,namespace:'fixture'}));
 b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:a.path==='cloudflare:workers'?'export const env=globalThis.passwordFenceFixture;':a.path.endsWith('authRateLimit')?'export const guardAuthRequest=async r=>r;':a.path.endsWith('minecraftServer')?'export const allowMinecraftNick=()=>{throw Error("External forbidden")};export const offlineMinecraftUuid=()=>"fixture";':`export const ensureAuthTables=async()=>{};export const verifyAndUpgradePassword=(p,u)=>globalThis.passwordFenceVerify(u);export const recordUserActivity=async()=>{};export const sessionCookie=()=>"fixture";export const hashLauncherToken=async()=>"fixture-token";export const accountSecuritySignals=async()=>({deviceHash:"fixture",ipHash:"fixture"});export const bindAccountDevice=async()=>true;export const recordAccountSecurityEvent=async()=>{};export const accountResponse=(v,o)=>Response.json(v,o);`}));
 } }]});return import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
}
test('actual Website and Launcher login refuse a verifier replaced before session issuance',async()=>{
 const mf=new Miniflare({modules:true,d1Databases:['DB'],script:'export default {fetch(){return new Response("fixture")}}',outboundService:()=>{throw Error('External forbidden');}});
 try {
 const db=await mf.getD1Database('DB');globalThis.passwordFenceFixture={DB:db};
 await db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT,minecraft_nick TEXT,password_hash TEXT,password_salt TEXT,status TEXT,skin_key TEXT,skin_model TEXT,is_admin INTEGER,username TEXT,display_name TEXT,avatar TEXT,tester INTEGER); CREATE TABLE sessions(id TEXT PRIMARY KEY,user_id TEXT,remaining_entries INTEGER,expires_at INTEGER,created_at INTEGER); CREATE TABLE launcher_sessions(token_hash TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER,created_at INTEGER,last_used_at INTEGER); INSERT INTO users(id,email,minecraft_nick,password_hash,password_salt,status,tester) VALUES('a','a@example.invalid','','fixture-old','fixture-salt','active',1);");
 for(const path of ['app/api/auth/login/route.ts','app/api/launcher/auth/login/route.ts']){
  await db.exec("UPDATE users SET password_hash='fixture-old'");
  globalThis.passwordFenceVerify=async()=>{await db.exec("UPDATE users SET password_hash='fixture-reset'");return true;};
  const api=await load(path),req=()=>new Request('https://fixture.invalid/',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:'a@example.invalid',password:'fixture-only',deviceId:'fixture-only'})});
  assert.equal((await api.POST(req())).status,403);
  assert.equal((await db.prepare('SELECT count(*) n FROM sessions').first()).n,0);
  assert.equal((await db.prepare('SELECT count(*) n FROM launcher_sessions').first()).n,0);
 }
 } finally {delete globalThis.passwordFenceFixture;delete globalThis.passwordFenceVerify;await mf.dispose();}
});
