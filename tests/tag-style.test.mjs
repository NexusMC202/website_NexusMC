import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const source=await readFile('db/tagStyle.ts','utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {validateTagStyle,personalTag}=await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const valid={text:'Я тег!',mode:'GRADIENT',color:'#20d6ff',colors:['#ff0000','#0000ff'],direction:'RIGHT_TO_LEFT'};
test('personal tag supports Russian, punctuation and independent gradient',()=>{
 const style=validateTagStyle(valid);assert.ok(style);assert.equal(style.color,'#20D6FF');
 const tag=personalTag('owner',style);assert.equal(tag.id,'custom:owner');assert.equal(tag.prefix,'[');assert.equal(tag.suffix,']');assert.deepEqual(tag.gradient.stops.map(x=>x.position),[0,1]);
});
test('rejects formatting injection, controls, bidi and oversized text',()=>{
 for(const text of ['', 'x'.repeat(25),'§kspoof','&cadmin','<red>x','a\nb','a\u202Eb','[admin]'])assert.equal(validateTagStyle({...valid,text}),null,text);
});
test('rejects invalid palette and accepts two through five stops',()=>{
 for(const colors of [[],['#FFFFFF'],['invalid','#FFFFFF'],Array(6).fill('#FFFFFF'),[null,'#FFFFFF']])assert.equal(validateTagStyle({...valid,colors}),null);
 assert.ok(validateTagStyle({...valid,colors:Array(5).fill('#FFFFFF')}));
 assert.equal(validateTagStyle({...valid,mode:'RAINBOW'}),null);
});
test('personal-tag route uses authenticated identity and requires its entitlement',async()=>{
 const route=await readFile('app/api/profile/tag/route.ts','utf8');
 assert.match(route,/authenticatedUser\(request\)/);assert.match(route,/hasNameEntitlement\(user.id,'TAG_CUSTOM'\)/);assert.match(route,/personalTag\(user.id,style\)/);assert.match(route,/cosmeticReplay\(env.DB/); const replay=await readFile('db/cosmeticReplay.ts','utf8');assert.match(replay,/await db.batch/);assert.match(replay,/COSMETIC_NOT_OWNED/);
});
