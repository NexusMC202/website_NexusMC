import {verifyCompleteChain,type ChainRow} from './auditChain';
export interface WitnessCheckpoint {chainId:string;sequence:number;hash:string;createdAt:number;version:number;issuer:string;proof:string}
/** Independent authenticated provider and durable anti-rollback store. Neither is implemented for production.
 * verify must authenticate proof against its own configured trust root, not a key from the checkpoint/D1.
 * advance must atomically reject lower versions/sequences/time and same-version equivocation across restarts.
 */
export interface IndependentWitness {
 read(chainId:string):Promise<WitnessCheckpoint|null>;
 verify(checkpoint:WitnessCheckpoint):Promise<boolean>;
 advance(checkpoint:WitnessCheckpoint):Promise<boolean>;
}
export async function verifyWitnessedChain(rows:ChainRow[],chainId:string,provider:IndependentWitness|null=null,maxAge:number|null=null,now=Date.now()):Promise<{trusted:false;reason:string}|{trusted:true;reason:'VERIFIED'}>{
 try{
  if(!provider||typeof maxAge!=='number'||!Number.isSafeInteger(maxAge)||maxAge<=0||!Number.isSafeInteger(now)||!/^[A-Za-z0-9_-]{8,128}$/.test(chainId))return {trusted:false,reason:'AUDIT_UNANCHORED'};
  const c=await provider.read(chainId);
  if(!c||Object.keys(c).sort().join(',')!=='chainId,createdAt,hash,issuer,proof,sequence,version'||c.chainId!==chainId||!Number.isSafeInteger(c.version)||c.version<1||!Number.isSafeInteger(c.createdAt)||c.createdAt>now||now-c.createdAt>=maxAge||typeof c.issuer!=='string'||!c.issuer||typeof c.proof!=='string'||!c.proof)return {trusted:false,reason:'AUDIT_WITNESS_INVALID'};
  if(!await provider.verify(c))return {trusted:false,reason:'AUDIT_WITNESS_UNAUTHENTICATED'};
  await verifyCompleteChain(rows,c);
  if(!await provider.advance(c))return {trusted:false,reason:'AUDIT_WITNESS_ROLLBACK'};
  return {trusted:true,reason:'VERIFIED'};
 }catch{return {trusted:false,reason:'AUDIT_WITNESS_UNAVAILABLE_OR_CORRUPT'};}
}
