import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {registrationFixture} from './helpers/registration-contract-fixture.mjs';
import {renderToStaticMarkup} from 'react-dom/server';

test('actual download route and actual session query deny guests, revoked sessions and client flags before storage', async () => {
  const f = await registrationFixture();
  let reads=0;
  globalThis.downloadFixture={DB:f.DB,SKINS:{async get(){reads++;return {body:'synthetic-file',size:14,httpEtag:'fixture-etag'};}}};
  const previous=globalThis.fetch;
  let outbound=0;globalThis.fetch=async()=>{outbound++;throw Error('NETWORK_FORBIDDEN');};
  try {
    const b=await build({entryPoints:['app/api/launcher/download/[file]/route.ts'],bundle:true,write:false,format:'esm',platform:'node',plugins:[{name:'offline-env',setup(b){
      b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'fixture'}));
      b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const env=globalThis.downloadFixture;'}));
    }}]});
    const {GET}=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
    globalThis.downloadCookie='';
    const pageBuild=await build({entryPoints:['app/download/page.tsx'],bundle:true,write:false,format:'esm',platform:'node',plugins:[{name:'offline-page',setup(b){
      b.onResolve({filter:/^cloudflare:workers$|^next\/headers$|^next\/link$|\/i18n\/server$|\/components$/},a=>({path:a.path,namespace:'fixture'}));
      b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:a.path==='cloudflare:workers'?'export const env=globalThis.downloadFixture;':a.path==='next/headers'?'export const headers=async()=>new Headers({cookie:globalThis.downloadCookie});':a.path==='next/link'?'export default "a";':a.path.endsWith('/components')?'export const FluxFooter=()=>null;':'export const requestLocale=async()=>"ru";export const serverTranslator=async()=>s=>s;export const translatedMetadata=m=>m;'}));
    }}]});
    const {default:DownloadPage}=await import('data:text/javascript;base64,'+Buffer.from(pageBuild.outputFiles[0].text).toString('base64'));
    const guestHTML=renderToStaticMarkup(await DownloadPage());
    assert.match(guestHTML,/Войти \/ Создать аккаунт/);assert.doesNotMatch(guestHTML,/href="[^\"]*\/api\/launcher\/download/);
    const send=(cookie='',file='NexusSetup-0.9.24.exe',extra={})=>GET(new Request('https://fixture.invalid/api/launcher/download/'+file,{headers:{cookie,...extra}}),{params:Promise.resolve({file})});
    for(const headers of [{},{authorization:'Bearer fake','x-role':'Owner','x-allowed':'true'},{'x-forwarded-user':'registered'}]){
      const r=await send('','NexusSetup-0.9.24.exe',headers);assert.equal(r.status,401);assert.match(r.headers.get('cache-control'),/no-store/);
    }
    assert.equal((await send('nexus_session=missing')).status,401);assert.equal(reads,0);
    const registration=await f.registration.POST(f.request('/register',await f.challenge(91)));
    assert.equal(registration.status,200);
    const cookie=registration.headers.get('set-cookie').split(';')[0];
    globalThis.downloadCookie=cookie;
    const memberHTML=renderToStaticMarkup(await DownloadPage());
    assert.match(memberHTML,/href="\/api\/launcher\/download\/NexusSetup/);
    assert.doesNotMatch(memberHTML,/href="https:\/\/nexusmc-site/);
    const ok=await send(cookie);assert.equal(ok.status,200);assert.equal(await ok.text(),'synthetic-file');
    assert.equal(ok.headers.get('cache-control'),'private, no-store');assert.equal(ok.headers.get('vary'),'Cookie');assert.equal(reads,1);
    for(const file of ['../../anything','not-listed.exe','toString','__proto__','%E0%A4%A'])assert.ok([400,404].includes((await send(cookie,file)).status));
    assert.equal(reads,1);
    f.sqlite.exec("UPDATE users SET status='suspended'");assert.equal((await send(cookie)).status,401);
    f.sqlite.exec("UPDATE users SET status='active'; UPDATE sessions SET expires_at=0");assert.equal((await send(cookie)).status,401);
    f.sqlite.exec('UPDATE sessions SET expires_at=9999999999999,remaining_entries=0');assert.equal((await send(cookie)).status,401);
    f.sqlite.exec('DELETE FROM sessions');assert.equal((await send(cookie)).status,401);assert.equal(reads,1);
    globalThis.downloadFixture.DB={prepare(){throw Error('PRIVATE_STORAGE_DETAILS');}};
    const unavailable=await send(cookie);assert.equal(unavailable.status,503);assert.doesNotMatch(await unavailable.text(),/PRIVATE_STORAGE_DETAILS/);assert.equal(reads,1);
    assert.equal(outbound,0);
  } finally {globalThis.fetch=previous;delete globalThis.downloadFixture;delete globalThis.downloadCookie;f.close();}
});
