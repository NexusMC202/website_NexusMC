// Local fixture server only. Never loads project .env/hosting/wrangler configs.
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import {createServer} from 'node:http';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const dir=await mkdtemp(join(tmpdir(),'nexus-phase4-ui-'));
const worker=await build({stdin:{contents:`import{env}from'cloudflare:workers';import{ensureAuthTables,hashPassword}from'./db/auth';import{supportHTTP}from'./db/support/http';import{POST as login}from'./app/api/auth/login/route';export default{async fetch(r){const p=new URL(r.url).pathname;if(p==='/fixture/init'){await ensureAuthTables();return Response.json({ok:true});}if(p==='/fixture/hash')return Response.json(await hashPassword('Phase4-fixture-password'));if(p==='/api/auth/login')return login(r);return supportHTTP(r);}};`,loader:'ts',resolveDir:process.cwd()},bundle:true,write:false,format:'esm',external:['cloudflare:workers','node:*']});
const mf=new Miniflare({host:'127.0.0.1',port:0,modules:true,script:worker.outputFiles[0].text,compatibilityDate:'2026-05-22',compatibilityFlags:['nodejs_compat'],d1Databases:{DB:'phase4-fresh-ui'},d1Persist:dir,bindings:{PASSWORD_PEPPER:'phase4-fixture-only',NEXUS_SUPPORT_ENABLED:'true'},outboundService:()=>new Response('External forbidden',{status:503})});
await mf.dispatchFetch('http://127.0.0.1/fixture/init');const db=await mf.getD1Database('DB');
await db.prepare('CREATE TABLE auth_rate_limits(bucket TEXT PRIMARY KEY,hits INTEGER NOT NULL,expires_at INTEGER NOT NULL)').run();
for(const file of ['0018_account_foundation.sql','0019_deferred_game_profile.sql','0021_nexus_support.sql'])await db.batch((await readFile('drizzle/'+file,'utf8')).replace(/--[^\n]*/g,'').split(';').filter(s=>s.trim()).map(s=>db.prepare(s)));
const password=await(await mf.dispatchFetch('http://127.0.0.1/fixture/hash')).json();
await db.prepare("INSERT INTO users(id,email,minecraft_nick,password_hash,password_salt,created_at,status) VALUES('phase4','phase4@example.invalid','',?,?,?,'active')").bind(password.hash,password.salt,Date.now()).run();
const ticket='a'.repeat(64),foreign='b'.repeat(64);
await db.prepare("INSERT INTO users(id,email,minecraft_nick,password_hash,password_salt,created_at,status) VALUES('other','other@example.invalid','','fixture','fixture',0,'active')").run();
for(const [id,owner] of [[ticket,'phase4'],[foreign,'other']])await db.prepare("INSERT INTO nexus_support_tickets VALUES(?,?,'website','Phase4 history','general','waiting_for_staff',NULL,1,0,0,NULL)").bind(id,owner).run();
await db.batch(Array.from({length:112},(_,i)=>db.prepare("INSERT INTO nexus_support_messages(id,ticket_id,author_id,source,body,event_id,request_hash,created_at) VALUES(?,?,'phase4','website',?,?,?,0)").bind('fixture-'+i,ticket,'History '+i,'fixture-event-'+i,'fixture')));
const ui=await build({stdin:{contents:`import React from'react';import{createRoot}from'react-dom/client';import Page from'./app/support/page.tsx';import'./app/design/tokens.css';import'./app/obsidian.css';createRoot(document.getElementById('root')).render(<Page/>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,jsx:'automatic',outdir:'fixture',entryNames:'preview',plugins:[{name:'shell-fixture',setup(b){b.onResolve({filter:/^next\/link$/},()=>({path:'link',namespace:'fixture'}));b.onResolve({filter:/i18n\/provider$/},()=>({path:'locale',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:a.path==='link'?`import React from'react';export default function Link(p){return React.createElement('a',p,p.children)}`:`export function useI18n(){return{locale:'en'}}`,loader:'js',resolveDir:process.cwd()}));}}]});
let failNext=false;
const server=createServer(async(req,res)=>{try{
 const url=new URL(req.url,'http://127.0.0.1:6144');let data='';for await(const c of req)data+=c;
 if(url.pathname==='/fixture/fail-next'){failNext=true;res.end('armed');return;}
 if(url.pathname.startsWith('/api/')){
  if(failNext&&req.method==='POST'&&url.pathname.includes('/messages')){failNext=false;res.writeHead(503,{'Content-Type':'application/json'});res.end('{"code":"FIXTURE_NETWORK_FAILURE"}');return;}
  const headers=new Headers();for(const[k,v]of Object.entries(req.headers))if(v)headers.set(k,String(v));
  const response=await mf.dispatchFetch(url.href,{method:req.method,headers,body:data||undefined});
  const out=Object.fromEntries(response.headers);if(out['set-cookie'])out['set-cookie']=out['set-cookie'].replace(/; Secure/gi,'');
  res.writeHead(response.status,out);res.end(Buffer.from(await response.arrayBuffer()));return;
 }
 if(url.pathname==='/preview.js'||url.pathname==='/preview.css'){const file=ui.outputFiles.find(f=>f.path.endsWith(url.pathname.slice(1)));res.setHeader('Content-Type',url.pathname.endsWith('.js')?'text/javascript':'text/css');res.end(file?.contents);return;}
 if(url.pathname==='/login'){res.setHeader('Content-Type','text/html');res.end(`<!doctype html><html><body><h1>Phase 4 — fixture login / real auth route</h1><button onclick="fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'phase4@example.invalid',password:'Phase4-fixture-password'})}).then(async r=>{if(r.ok)location.href='/support';else document.querySelector('p').textContent=await r.text()})">Sign in fixture</button><p></p></body></html>`);return;}
 res.setHeader('Content-Type','text/html');res.end('<!doctype html><html lang="en" data-theme="light"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/preview.css"><style>body{margin:0;font-family:Arial;background:var(--nx-bg)}</style><div id="root"></div><script src="/preview.js"></script></html>');
 }catch(e){res.writeHead(500);res.end('Fixture error');console.error(e.name);}});
server.listen(6144,'127.0.0.1',()=>console.log('LOCAL ONLY http://127.0.0.1:6144/login; 112 fixture messages; real Worker/D1'));
async function stop(){server.close();await mf.dispose();await rm(dir,{recursive:true,force:true});process.exit(0);}process.on('SIGINT',stop);process.on('SIGTERM',stop);
