import {localizedSource} from './helpers/localized-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const source=localizedSource(await readFile('db/verificationMailer.ts','utf8'));
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {verificationMailer,MailDeliveryError}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));

for(const scenario of ['accepted','rejected','transport','preparation'])test('sanitized delivery diagnostics: '+scenario,async()=>{
 const oldFetch=globalThis.fetch,oldInfo=console.info,oldError=console.error;
 const logs=[];let calls=0;
 try{
  console.info=console.error=line=>logs.push(JSON.parse(line));
  globalThis.fetch=async()=>{calls++;if(scenario==='transport')throw Error('sensitive-token-recipient-code');return new Response('{}',{status:scenario==='rejected'?422:200});};
  const send=verificationMailer({EMAIL_DELIVERY:'resend',EMAIL_FROM:'private-sender@example.invalid',RESEND_API_KEY:'sensitive-key'});
  const run=()=>send({email:'private-recipient@example.invalid',code:scenario==='preparation'?'bad-secret':'123456'});
  if(scenario==='accepted')await run();
  else await assert.rejects(run(),e=>e instanceof MailDeliveryError&&e.message==='EMAIL_DELIVERY_FAILED');
  assert.equal(calls,scenario==='preparation'?0:1);
  assert.equal(logs.length,1);
  const row=logs[0];assert.deepEqual(Object.keys(row).sort(),scenario==='accepted'?['duration_ms','event','http_status','outcome']:['duration_ms','event','http_status','outcome','transport_kind','transport_stage']);
  assert.equal(row.outcome,{accepted:'provider_accepted',rejected:'provider_http',transport:'transport_unknown',preparation:'preparation_failed'}[scenario]);
  assert.equal(row.http_status,scenario==='accepted'?200:scenario==='rejected'?422:null);
  assert.ok(Number.isFinite(row.duration_ms)&&row.duration_ms>=0);
  assert.doesNotMatch(JSON.stringify(logs),/sensitive|private|123456|bad-secret|@/);
 }finally{globalThis.fetch=oldFetch;console.info=oldInfo;console.error=oldError;}
});
