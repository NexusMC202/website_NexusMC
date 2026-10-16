import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const b=await build({entryPoints:['app/profile/cosmetic-journal.ts'],bundle:true,write:false,format:'esm',platform:'node'});
const {CosmeticJournal,canonicalCosmetic,cosmeticHash}=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
const a={accountId:'alice',sessionBinding:'a'.repeat(64),resource:'main:user:alice'};
function fixture(){
 let raw=null,current={...a},posts=0,lookups=0,committed=null,mode=200;
 const storage={getItem:()=>raw,setItem:(_,value)=>{raw=value;}};
 const transport=async(url,init)=>{
  assert.equal(init.redirect,'error');assert.equal(init.credentials,'same-origin');assert.equal(init.headers?.Authorization,undefined);
  if(url==='/api/profile/operations')return current?Response.json(current):Response.json({}, {status:401});
  if(init.method==='PATCH'){
   posts++;const e=JSON.parse(raw).entries[0];assert.equal(e.state,'SENDING');assert.equal(e.payload,init.body);assert.equal(e.key,init.headers['Idempotency-Key']);assert.equal(e.payloadHash,await cosmeticHash(init.body));
   committed=e;
   if(mode==='timeout')throw Error('private transport message');
   return Response.json({}, {status:mode});
  }
  lookups++;const q=new URL(url,'https://fixture.invalid').searchParams;
  return Response.json(committed?{state:'CONFIRMED',operation:q.get('operation'),resource:q.get('resource'),key:q.get('key'),payloadHash:q.get('payloadHash'),result:{ok:true,activeFrame:'frame'}}:{state:'UNKNOWN'});
 };
 const create=()=>new CosmeticJournal(storage,transport,async(_,work)=>work());
 return {create,storage,transport,get raw(){return raw;},set raw(v){raw=v;},get posts(){return posts;},get lookups(){return lookups;},set current(v){current=v;},set mode(v){mode=v;},set committed(v){committed=v;}};
}
test('real journal persists before dispatch; reload and repeat query exact committed receipt without new PATCH',async()=>{
 const f=fixture(),j=f.create();const result=await j.submit(a,'frame',{productId:'frame'});assert.equal(result.ok,true);assert.equal(f.posts,1);
 const old=JSON.parse(f.raw).entries[0];assert.equal(old.state,'CONFIRMED');assert.equal(old.version,null);assert.deepEqual(Object.keys(old).sort(),['accountId','key','operation','payload','payloadHash','resource','sessionBinding','state','version']);
 await f.create().submit(a,'frame',{productId:'frame'});assert.equal(f.posts,1);assert.equal(JSON.parse(f.raw).entries[0].key,old.key);
 assert.equal(canonicalCosmetic({b:1,a:2}),'{"a":2,"b":1}');
});
test('possible commit timeout is UNKNOWN unless read-only receipt confirms; absent receipt never resends',async()=>{
 const f=fixture();f.mode='timeout';assert.equal((await f.create().submit(a,'frame',{productId:'frame'})).ok,true);assert.equal(f.posts,1);
 const g=fixture();g.mode='timeout';const t=g.transport;const j=new CosmeticJournal(g.storage,async(url,init)=>{const r=await t(url,init);if(url.includes('?'))return Response.json({state:'UNKNOWN'});return r;},async(_,work)=>work());
 await assert.rejects(j.submit(a,'frame',{productId:'frame'}),{code:'UNKNOWN'});const key=JSON.parse(g.raw).entries[0].key;
 await assert.rejects(j.submit(a,'frame',{productId:'frame'}),{code:'UNKNOWN'});assert.equal(g.posts,1);assert.equal(JSON.parse(g.raw).entries[0].key,key);
 await assert.rejects(j.submit(a,'frame',{productId:'changed'}),{code:'PENDING_PAYLOAD_CONFLICT'});assert.equal(g.posts,1);
});
test('account/session switch and logout block old intent before mutation or status transport',async()=>{
 for(const current of [null,{...a,accountId:'bob',resource:'main:user:bob'},{...a,sessionBinding:'b'.repeat(64)}]){
  const f=fixture();f.current=current;await assert.rejects(f.create().submit(a,'frame',{productId:'frame'}));assert.equal(f.posts,0);assert.equal(f.lookups,0);
 }
 const f=fixture();await f.create().submit(a,'frame',{productId:'frame'});f.current={...a,sessionBinding:'b'.repeat(64)};
 await assert.rejects(f.create().submit({...a,sessionBinding:'b'.repeat(64)},'frame',{productId:'frame'}),{code:'ACCOUNT_CHANGED'});assert.equal(f.posts,1);
 // Switch between persistence and dispatch; the immediate revalidation blocks transport.
 const g=fixture();let contexts=0;const t=g.transport;
 const j=new CosmeticJournal(g.storage,async(url,init)=>{if(url==='/api/profile/operations'&&++contexts===2)g.current={...a,sessionBinding:'b'.repeat(64)};return t(url,init);},async(_,work)=>work());
 await assert.rejects(j.submit(a,'frame',{productId:'frame'}),{code:'ACCOUNT_CHANGED'});assert.equal(g.posts,0);assert.ok(g.raw);
});
test('corrupt, incompatible, altered hash, secret fields and failed storage never dispatch',async()=>{
 for(const raw of ['{','{"schema":0,"entries":[]}','{"schema":1,"entries":[],"token":"private"}']){const f=fixture();f.raw=raw;await assert.rejects(f.create().submit(a,'frame',{productId:null}),{code:'JOURNAL_BLOCKED'});assert.equal(f.posts,0);}
 const f=fixture();await f.create().submit(a,'frame',{productId:'frame'});const data=JSON.parse(f.raw);data.entries[0].payload='{"productId":"changed"}';f.raw=JSON.stringify(data);
 await assert.rejects(f.create().submit(a,'frame',{productId:'changed'}),{code:'JOURNAL_BLOCKED'});assert.equal(f.posts,1);
 const g=fixture();await assert.rejects(g.create().submit(a,'frame',{token:'never store'}),{code:'INVALID_PAYLOAD'});assert.equal(g.raw,null);
 const j=new CosmeticJournal({getItem:()=>null,setItem:()=>{throw Error('quota');}},g.transport,async(_,work)=>work());await assert.rejects(j.submit(a,'frame',{productId:null}),{code:'JOURNAL_BLOCKED'});assert.equal(g.posts,0);
});
test('409, 428 and 410 persist distinct states and preserve operation key/version',async()=>{
 for(const [status,state] of [[409,'CONFLICT'],[428,'PRECONDITION'],[410,'EXPIRED']]){
  const f=fixture();f.mode=status;await assert.rejects(f.create().submit(a,'frame',{productId:'frame'}),{code:state});const old=JSON.parse(f.raw).entries[0];assert.equal(old.state,state);
  f.committed=null;await assert.rejects(f.create().submit(a,'frame',{productId:'frame'}),{code:'UNKNOWN'});assert.equal(f.posts,1);assert.equal(JSON.parse(f.raw).entries[0].key,old.key);assert.equal(old.version,null);
 }
});
