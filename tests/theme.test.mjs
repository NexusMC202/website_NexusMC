import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
// ThemeToggle now consumes the shared locale hook. Pure theme persistence tests
// stub that UI dependency; the real locale/provider has its own runtime tests.
const themeRequire=id=>id==='../i18n/provider'?{useI18n:()=>({t:value=>value})}:require(id);
const init=fs.readFileSync(new URL('../public/theme-init.js',import.meta.url),'utf8');
function boot(saved,blocked=false){const html={dataset:{},classList:{add(){}}};const storage={getItem(){if(blocked)throw Error('denied');return saved},setItem(k,v){if(blocked)throw Error('denied');saved=v}};const window={dispatchEvent(){}};return {html,storage,window,saved:()=>saved}}
test('early theme selection defaults to Light and safely validates persistent preference',()=>{for(const [saved,expected,blocked] of [[null,'light',false],['obsidian','obsidian',false],['invalid','light',false],['obsidian','light',true]]){const env=boot(saved,blocked);vm.runInNewContext(init,{localStorage:env.storage,document:{documentElement:env.html}});assert.equal(env.html.dataset.theme,expected)}});
test('theme choice survives reload, rapid changes and denied storage',()=>{const source=fs.readFileSync(new URL('../app/platform/theme.tsx',import.meta.url),'utf8');const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;for(const blocked of [false,true]){const env=boot(null,blocked),exports={};let events=0;env.window.dispatchEvent=()=>events++;vm.runInNewContext(compiled,{exports,require:themeRequire,localStorage:env.storage,document:{documentElement:env.html},window:env.window,Event:class{}});for(let i=0;i<101;i++)exports.applyTheme(i%2?'light':'obsidian');assert.equal(env.html.dataset.theme,'obsidian');assert.equal(events,101);if(!blocked){const reload=boot(env.saved());vm.runInNewContext(init,{localStorage:reload.storage,document:{documentElement:reload.html}});assert.equal(reload.html.dataset.theme,'obsidian')}}});
