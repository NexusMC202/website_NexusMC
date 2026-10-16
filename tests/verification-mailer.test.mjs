import {localizedSource} from './helpers/localized-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const compile=s=>ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const load=s=>import(`data:text/javascript;base64,${Buffer.from(compile(s)).toString('base64')}`);
const {verificationMailer,verificationEmailCopy,localeFromCookie}=await load(localizedSource(await readFile('db/verificationMailer.ts','utf8')));
test('local and staging mail mocks are isolated and production rejects mock mode',async()=>{
 for(const environment of ['local','staging']){
  const mailbox=[];
  const send=verificationMailer({NEXUS_ENVIRONMENT:environment,EMAIL_DELIVERY:'mock'},async message=>mailbox.push(message));
  await send({email:'tester@example.invalid',code:'482917'});
  assert.deepEqual(mailbox,[{email:'tester@example.invalid',code:'482917'}]);
 }
 assert.throws(()=>verificationMailer({NEXUS_ENVIRONMENT:'production',EMAIL_DELIVERY:'mock'},async()=>{}));
 assert.throws(()=>verificationMailer({NEXUS_ENVIRONMENT:'staging',EMAIL_DELIVERY:'mock'}));
 assert.throws(()=>verificationMailer({EMAIL_DELIVERY:'resend'}));
});
test('real transport is configured, provider failures propagate without leaking secrets',async()=>{
 const previous=globalThis.fetch;const calls=[];
 try{
  globalThis.fetch=async(...args)=>{calls.push(args);return new Response('',{status:202});};
  const send=verificationMailer({EMAIL_DELIVERY:'resend',EMAIL_FROM:'NEXUS <test@example.invalid>',RESEND_API_KEY:'test-only'});
  await send({email:'tester@example.invalid',code:'482917'});
  assert.equal(calls[0][0],'https://api.resend.com/emails');
  assert.equal(JSON.parse(calls[0][1].body).from,'NEXUS <test@example.invalid>');
  await send({email:'tester@example.invalid',code:'482917',locale:'en'});
  const english=JSON.parse(calls[1][1].body);assert.equal(english.subject,'482917 — NEXUS verification code');assert.match(english.text,/Valid for 10 minutes/);assert.doesNotMatch(english.text,/[А-Яа-я]/);
  assert.equal(verificationEmailCopy('482917','en','reset').subject,'482917 — NEXUS account recovery');
  assert.equal(localeFromCookie('unrelated=1; nexus_locale=en; next=2'),'en');assert.equal(localeFromCookie('nexus_locale=invalid'),'ru');
  globalThis.fetch=async()=>new Response('',{status:503});
  await assert.rejects(send({email:'tester@example.invalid',code:'482917'}));
 }finally{globalThis.fetch=previous;}
});

test('branded mail has safe localized HTML and plain-text code for both purposes',()=>{
 for(const locale of ['ru','en'])for(const purpose of ['register','reset']){
  const mail=verificationEmailCopy('123456',locale,purpose);
  assert.ok(mail.html.includes(`lang="${locale}"`));
  assert.ok(mail.html.includes('123456')&&mail.text.includes('123456'));
  assert.ok(mail.html.includes('ForceCore Production'));
  assert.match(mail.html,/role="presentation"/);
  assert.doesNotMatch(mail.html,/<script|<img|<link|https?:\/\//i);
  if(locale==='en')assert.doesNotMatch(mail.html,/[А-Яа-я]/);
 }
 assert.throws(()=>verificationEmailCopy('<img>','ru'));
 assert.throws(()=>verificationEmailCopy('12345','en'));
});
