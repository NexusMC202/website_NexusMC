import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHmac} from 'node:crypto';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
async function load(path){const b=await build({entryPoints:[path],bundle:true,write:false,format:'esm',platform:'node',plugins:[{name:'local-auth',setup(b){b.onResolve({filter:/cloudflare:workers$|db\/auth$/},a=>({path:a.path,namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:a.path==='cloudflare:workers'?'export const env=globalThis.paymentFixture;':'export const ensureAuthTables=async()=>{};export const readSessionId=r=>r.headers.get("cookie")==="fixture-bob"?"bob-session":"alice-session";export const authenticatedUser=async r=>r.headers.get("cookie")?.startsWith("fixture-")?{id:r.headers.get("cookie")==="fixture-bob"?"bob":"alice",email:"fixture@example.invalid"}:null;'}));}}]});return import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64')+'#'+crypto.randomUUID());}
async function fixture(){
 let outbound=0;const mf=new Miniflare({modules:true,d1Databases:['DB'],script:'export default {fetch(){return new Response("fixture")}}',outboundService:()=>{outbound++;throw Error('External forbidden');}}),db=await mf.getD1Database('DB');
 await db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,status TEXT); CREATE TABLE sessions(id TEXT PRIMARY KEY,user_id TEXT,remaining_entries INTEGER,expires_at INTEGER); CREATE TABLE products(id TEXT PRIMARY KEY,type TEXT,entitlement_key TEXT,metadata_json TEXT,display_name TEXT,price_minor INTEGER,currency TEXT,available INTEGER,status TEXT,starts_at INTEGER,ends_at INTEGER); CREATE TABLE subscription_plans(id TEXT PRIMARY KEY,display_name TEXT,price_minor INTEGER,currency TEXT,active INTEGER,period TEXT); CREATE TABLE subscriptions(id TEXT PRIMARY KEY,user_id TEXT,plan_id TEXT,status TEXT,started_at INTEGER,current_period_end INTEGER,cancel_at_period_end INTEGER,created_at INTEGER); CREATE TABLE user_entitlements(id TEXT PRIMARY KEY,user_id TEXT,entitlement_key TEXT,source TEXT,expires_at INTEGER,created_at INTEGER); CREATE TABLE user_tags(user_id TEXT,tag_id TEXT,source TEXT,expires_at INTEGER,created_at INTEGER,PRIMARY KEY(user_id,tag_id)); CREATE TABLE design_credits(user_id TEXT,kind TEXT,balance INTEGER,updated_at INTEGER,PRIMARY KEY(user_id,kind)); CREATE TABLE server_design_credits(user_id TEXT,server_id TEXT,kind TEXT,balance INTEGER,updated_at INTEGER,PRIMARY KEY(user_id,server_id,kind)); CREATE TABLE delivery_claims(id TEXT PRIMARY KEY,user_id TEXT,entitlement_id TEXT UNIQUE,server_id TEXT,status TEXT,created_at INTEGER,delivered_at INTEGER); INSERT INTO users VALUES('alice','active'),('bob','active'); INSERT INTO products VALUES('design','NAME_DESIGN_TOKEN','NAME_DESIGN_TOKEN','{}','Fixture',100,'RUB',1,'AVAILABLE',NULL,NULL);");
 const schema=await readFile('drizzle/0010_donation_platform.sql','utf8');
 for(const name of ['orders','entitlements','payment_events','store_audit_log','api_rate_limits','plan_products']){const match=schema.match(new RegExp('CREATE TABLE IF NOT EXISTS '+name+' \\([\\s\\S]*?\\);'));await db.prepare(match[0]).run();}
 for(const name of ['idx_orders_provider_payment','idx_entitlements_source','idx_payment_events_provider_event'])await db.prepare(schema.match(new RegExp('CREATE UNIQUE INDEX IF NOT EXISTS '+name+'[^;]+;'))[0]).run();
 for(const sql of (await readFile('drizzle/0027_store_payment_integrity.sql','utf8')).replace(/--[^\n]*/g,'').split(';').filter(s=>s.trim()))await db.prepare(sql).run();
 for(const who of ['alice','bob'])await db.prepare('INSERT INTO sessions VALUES(?,?,2,?)').bind(who+'-session',who,Date.now()+600000).run();
 globalThis.paymentFixture={DB:db,PAYMENT_PROVIDER:'FIXTURE',PAYMENT_WEBHOOK_SECRET:'local-test-only-signature-key',PAYMENT_SECRET:'local-test-only-checkout-key',PAYMENT_CHECKOUT_URL:'https://provider.fixture.invalid/checkout',PUBLIC_SITE_URL:'https://website.fixture.invalid'};
 for(const sql of (await readFile('drizzle/0033_checkout_operation_receipts.sql','utf8')).split(';').filter(s=>s.trim()))await db.prepare(sql).run();
 const oldFetch=globalThis.fetch;let calls=0;
 globalThis.fetch=async(url,options)=>{assert.equal(String(url),'https://provider.fixture.invalid/checkout');assert.equal(options.redirect,'error');assert.ok(options.signal instanceof AbortSignal);calls++;const body=JSON.parse(options.body);assert.equal(body.customer.id,'alice');return Response.json({paymentId:'pay-'+body.orderId,checkoutUrl:'https://provider.fixture.invalid/pay'});};
 const checkout=await load('app/api/store/checkout/route.ts'),webhook=await load('app/api/payments/webhook/route.ts'),orders=await load('app/api/me/orders/route.ts');
 const buy=(payload,key=crypto.randomUUID())=>checkout.POST(new Request('https://website.fixture.invalid/checkout',{method:'POST',headers:{cookie:'fixture-alice','content-type':'application/json','idempotency-key':key},body:JSON.stringify(payload??{productId:'design'})}));
 const create=async payload=>{await db.exec('DELETE FROM api_rate_limits');const r=await buy(payload);assert.equal(r.status,201,JSON.stringify(await r.clone().json()));return (await r.json()).orderId;};
 const event=(orderId,eventId,type='PAID')=>({eventId,eventType:type,orderId,providerPaymentId:'pay-'+orderId,amountMinor:100,currency:'RUB'});
 const send=(body,valid=true)=>{const raw=JSON.stringify(body);return webhook.POST(new Request('https://website.fixture.invalid/webhook',{method:'POST',headers:{'content-type':'application/json','x-nexus-signature':valid?createHmac('sha256','local-test-only-signature-key').update(raw).digest('hex'):'0'.repeat(64)},body:raw}));};
 const n=async table=>Number((await db.prepare('SELECT count(*) n FROM '+table).first()).n);
 return {db,buy,create,event,send,n,orders,checkout,calls:()=>calls,async dispose(){globalThis.fetch=oldFetch;delete globalThis.paymentFixture;assert.equal(outbound,0);await mf.dispose();}};
}
for(const fault of ['timeout-before','lost-after','refused','malformed'])test('actual provider fixture uncertainty remains parked: '+fault,async()=>{
 const f=await fixture();try{
  const key=crypto.randomUUID();let attempts=0,fixtureIntents=0;
  globalThis.fetch=async(url,options)=>{assert.equal(String(url),'https://provider.fixture.invalid/checkout');assert.equal(options.redirect,'error');assert.ok(options.signal instanceof AbortSignal);attempts++;if(fault==='timeout-before')throw new DOMException('fixture timeout','TimeoutError');if(fault==='lost-after'){fixtureIntents++;throw Error('fixture response lost after intent creation');}if(fault==='refused')return Response.json({error:'private fixture diagnostic'},{status:503});return new Response('{truncated',{status:200});};
  const first=await f.buy(undefined,key);assert.equal(first.status,502);assert.equal((await first.json()).state,'UNCERTAIN');
  for(let i=0;i<3;i++){const status=await f.checkout.GET(new Request('https://website.fixture.invalid/checkout?key='+key,{headers:{cookie:'fixture-alice'}}));assert.equal(status.status,202);assert.equal((await status.json()).state,'UNCERTAIN');assert.equal((await f.buy(undefined,key)).status,202);}
  await f.db.exec('DELETE FROM api_rate_limits');assert.equal((await f.buy({productId:'design',serverId:'pinewood'},key)).status,409);assert.equal(attempts,1);assert.equal(fixtureIntents,fault==='lost-after'?1:0);assert.equal(await f.n('orders'),1);assert.equal(await f.n('entitlements'),0);
 }finally{await f.dispose();}
});
test('actual checkout receipt recovers lost 201 body without another order or provider call',async()=>{
 const f=await fixture();try{
  const {checkoutOperation}=await load('app/checkout-operation.ts');const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};let lost=false,key;
  const transport=async(path,options={})=>{const headers=new Headers(options.headers);headers.set('cookie','fixture-alice');const r=await f.checkout[options.method==='POST'?'POST':'GET'](new Request('https://website.fixture.invalid'+path,{...options,headers}));if(options.method==='POST'&&!lost){key=headers.get('idempotency-key');assert.equal(r.status,201);lost=true;return new Response(new ReadableStream({start(c){c.error(Error('fixture body lost'));}}),{status:201});}return r;};
  await assert.rejects(checkoutOperation({productId:'design'},transport,storage));assert.equal(map.size,1);
  const recovered=await checkoutOperation({productId:'design'},transport,storage);assert.equal(recovered.status,201);assert.ok((await recovered.json()).orderId);assert.equal(await f.n('orders'),1);assert.equal(f.calls(),1);assert.equal(map.size,0);
  assert.equal((await f.checkout.GET(new Request('https://website.fixture.invalid/api/store/checkout?key='+key,{headers:{cookie:'fixture-bob'}}))).status,404);
  assert.equal((await f.checkout.GET(new Request('https://website.fixture.invalid/api/store/checkout?key='+key,{headers:{cookie:'fixture-bob','x-nexus-account-id':'alice'}}))).status,409);
  assert.equal((await f.buy({productId:'different'},key)).status,409);
 }finally{await f.dispose();}
});
test('signed actual webhook/checkout: identity, binding, transitions, duplicates, rollback, retry, grants and credits',async()=>{
 const f=await fixture();try{
 assert.equal((await f.checkout.POST(new Request('https://website.fixture.invalid/checkout',{method:'POST',headers:{'content-type':'application/json'},body:'{}'}))).status,401);
 assert.equal((await f.buy({productId:'design',userId:'bob'})).status,422);
 assert.equal((await f.buy({productId:'design',price_minor:1})).status,422);
 assert.equal(await f.n('orders'),0);
 const order=await f.create();
 const foreign=await f.orders.GET(new Request('https://website.fixture.invalid/orders',{headers:{cookie:'fixture-bob'}}));assert.deepEqual((await foreign.json()).orders,[]);
 const body=f.event(order,'event-1');
 assert.equal((await f.send(body,false)).status,401);assert.equal(await f.n('payment_events'),0);
 for(const bad of [{...body,providerPaymentId:'other-reference'},{...body,amountMinor:1},{...body,currency:'USD'},{...body,orderId:'other-order'}])assert.equal((await f.send(bad)).status,409);
 assert.equal(await f.n('entitlements'),0);
 const results=await Promise.all([f.send(body),f.send(body),f.send(body)]);assert.deepEqual(results.map(r=>r.status),[200,200,200]);
 assert.equal(await f.n('entitlements'),1);assert.equal(await f.n('user_entitlements'),1);assert.equal(await f.n('payment_events'),1);
 assert.equal((await f.db.prepare('SELECT balance FROM server_design_credits').first()).balance,1);
 assert.equal((await f.db.prepare('SELECT balance FROM design_credits').first()).balance,1);
 assert.equal((await f.send(body)).status,200);
 assert.equal((await f.send({...body,eventType:'FAILED'})).status,409);
 assert.equal((await f.send(f.event(order,'event-refund','REFUNDED'))).status,409);assert.equal(await f.n('entitlements'),1);
 const canceled=await f.create();assert.equal((await f.send(f.event(canceled,'cancel-1','CANCELED'))).status,200);
 assert.equal((await f.send(f.event(canceled,'late-paid'))).status,409);assert.equal(await f.n('entitlements'),1);
 const retry=await f.create(),retryBody=f.event(retry,'retry-event');
 await f.db.exec("CREATE TRIGGER fail_audit BEFORE INSERT ON store_audit_log WHEN NEW.action='ENTITLEMENT_GRANTED' BEGIN SELECT RAISE(ABORT,'fixture private failure'); END;");
 assert.equal((await f.send(retryBody)).status,503);
 assert.equal((await f.db.prepare('SELECT status FROM orders WHERE id=?').bind(retry).first()).status,'PENDING');
 assert.equal((await f.db.prepare('SELECT status FROM payment_events WHERE event_id=?').bind('retry-event').first()).status,'RECEIVED');assert.equal(await f.n('entitlements'),1);
 await f.db.exec('DROP TRIGGER fail_audit');assert.equal((await f.send(retryBody)).status,200);assert.equal(await f.n('entitlements'),2);
 const timeout=await f.create(),timeoutBody=f.event(timeout,'timeout-event');let failed=false;
 globalThis.paymentFixture.DB={prepare:q=>f.db.prepare(q),batch:async qs=>{const result=await f.db.batch(qs);if(!failed){failed=true;throw Error('fixture response lost');}return result;}};
 assert.equal((await f.send(timeoutBody)).status,503);globalThis.paymentFixture.DB=f.db;
 assert.equal((await f.send(timeoutBody)).status,200);assert.equal(await f.n('entitlements'),3);
 const racing=await f.create();await Promise.all([f.send(f.event(racing,'race-paid')),f.send(f.event(racing,'race-cancel','CANCELED'))]);
 const final=(await f.db.prepare('SELECT status FROM orders WHERE id=?').bind(racing).first()).status;assert.ok(['PAID','CANCELED'].includes(final));assert.equal(await f.n('entitlements'),final==='PAID'?4:3);
 const revoked=await f.create();globalThis.paymentFixture.DB={prepare:q=>f.db.prepare(q),batch:async qs=>{await f.db.exec("UPDATE users SET status='blocked' WHERE id='alice'");return f.db.batch(qs);}};
 assert.equal((await f.send(f.event(revoked,'revoked-event'))).status,409);assert.equal((await f.db.prepare('SELECT status FROM orders WHERE id=?').bind(revoked).first()).status,'PENDING');
 globalThis.paymentFixture.DB=f.db;await f.db.exec("UPDATE users SET status='active'");
 const legacy=await f.create();await f.db.prepare("UPDATE orders SET metadata_json='{}' WHERE id=?").bind(legacy).run();
 assert.equal((await f.send(f.event(legacy,'legacy-event'))).status,409);assert.equal((await f.db.prepare('SELECT status FROM orders WHERE id=?').bind(legacy).first()).status,'PENDING');
 assert.equal(f.calls(),7);
 }finally{await f.dispose();}
});
test('subscription settlement is unique per order and remains atomic across replay',async()=>{
 const f=await fixture();try{
 await f.db.exec("INSERT INTO subscription_plans VALUES('plus','Fixture',100,'RUB',1,'MONTHLY'); INSERT INTO plan_products VALUES('plus','design')");
 const order=await f.create({planId:'plus',billingPeriod:'MONTHLY'}),body=f.event(order,'subscription-event');
 assert.deepEqual((await Promise.all([f.send(body),f.send(body)])).map(r=>r.status),[200,200]);
 assert.equal(await f.n('subscriptions'),1);assert.equal(await f.n('entitlements'),1);assert.equal(await f.n('user_entitlements'),1);assert.equal(await f.n('server_design_credits'),0);
 assert.equal((await f.db.prepare('SELECT source_order_id FROM subscriptions').first()).source_order_id,order);
 }finally{await f.dispose();}
});

