import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const b=await build({entryPoints:['app/profile/tag-editor.tsx'],bundle:true,write:false,format:'esm',platform:'node',jsx:'automatic',plugins:[{name:'render-fixture',setup(b){
 b.onResolve({filter:/^react$|^react\/jsx-runtime$|appearance-controls$|i18n\/provider$/},a=>({path:a.path,namespace:'fixture'}));
 b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:
 a.path==='react'?`export const useRef=()=>({current:null});export const useEffect=f=>globalThis.consumerEffects.push(f);export function useState(initial){const n=globalThis.consumerState++;const v=n===1?true:n===2?false:initial;return [v,value=>globalThis.consumerUpdates.push({n,value})];}`:
 a.path==='react/jsx-runtime'?`export const Fragment='fragment';export const jsx=(type,props)=>({type,props});export const jsxs=jsx;`:
 a.path.endsWith('appearance-controls')?`export const ColorField='color';export const GradientEditor='gradient';export const SegmentedControl='segments';`:
 `export const useI18n=()=>({locale:'ru',t:x=>x,message:x=>x});`}));
 }}]});
const {TagEditor}=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
function nodes(x){if(!x||typeof x!=='object')return [];return [x,...Object.values(x.props??{}).flatMap(v=>Array.isArray(v)?v.flatMap(nodes):nodes(v))];}
test('actual TagEditor save handler and real hook use journal; fake React renderer/storage/lock/HTTP only',async()=>{
 const previous={fetch:globalThis.fetch,localStorage:Object.getOwnPropertyDescriptor(globalThis,'localStorage'),navigator:Object.getOwnPropertyDescriptor(globalThis,'navigator')};
 globalThis.consumerEffects=[];globalThis.consumerUpdates=[];globalThis.consumerState=0;
 let raw=null,posts=0,saved=0,entry=null,unknown=false;
 const identity={accountId:'alice',sessionBinding:'a'.repeat(64),resource:'main:user:alice'};
 try{
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>raw,setItem:(_,value)=>{raw=value;}}});
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:{request:async(_,work)=>work()}}});
 globalThis.fetch=async(url,init={})=>{
  if(url==='/api/profile/operations')return Response.json(identity);
  if(init.method==='PATCH'){posts++;entry=JSON.parse(raw).entries[0];assert.equal(entry.state,'SENDING');assert.equal(entry.key,init.headers['Idempotency-Key']);if(unknown)throw Error('fake timeout');return Response.json({});}
  assert.ok(url.startsWith('/api/profile/operations?'));
  return Response.json(unknown?{state:'UNKNOWN'}:{state:'CONFIRMED',operation:entry.operation,resource:entry.resource,key:entry.key,payloadHash:entry.payloadHash,result:{ok:true,style:JSON.parse(entry.payload)}});
 };
 const tree=TagEditor({nickname:'Fixture',onSaved:()=>{saved++;}});const cleanup=globalThis.consumerEffects[0]();
 const button=nodes(tree).find(x=>x.type==='button'&&x.props.onClick);assert.ok(button);await button.props.onClick();assert.equal(posts,1);assert.equal(saved,1);
 await button.props.onClick();assert.equal(posts,1);assert.equal(saved,2);assert.equal(JSON.parse(raw).entries[0].state,'CONFIRMED');
 identity.sessionBinding='b'.repeat(64);await button.props.onClick();assert.equal(posts,1);assert.equal(saved,2);assert.ok(globalThis.consumerUpdates.some(x=>typeof x.value==='string'&&x.value.includes('Сессия изменилась')));cleanup();
 // A second mounted consumer starts with its own verified identity. An uncertain result never calls onSaved.
 raw=null;globalThis.consumerState=0;globalThis.consumerEffects=[];unknown=true;
 const second=TagEditor({nickname:'Fixture',onSaved:()=>{saved++;}});const cleanup2=globalThis.consumerEffects[0]();const save2=nodes(second).find(x=>x.type==='button'&&x.props.onClick);await save2.props.onClick();assert.equal(saved,2);const before=posts;await save2.props.onClick();assert.equal(posts,before);assert.equal(saved,2);cleanup2();
 }finally{
 globalThis.fetch=previous.fetch;for(const name of ['localStorage','navigator']){if(previous[name])Object.defineProperty(globalThis,name,previous[name]);else delete globalThis[name];}
 for(const name of ['consumerEffects','consumerUpdates','consumerState'])delete globalThis[name];
 }
});
