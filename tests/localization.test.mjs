import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const ru=JSON.parse(fs.readFileSync('app/i18n/ru.json','utf8')),en=JSON.parse(fs.readFileSync('app/i18n/en.json','utf8'));
const dictionary={};for(const namespace of Object.keys(ru))for(const key of Object.keys(ru[namespace]))dictionary[key]={ru:ru[namespace][key],en:en[namespace][key]};
const coreCode=ts.transpileModule(fs.readFileSync('app/i18n/core.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const coreURL='data:text/javascript;base64,'+Buffer.from(coreCode).toString('base64');const core=await import(coreURL);
const tRU=core.makeTranslator(dictionary,'ru'),tEN=core.makeTranslator(dictionary,'en');
test('central dictionaries have namespace/key and placeholder parity, with natural navigation and error codes',()=>{
 assert.deepEqual(Object.keys(ru),Object.keys(en));let count=0;
 for(const namespace of Object.keys(ru)){assert.deepEqual(Object.keys(ru[namespace]),Object.keys(en[namespace]));for(const key of Object.keys(ru[namespace])){count++;assert.ok(ru[namespace][key].trim());assert.ok(en[namespace][key].trim());assert.deepEqual((ru[namespace][key].match(/\{\w+\}/g)??[]).sort(),(en[namespace][key].match(/\{\w+\}/g)??[]).sort(),key)}}assert.ok(count>700);
 assert.equal(tRU('Discover'),'Обзор');assert.equal(tEN('Авторы'),'Creators');assert.equal(tRU('AUTH_REQUIRED'),'Войдите в аккаунт.');assert.equal(tEN('Неверный код подтверждения.'),'Incorrect verification code.');
 assert.equal(tEN('Повторная отправка через {seconds} с',{seconds:42}),'Resend in 42s');assert.equal(tEN('Выбран тег custom_nick'),'Tag selected: custom_nick');
 for(const value of ['GEARMORPH','AURION','ForceCore Production','Икрам_123','https://example.invalid/a','NexusSetup-0.9.24.exe'])assert.equal(tEN(value),value);
 assert.equal(core.validLocale('de'),'ru');assert.equal(core.validLocale('<script>'),'ru');
});
async function provider(id){const source=fs.readFileSync('app/i18n/provider.tsx','utf8').replace("import {dictionary} from './dictionary';",'const dictionary=globalThis.nexusTestDictionary;').replace("import {useRouter} from 'next/navigation';",'const useRouter=()=>({refresh(){}});').replace("from './core'",`from '${coreURL}'`);let js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;js=js.replaceAll("from 'react'",`from '${pathToFileURL(require.resolve('react')).href}'`).replaceAll('from "react/jsx-runtime"',`from '${pathToFileURL(require.resolve('react/jsx-runtime')).href}'`);return import('data:text/javascript;base64,'+Buffer.from(js+'\n// '+id).toString('base64'))}
test('SSR locale survives multiple client boundary module IDs without global request-language leakage',async()=>{
 globalThis.nexusTestDictionary=dictionary;try{const a=await provider('a'),b=await provider('b');function Copy(){const {t}=b.useI18n();return React.createElement('p',null,t('Что будем искать сегодня?'))}const render=locale=>renderToStaticMarkup(React.createElement(a.LocaleProvider,{locale},React.createElement(Copy)));
 assert.equal(render('en'),'<p>What shall we find today?</p>');assert.equal(render('ru'),'<p>Что будем искать сегодня?</p>');assert.equal(render('en'),'<p>What shall we find today?</p>');
 }finally{delete globalThis.nexusTestDictionary}
});
test('language persistence changes only its cookie/storage and keeps the active theme, route and failed-storage interaction',async()=>{
 globalThis.nexusTestDictionary=dictionary;const saved={};const events=[];
 globalThis.document={documentElement:{lang:'ru',dataset:{theme:'obsidian'}},cookie:''};globalThis.location={protocol:'https:',pathname:'/login'};globalThis.localStorage={setItem:(k,v)=>saved[k]=v};globalThis.window={dispatchEvent:e=>events.push(e.type)};
 try{const p=await provider('persist');for(const theme of ['light','obsidian'])for(const locale of ['ru','en']){document.documentElement.dataset.theme=theme;p.applyLanguage(locale);assert.equal(document.documentElement.lang,locale);assert.equal(document.documentElement.dataset.theme,theme);assert.equal(location.pathname,'/login');assert.match(document.cookie,new RegExp('nexus_locale='+locale));assert.equal(saved['nexus-language'],locale)}localStorage.setItem=()=>{throw Error('denied')};p.applyLanguage('en');assert.equal(document.documentElement.lang,'en');assert.ok(events.includes('nexus:locale'))}finally{for(const key of ['nexusTestDictionary','document','location','localStorage','window'])delete globalThis[key]}
});
test('legacy preference migration runs before body, reloads only once and tolerates unavailable storage',()=>{
 const source=fs.readFileSync('public/locale-init.js','utf8');let reloads=0;const doc={cookie:''};const context={document:doc,location:{protocol:'http:',reload:()=>reloads++},localStorage:{getItem:()=> 'en'}};vm.runInNewContext(source,context);assert.equal(reloads,1);vm.runInNewContext(source,context);assert.equal(reloads,1);context.localStorage.getItem=()=>{throw Error('denied')};doc.cookie='';assert.doesNotThrow(()=>vm.runInNewContext(source,context));
});
test('localized SSR routes, metadata and language persist on repeated requests without cross-request contamination',{skip:!process.env.NEXUS_WEB_TEST_URL},async()=>{
 const base=process.env.NEXUS_WEB_TEST_URL;
 const routes=['/','/discover','/community','/creator','/projects','/download','/login','/profile/setup','/profile','/profile/customize','/profile/purchases','/world','/nations','/chronicle','/creators','/stories/apply','/stories/youtube','/stories/videos','/stories/twitch','/donate'];
 const names=['Северный Доминион','Лунная гавань','Дождевой переулок','Красные крыши','Лесной рубеж','Осенний совет','СИЯ'];
 for(const path of routes){for(const locale of ['en','ru','en']){const response=await fetch(base+path,{headers:{cookie:'nexus_locale='+locale}});assert.equal(response.status,200,path);const html=await response.text();assert.match(html,new RegExp('<html[^>]*lang="'+locale+'"'));const body=html.replace(/<script\b[\s\S]*?<\/script>/gi,'').replace(/<style\b[\s\S]*?<\/style>/gi,'');if(locale==='en'){const visible=body.replace(/<[^>]+>/g,' ').replaceAll('Русский','');const withoutNames=names.reduce((text,name)=>text.replaceAll(name,''),visible);assert.doesNotMatch(withoutNames,/[А-Яа-яЁё]/,path)}assert.match(html,/ForceCore Production/);assert.match(html,/theme-init\.js/);assert.match(html,/locale-init\.js/)}}
});

test('language transition holds its snapshot, ignores repeated clicks and releases on bounded refresh timeout',async()=>{
 globalThis.nexusTestDictionary=dictionary;let finishRefresh,finishAnimation,starts=0;
 const originals={setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout};
 globalThis.setTimeout=fn=>{finishRefresh=fn;return 1};globalThis.clearTimeout=()=>{};
 globalThis.matchMedia=()=>({matches:false});globalThis.document={documentElement:{lang:'ru',dataset:{theme:'obsidian'}},cookie:'',startViewTransition:update=>{starts++;void update();return {finished:new Promise(resolve=>finishAnimation=resolve)}}};
 globalThis.location={protocol:'https:',pathname:'/login'};globalThis.localStorage={setItem(){}};globalThis.window={dispatchEvent(){}};
 try{const p=await provider('transition');const first=p.transitionLanguage('en');assert.equal(p.transitionLanguage('ru'),first);assert.equal(starts,1);assert.equal(document.documentElement.lang,'en');assert.equal(document.documentElement.dataset.localeTransition,'active');finishRefresh();await Promise.resolve();assert.equal(document.documentElement.dataset.localeTransition,'active');finishAnimation();await first;assert.equal(document.documentElement.dataset.localeTransition,undefined);assert.equal(document.documentElement.dataset.theme,'obsidian');
 matchMedia=()=>({matches:true});const reduced=p.transitionLanguage('ru');assert.equal(starts,1);finishRefresh();await reduced;assert.equal(document.documentElement.lang,'ru');assert.equal(document.documentElement.dataset.localeTransition,undefined);
 }finally{Object.assign(globalThis,originals);for(const key of ['nexusTestDictionary','document','location','localStorage','window','matchMedia'])delete globalThis[key]}
});
