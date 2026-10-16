import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const source=(await readFile('db/nicknameAccess.ts','utf8')).replace("import { hasNameEntitlement } from './nameStyles';", "const hasNameEntitlement=async(id,key)=>id==='granted-account'&&key==='NICKNAME_CHANGE';");
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {canChangeNickname}=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
test('explicit permission enables own rename without administrator role',async()=>{assert.equal(await canChangeNickname('granted-account',0),true)});
test('ordinary account remains denied',async()=>{assert.equal(await canChangeNickname('other-account',0),false)});
test('legacy admin flag cannot replace a user entitlement',async()=>{assert.equal(await canChangeNickname('owner',1),false)});
test('UI and mutation use the same scoped permission, with UUID warning',async()=>{
 const api=await readFile('app/api/profile/nickname/route.ts','utf8');
 const page=await readFile('app/profile/page.tsx','utf8');
 assert.match(api,/canChangeNickname\(user.id, user.is_admin\)/);
 assert.match(page,/profile.canChangeNickname &&/);
 assert.match(page,/window.confirm/);
 assert.match(page,/Инвентарь и прогресс автоматически НЕ переносятся/);
});
