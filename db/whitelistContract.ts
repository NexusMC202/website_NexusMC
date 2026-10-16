/** Required semantics, not proof that any real provider implements them. */
export type WhitelistOutcome='CONFIRMED'|'REJECTED'|'UNKNOWN'|'CONFLICT';
export type WhitelistTransition={operationId:string;subjectId:string;previousNick:string;requestedNick:string;requestedUuid:string;expectedLocalVersion:number;requestFingerprint:string};
export interface WhitelistProvider {
 /** Atomic per-identity CAS; preserve unrelated entries; operationId binds payload.
  * Confirmation includes applied whitelist and reload, not just accepted transport.
  * Timeout is UNKNOWN. No automatic compensation or repeat of uncertain reload.
  */
 rename(transition:Readonly<WhitelistTransition>):Promise<WhitelistOutcome>;
 /** Authoritative operation status; absence is UNKNOWN, never proof of rejection. */
 query(operationId:string,requestFingerprint:string):Promise<WhitelistOutcome>;
}
