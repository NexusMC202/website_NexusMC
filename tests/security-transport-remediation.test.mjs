import test from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';
test('service transport: exact HTTPS origins, no redirects, finite timeout, sanitized unknown mutation',async()=>{
 const b=await build({entryPoints:['db/serviceTransport.ts'],bundle:true,write:false,platform:'node',format:'esm'});const {serviceFetch,approvedServiceURL}=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));const origins=['https://api.resend.com'];
 for(const value of ['http://api.resend.com/','https://user:password@api.resend.com/','https://api.resend.com:444/','https://api.resend.com.evil.invalid/','https://alias.invalid/','https://api.resend.com/#x','https://api.resend.com/\n'])assert.throws(()=>approvedServiceURL(value,origins));
 const old=globalThis.fetch;let calls=0;try{globalThis.fetch=async(url,o)=>{calls++;assert.equal(o.redirect,'manual');assert.ok(o.signal instanceof AbortSignal);return new Response('',{status:302,headers:{location:'https://evil.invalid/'}});};await assert.rejects(serviceFetch('https://api.resend.com/emails',{method:'POST'},origins),e=>e.message==='SERVICE_DELIVERY_UNKNOWN');assert.equal(calls,1);
 globalThis.fetch=async()=>{throw Error('fixture-sensitive-token-email');};await assert.rejects(serviceFetch('https://api.resend.com/emails',{method:'POST'},origins),e=>e.outcome==='UNKNOWN'&&!e.message.includes('sensitive'));await assert.rejects(serviceFetch('https://api.resend.com/',{},origins),e=>e.outcome==='FAILED');
 globalThis.fetch=async()=>{throw new DOMException('fixture timeout','TimeoutError');};await assert.rejects(serviceFetch('https://api.resend.com/emails',{method:'POST'},origins),e=>e.outcome==='UNKNOWN');
 }finally{globalThis.fetch=old;}
});

test('service transport abort deadline is finite and does not retry after adapter uncertainty',async()=>{
 const b=await build({entryPoints:['db/serviceTransport.ts'],bundle:true,write:false,format:'esm',platform:'node'});const {serviceFetch}=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64')+'#deadline');const oldFetch=globalThis.fetch,oldTimeout=AbortSignal.timeout;let calls=0;
 try{AbortSignal.timeout=ms=>{assert.equal(ms,15000);return oldTimeout(5);};globalThis.fetch=async(url,o)=>{calls++;return new Promise((_,reject)=>{o.signal.addEventListener('abort',()=>reject(o.signal.reason),{once:true});});};const keepAlive=setTimeout(()=>{},100);try{await assert.rejects(serviceFetch('https://api.resend.com/emails',{method:'POST'},['https://api.resend.com']),e=>e.outcome==='UNKNOWN');assert.equal(calls,1);}finally{clearTimeout(keepAlive);}
 }finally{globalThis.fetch=oldFetch;AbortSignal.timeout=oldTimeout;}
});