test('store rate limiter is atomic; legacy grant helpers remain closed; provider errors are sanitized',async()=>{
 const f=await fixture();try{
 const store=await load('db/store.ts');
 const attempts=await Promise.all(Array.from({length:20},()=>store.rateLimit('fixture-parallel',3,60000)));
 assert.equal(attempts.filter(Boolean).length,3);assert.equal((await f.db.prepare("SELECT count FROM api_rate_limits WHERE key='fixture-parallel'").first()).count,3);
 await assert.rejects(store.activateOrder('foreign','fake'),/PAYMENT_VERIFICATION_REQUIRED/);
 await assert.rejects(store.grantProduct('alice','design','SYSTEM','fake',null),/ENTITLEMENT_AUTHORITY_REQUIRED/);
 await assert.rejects(store.revokeOrderEntitlements('foreign'),/REFUND_POLICY_UNAPPROVED/);assert.equal(await f.n('entitlements'),0);
 globalThis.fetch=async()=>{throw Error('fixture-secret-provider-content');};
 const r=await f.buy();assert.equal(r.status,502);const body=await r.text();assert.equal(body.includes('fixture-secret'),false);
 assert.equal((await f.db.prepare('SELECT status,provider_payment_id FROM orders').first()).status,'PENDING');
 assert.equal((await f.db.prepare('SELECT provider_payment_id FROM orders').first()).provider_payment_id,null);assert.equal(await f.n('entitlements'),0);
 }finally{await f.dispose();}
});

