"use client";
import {useEffect,useRef} from 'react';
import {CosmeticJournal,CosmeticOperationError,type CosmeticIdentity,type CosmeticOperation} from './cosmetic-journal';
/** Capture verified cookie identity when the editor mounts, never from editable profile data. */
export function useCosmeticOperations(){
 const state=useRef<{journal:CosmeticJournal;identity:Promise<CosmeticIdentity>}|null>(null);
 useEffect(()=>{
  if(!navigator.locks)return;
  let storage:Storage;try{storage=localStorage;}catch{return;}
  const journal=new CosmeticJournal(storage,(url,init)=>fetch(url,init),async <T,>(name:string,work:()=>Promise<T>):Promise<T>=>await navigator.locks.request<Promise<T>>(name,work));
  const context=journal.verifiedIdentity();void context.catch(()=>{});
  state.current={journal,identity:context};return ()=>{state.current=null;};
 },[]);
 return async(operation:CosmeticOperation,payload:unknown)=>{
  const captured=state.current;if(!captured)throw new CosmeticOperationError('IDENTITY_UNAVAILABLE');
  const binding=await captured.identity;
  if(state.current!==captured)throw new CosmeticOperationError('ACCOUNT_CHANGED');
  const result=await captured.journal.submit(binding,operation,payload);
  if(state.current!==captured)throw new CosmeticOperationError('ACCOUNT_CHANGED');
  return result;
 };
}
