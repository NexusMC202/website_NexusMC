import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import ts from 'typescript';

const load = text => import('data:text/javascript;base64,' + Buffer.from(text).toString('base64'));
const source = await readFile('db/accountPolicy.ts', 'utf8');
const policy = await load(ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);

test('registration payload rejects non-string credentials, files and duplicate form fields', () => {
 for (const input of [null, undefined, [], 0, 'text', {email:{}}, {password:42}, {password:'x'.repeat(1025)}]) assert.throws(() => policy.registrationPayload(input));
 const duplicate = new FormData(); duplicate.append('email','a@example.invalid'); duplicate.append('email','b@example.invalid');
 assert.throws(() => policy.registrationPayload(duplicate));
 const file = new FormData(); file.append('password', new Blob(['synthetic']), 'fixture.txt');
 assert.throws(() => policy.registrationPayload(file));
 assert.deepEqual(policy.registrationPayload({email:'fixture@example.invalid',password:'synthetic-password'}),{email:'fixture@example.invalid',password:'synthetic-password'});
});

test('actual registration routes return private 400 responses without account or mail effects for malformed bodies', async () => {
 let effects = 0;
 const originalFetch = globalThis.fetch;
 globalThis.fetch = async () => {effects++; throw Error('OUTBOUND_FORBIDDEN');};
 globalThis.registrationEffects = () => {effects++; throw Error('ACCOUNT_EFFECT_FORBIDDEN');};
 try {
  for (const path of ['app/api/auth/register/route.ts','app/api/auth/email/request-code/route.ts']) {
   const bundled = await build({entryPoints:[path],write:false,bundle:true,platform:'node',format:'esm',plugins:[{name:'isolated-registration',setup(b){
    b.onResolve({filter:/^cloudflare:workers$|\/db\/(auth|authRateLimit|verificationMailer)$/},a=>({path:a.path,namespace:'fixture'}));
    b.onLoad({filter:/.*/,namespace:'fixture'},a=>({loader:'ts',contents:a.path==='cloudflare:workers'?'export const env={};':a.path.endsWith('/authRateLimit')?'export const guardAuthRequest=async r=>r;':a.path.endsWith('/verificationMailer')?'export const localeFromCookie=()=>"ru"; export const resolveMailConfiguration=()=>({}); export const verificationMailer=globalThis.registrationEffects;':`
      export const accountResponse=(b,o={})=>Response.json(b,{...o,headers:{'Cache-Control':'no-store'}});
      export const ensureAuthTables=globalThis.registrationEffects;
      export const accountSecuritySignals=globalThis.registrationEffects;
      export const checkRegistrationProtection=globalThis.registrationEffects;
      export const hashPassword=globalThis.registrationEffects;
      export const hashVerificationCode=globalThis.registrationEffects;
      export const recordAccountSecurityEvent=globalThis.registrationEffects;
      export const recordUserActivity=globalThis.registrationEffects;
      export const sessionCookie=globalThis.registrationEffects;
    `}));
   }}]});
   const api = await load(bundled.outputFiles[0].text);
   for (const body of ['', '{', 'null', '[]', '42', JSON.stringify({email:'fixture@example.invalid',password:{secret:'synthetic'}})]) {
    const response = await api.POST(new Request('https://fixture.invalid/register',{method:'POST',headers:{'content-type':'application/json'},body}));
    assert.equal(response.status,400,path+' '+body);
    assert.equal(response.headers.get('cache-control'),'no-store');
    assert.ok(!(await response.text()).includes('synthetic'));
   }
  }
  assert.equal(effects,0);
 } finally {globalThis.fetch=originalFetch; delete globalThis.registrationEffects;}
});