test('additive payment migration preserves legacy rows, enforces order FK and unique subscription source; raw replay fails atomically',async()=>{
 let outbound=0;const mf=new Miniflare({modules:true,d1Databases:['DB'],script:'export default {fetch(){return new Response("fixture")}}',outboundService:()=>{outbound++;throw Error('external forbidden');}});
 try{
 const db=await mf.getD1Database('DB');
 await db.exec("CREATE TABLE orders(id TEXT PRIMARY KEY,status TEXT); CREATE TABLE subscriptions(id TEXT PRIMARY KEY,status TEXT); INSERT INTO orders VALUES('old','PAID'); INSERT INTO subscriptions VALUES('legacy','ACTIVE');");
 const sql=(await readFile('drizzle/0027_store_payment_integrity.sql','utf8')).replace(/--[^\n]*/g,'').split(';').filter(s=>s.trim());
 await db.batch(sql.map(s=>db.prepare(s)));
 assert.deepEqual(await db.prepare("SELECT * FROM orders").first(),{id:'old',status:'PAID',settlement_token:null});
 assert.deepEqual(await db.prepare('SELECT * FROM subscriptions').first(),{id:'legacy',status:'ACTIVE',source_order_id:null});
 await db.prepare("INSERT INTO subscriptions VALUES('one','ACTIVE','old')").run();
 await assert.rejects(db.prepare("INSERT INTO subscriptions VALUES('duplicate','ACTIVE','old')").run());
 await assert.rejects(db.prepare("INSERT INTO subscriptions VALUES('orphan','ACTIVE','missing')").run());
 const before=(await db.prepare('SELECT * FROM subscriptions').all()).results;
 await assert.rejects(db.batch(sql.map(s=>db.prepare(s))));assert.deepEqual((await db.prepare('SELECT * FROM subscriptions').all()).results,before);
 assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[]);assert.equal(outbound,0);
 }finally{await mf.dispose();}
});

