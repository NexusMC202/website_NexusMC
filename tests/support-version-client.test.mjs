import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';

test('actual Website send captures server version and preserves intent on uncertain retry',async()=>{
 const source=await readFile('app/support/page.tsx','utf8');
 const tree=ts.createSourceFile('page.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 let send;
 const visit=n=>{if(ts.isFunctionDeclaration(n)&&n.name?.text==='send')send=n;ts.forEachChild(n,visit);};visit(tree);
 assert.ok(send);
 const js=ts.transpileModule(send.getText(tree),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 const calls=[],pending={current:null};let ticket={id:'fixture',version:7},draft='Hello',failures=0;
 const run=new Function('scope',`with(scope){return (${js.replace(/^async function send/,'async function')})(false);}`);
 const scope={busy:false,pending,crypto:globalThis.crypto,label:(a,b)=>b,setBusy(){},setError(){},setDraft(){},setNotice(){},
  get ticket(){return ticket;},get draft(){return draft;},request:async(path,body,key)=>{calls.push({path,body,key});throw Error('fixture timeout');},
  RequestError:class extends Error{},fail(){failures++;}};
 await run(scope);ticket={id:'fixture',version:9};await run(scope);
 assert.equal(calls.length,2);assert.deepEqual(calls[0],calls[1]);assert.equal(calls[0].body.version,7);
 draft='Changed';await run(scope);assert.equal(calls.length,2);assert.equal(failures,2);
});
