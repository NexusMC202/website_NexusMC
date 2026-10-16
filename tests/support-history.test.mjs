import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
// Extract the actual functions called by the page, without mounting React or networking.
const source=await readFile('app/support/page.tsx','utf8');
const tree=ts.createSourceFile('page.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const functions=tree.statements.filter(n=>ts.isFunctionDeclaration(n)&&['mergeHistory','syncSentHistory'].includes(n.name?.text));
assert.equal(functions.length,2);
const actual=functions.map(n=>'export '+n.getText(tree)).join('\n');
const js=ts.transpileModule(actual,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {mergeHistory,syncSentHistory}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));

test('post-send history preserves pages, publishes sent message immediately and survives concurrent newer history',async()=>{
 const message=n=>({id:String(n),sequence:n,body:'Message '+n,source:'launcher',delivery:'pending'});
 let history=Array.from({length:110},(_,i)=>message(i+1));
 const calls=[];let immediate=false;
 const sent=message(171);
 const cursor=await syncSentHistory(sent,110,async after=>{
  calls.push(after);
  if(calls.length===1){
   assert.ok(immediate);assert.ok(history.some(m=>m.id==='171'));
   // A concurrent poll arrives before the older response completes.
   history=mergeHistory(history,{messages:[message(172)],deliveries:[{id:'1',delivery:'delivered'}]});
  }
  const end=Math.min(after+50,171);
  return {ticket:{id:'ticket',version:1},messages:Array.from({length:end-after},(_,i)=>message(after+i+1)),deliveries:[],nextCursor:end,hasMore:end<171};
 },data=>{history=mergeHistory(history,data);immediate=true;});
 assert.deepEqual(calls,[110,160]);assert.equal(cursor,171);
 assert.equal(history.length,172);assert.equal(new Set(history.map(m=>m.id)).size,172);
 assert.deepEqual(history.map(m=>m.sequence),Array.from({length:172},(_,i)=>i+1));
 assert.equal(history[0].delivery,'delivered');
});