test('actual checkout stable intent: concurrency, changed body, foreign actor and uncertainty never resends',async()=>{
 const f=await fixture();try{
 const key=crypto.randomUUID();const replies=await Promise.all([f.buy(undefined,key),f.buy(undefined,key)]);assert.ok(replies.every(r=>[201,202].includes(r.status)));const again=await f.buy(undefined,key);assert.equal(again.status,201);assert.equal(await f.n('orders'),1);assert.equal(f.calls(),1);
 assert.equal((await f.buy({productId:'design',serverId:'pinewood'},key)).status,409);
 const foreign=await f.checkout.GET(new Request('https://website.fixture.invalid/checkout?key='+key,{headers:{cookie:'fixture-bob'}}));assert.equal(foreign.status,404);
 const uncertainKey=crypto.randomUUID();let calls=0;globalThis.fetch=async()=>{calls++;throw Error('private fixture response lost');};assert.equal((await f.buy(undefined,uncertainKey)).status,502);assert.equal((await f.buy(undefined,uncertainKey)).status,202);assert.equal(calls,1);assert.equal(await f.n('orders'),2);
 assert.equal((await f.checkout.GET(new Request('https://website.fixture.invalid/checkout?key='+uncertainKey,{headers:{cookie:'fixture-alice'}}))).status,202);
 const wrong=await f.checkout.POST(new Request('https://website.fixture.invalid/checkout',{method:'POST',headers:{cookie:'fixture-alice','content-type':'application/json','idempotency-key':crypto.randomUUID(),'x-nexus-account-id':'bob'},body:'{"productId":"design"}'}));assert.equal(wrong.status,409);
 }finally{await f.dispose();}
});

test('checkout receipt/order/audit rollback and exact retry after committed response loss',async()=>{
 const f=await fixture();try{const key=crypto.randomUUID();await f.db.exec("CREATE TRIGGER fixture_checkout_audit BEFORE INSERT ON store_audit_log WHEN NEW.action='ORDER_CREATED' BEGIN SELECT RAISE(ABORT,'private fixture failure');END;");assert.equal((await f.buy(undefined,key)).status,503);assert.equal(await f.n('orders'),0);assert.equal(await f.n('checkout_operation_receipts'),0);assert.equal(f.calls(),0);await f.db.exec('DROP TRIGGER fixture_checkout_audit');const r=await f.buy(undefined,key);assert.equal(r.status,201);const original=await r.json();assert.deepEqual(await (await f.buy(undefined,key)).json(),original);assert.equal(f.calls(),1);
 await assert.rejects(f.db.prepare("INSERT INTO checkout_operation_receipts VALUES('alice','fixture-key','hash','missing','DONE','{}',0)").run());await assert.rejects(f.db.prepare("UPDATE checkout_operation_receipts SET state='INVALID'").run());assert.equal(await f.n('checkout_operation_receipts'),1);
 }finally{await f.dispose();}
});
