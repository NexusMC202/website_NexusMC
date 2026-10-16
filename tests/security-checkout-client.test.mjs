import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import ts from 'typescript';
const source=ts.transpileModule(await readFile('app/checkout-operation.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;const {checkoutOperation}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
test('checkout client retains operation on loss/202, freezes actor and blocks corrupt storage',async()=>{
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};let accountId='a',mode='loss';const posts=[];
 const transport=async(path,o)=>{if(path.includes('?'))return new Response(null,{status:404});if(o?.method!=='POST')return Response.json({accountId});posts.push(o);if(mode==='loss')throw Error('fixture lost response');return Response.json({}, {status:202});};
 await assert.rejects(checkoutOperation({productId:'fixture'},transport,storage));mode='pending';assert.equal((await checkoutOperation({productId:'fixture'},transport,storage)).status,202);assert.equal(posts[0].headers['idempotency-key'],posts[1].headers['idempotency-key']);
 accountId='b';await checkoutOperation({productId:'fixture'},transport,storage);assert.notEqual(posts[2].headers['idempotency-key'],posts[1].headers['idempotency-key']);assert.equal(posts[2].headers['x-nexus-account-id'],'b');
 const slot=[...map.keys()].find(k=>k.includes('"b"'));map.set(slot,'invalid');const count=posts.length;await assert.rejects(checkoutOperation({productId:'fixture'},transport,storage));assert.equal(posts.length,count);
});
for(const body of ['lost','{"orderId":','{}','{"orderId":"order","checkoutUrl":"http://unsafe.invalid"}'])test('201 unusable body retains intent: '+body,async()=>{
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};let posts=0,statusReads=0,key;
 const transport=async(path,o)=>{
  if(path.includes('?')){statusReads++;assert.equal(new URL(path,'https://fixture.invalid').searchParams.get('key'),key);return Response.json({orderId:'order',checkoutUrl:'https://fixture.invalid/pay'},{status:201});}
  if(o?.method!=='POST')return Response.json({accountId:'a'});
  posts++;key=o.headers['idempotency-key'];return new Response(body==='lost'?new ReadableStream({start(c){c.error(Error('fixture body lost'));}}):body,{status:201});
 };
 await assert.rejects(checkoutOperation({productId:'fixture'},transport,storage));assert.equal(map.size,1);assert.equal(JSON.parse([...map.values()][0]).state,'UNCERTAIN');
 assert.equal((await (await checkoutOperation({productId:'fixture'},transport,storage)).json()).orderId,'order');assert.equal(posts,1);assert.equal(statusReads,1);assert.equal(map.size,0);
});
test('unavailable storage blocks dispatch; a fresh client module recovers the same journal',async()=>{
 let posts=0;const identity=async()=>Response.json({accountId:'a'});
 for(const storage of [{getItem(){throw Error('unavailable');}},{getItem(){return null;},setItem(){throw Error('unavailable');}}])await assert.rejects(checkoutOperation({},async(p,o)=>{if(o?.method==='POST')posts++;return identity();},storage));assert.equal(posts,0);
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};let key;
 await assert.rejects(checkoutOperation({},async(p,o)=>{if(o?.method!=='POST')return identity();key=o.headers['idempotency-key'];throw Error('lost');},storage));
 const fresh=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64')+'#recovery');
 await fresh.checkoutOperation({},async(p,o)=>{assert.notEqual(o?.method,'POST');if(p.includes('?')){assert.equal(new URL(p,'https://fixture.invalid').searchParams.get('key'),key);return Response.json({error:'PENDING'},{status:202});}return identity();},storage);assert.equal(map.size,1);
});
test('pending status never redispatches; confirmed receipt permits a new deliberate intent',async()=>{
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};const keys=[];let state=202;
 const transport=async(path,o)=>{if(path.includes('?'))return state===202?Response.json({error:'PENDING'},{status:202}):Response.json({orderId:'order',mode:'DEV',message:'Local only'},{status:201});if(o?.method!=='POST')return Response.json({accountId:'a'});keys.push(o.headers['idempotency-key']);return Response.json({error:'PENDING'},{status:202});};
 await checkoutOperation({},transport,storage);await checkoutOperation({},transport,storage);assert.equal(keys.length,1);state=201;await checkoutOperation({},transport,storage);await checkoutOperation({},transport,storage);assert.equal(keys.length,2);assert.notEqual(keys[0],keys[1]);
});
