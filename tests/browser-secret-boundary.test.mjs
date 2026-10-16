import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import ts from 'typescript';

const source=await readFile('db/auth.ts','utf8');
const ast=ts.createSourceFile('auth.ts',source,ts.ScriptTarget.Latest,true);
const node=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='accountResponse');
const helper=ts.transpileModule(node.getText(ast),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
let moduleSequence=0;
const load=text=>import('data:text/javascript;base64,'+Buffer.from(text).toString('base64')+'#'+moduleSequence++);
const sentinel='SYNTHETIC_SERVER_SECRET_NEVER_SERIALIZE';

async function route(path){
 const built=await build({entryPoints:[path],write:false,bundle:true,platform:'node',format:'esm',define:{'process.env':'globalThis.secretFixtureProcess'},plugins:[{name:'isolated-secret-boundary',setup(b){
  b.onResolve({filter:/^cloudflare:workers$|\/db\/(auth|authRateLimit|nicknameAccess|verificationMailer)$/},a=>({path:a.path,namespace:'fixture'}));
  b.onLoad({filter:/.*/,namespace:'fixture'},a=>({loader:'ts',contents:a.path==='cloudflare:workers'?'export const env=globalThis.secretFixtureEnv;':a.path.endsWith('/authRateLimit')?'export const guardAuthRequest=async r=>r;':a.path.endsWith('/nicknameAccess')?'export const canChangeNickname=async()=>false;':a.path.endsWith('/verificationMailer')?'export const localeFromCookie=()=>"ru";export const resolveMailConfiguration=c=>c;export const verificationMailer=()=>async()=>{};':helper+`
export const ensureAuthTables=async()=>{};
export const verifyAndUpgradePassword=async()=>true;
export const recordUserActivity=async()=>{};
export const recordAccountSecurityEvent=async()=>{};
export const sessionCookie=id=>'nexus_session='+id+'; HttpOnly; Secure; SameSite=Lax';
export const readSessionId=r=>r.headers.get("cookie")?.includes("nexus_session=")?"fixture-session":null;
export const authenticatedUser=async()=>({id:'fixture-user',password_hash:'${sentinel}',token_hash:'${sentinel}'});
export const hashPassword=async()=>({hash:'fixture',salt:'fixture'});
export const hashVerificationCode=async()=> 'fixture-hash';
export const accountSecuritySignals=async()=>({deviceHash:'fixture-device',ipHash:'fixture-ip'});
export const checkRegistrationProtection=async()=>null;
` }));
 }}]});return load(built.outputFiles[0].text);
}

test('actual accountResponse protects private JSON without dropping cookie/status',async()=>{
 const {accountResponse}=await load(helper);
 const r=accountResponse({ok:true},{status:201,headers:{'Set-Cookie':'fixture-cookie','Cache-Control':'public,max-age=86400'}});
 assert.equal(r.status,201);assert.equal(r.headers.get('cache-control'),'no-store');assert.equal(r.headers.get('set-cookie'),'fixture-cookie');
});

test('actual auth/profile routes do not cache private JSON or expose server fields',async()=>{
 const oldFetch=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;throw Error('OUTBOUND_FORBIDDEN')};
 globalThis.secretFixtureProcess={};
 globalThis.secretFixtureEnv={PASSWORD_PEPPER:sentinel,RESEND_API_KEY:sentinel,DB:{prepare(){return {bind(){return this},async first(){return null},async run(){return {}},async all(){return {results:[]}},async batch(){return []}}}}};
 try{
  for(const [path,method,body] of [
   ['app/api/auth/login/route.ts','POST',{}],
   ['app/api/auth/session/route.ts','GET',undefined],
   ['app/api/auth/session/route.ts','POST',{}],
   ['app/api/auth/logout/route.ts','POST',{}],
   ['app/api/auth/password-reset/confirm/route.ts','POST',{}],
   ['app/api/profile/overview/route.ts','GET',undefined],
   ['app/api/auth/register/route.ts','POST',{email:'bad',password:sentinel}],
   ['app/api/auth/email/request-code/route.ts','POST',{email:'bad',password:sentinel}],
  ]){
   const api=await route(path);const req=new Request('https://fixture.invalid/test',{method,headers:{'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
   const response=await api[method](req);assert.equal(response.headers.get('cache-control'),'no-store',path);
   const text=await response.text();assert.ok(!text.includes(sentinel),path);assert.ok(!text.includes('password_hash'),path);assert.ok(!text.includes('token_hash'),path);
  }
  assert.equal(calls,0);
 }finally{globalThis.fetch=oldFetch;delete globalThis.secretFixtureEnv;delete globalThis.secretFixtureProcess;}
});


test('successful login/session replies allowlist user fields and never return hashes or server credentials',async()=>{
 const row={id:'fixture-user',user_id:'fixture-user',email:'fixture@example.invalid',minecraft_nick:'Fixture',status:'active',remaining_entries:2,expires_at:Date.now()+60000,password_hash:sentinel,password_salt:sentinel,token_hash:sentinel,is_admin:0};
 globalThis.secretFixtureProcess={};globalThis.secretFixtureEnv={PASSWORD_PEPPER:sentinel,RESEND_API_KEY:sentinel,DB:{prepare(sql){return {bind(){return this},async first(){return sql.startsWith('UPDATE sessions')?{remaining_entries:1}:row},async run(){return {}}}}}};
 const oldFetch=globalThis.fetch;globalThis.fetch=async()=>{throw Error('OUTBOUND_FORBIDDEN')};
 try{
  for(const [path,method]of [['app/api/auth/login/route.ts','POST'],['app/api/auth/session/route.ts','GET'],['app/api/auth/session/route.ts','POST']]){
   const api=await route(path);const req=new Request('https://fixture.invalid/auth',{method,headers:{cookie:'nexus_session=fixture-session','content-type':'application/json'},...(method==='POST'?{body:JSON.stringify({email:row.email,password:'synthetic-password'})}:{})});
   const response=await api[method](req);assert.equal(response.status,200,path);assert.equal(response.headers.get('cache-control'),'no-store');
   const body=await response.json();assert.ok(body.user);const text=JSON.stringify(body);assert.ok(!text.includes(sentinel));
   for(const key of ['password_hash','password_salt','token_hash','PASSWORD_PEPPER','RESEND_API_KEY'])assert.ok(!text.includes(key));
   if(path.includes('/login/')){const cookie=response.headers.get('set-cookie');assert.ok(cookie.includes('HttpOnly')&&cookie.includes('Secure'));}
  }
 }finally{globalThis.fetch=oldFetch;delete globalThis.secretFixtureEnv;delete globalThis.secretFixtureProcess;}
});

