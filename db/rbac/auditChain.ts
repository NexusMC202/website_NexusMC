const GENESIS = '0'.repeat(64);
export interface AuditRecord {
  actor: string; action: string; project: 'NEXUS' | 'Gearmorph';
  outcome: 'DENY'; reason: string; requestId: string; timestamp: number;
}
export interface ChainRow { sequence: number; previous_hash: string; record_json: string; record_hash: string }
export interface Checkpoint { sequence: number; hash: string }
function canonical(record: AuditRecord): string {
  if (Object.keys(record).sort().join(',') !== 'action,actor,outcome,project,reason,requestId,timestamp' ||
      !['NEXUS','Gearmorph'].includes(record.project) || record.outcome !== 'DENY' ||
      !Number.isSafeInteger(record.timestamp) || record.timestamp < 0 ||
      [record.actor,record.action,record.reason,record.requestId].some(x => typeof x !== 'string' || !x || x.length > 128 || /[\u0000-\u001f]/.test(x))) {
    throw new Error('AUDIT_RECORD_INVALID');
  }
  return JSON.stringify([record.actor,record.action,record.project,record.outcome,record.reason,record.requestId,record.timestamp]);
}
async function hash(sequence: number, previous: string, record: string): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
    new TextEncoder().encode(JSON.stringify([sequence,previous,record])))), b=>b.toString(16).padStart(2,'0')).join('');
}
/** No secrets/bodies accepted. Conditional INSERT fences concurrent appenders.
 * SQL triggers are not protection against an administrator replacing the DB.
 */
export async function appendDenial(db: D1Database, record: AuditRecord): Promise<Checkpoint> {
  const json = canonical(record);
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
    const previous = await db.prepare('SELECT sequence,record_hash FROM nexus_rbac_audit_chain ORDER BY sequence DESC LIMIT 1').first<{sequence:number;record_hash:string}>();
    const sequence = (previous?.sequence ?? 0) + 1, previousHash = previous?.record_hash ?? GENESIS;
    const digest = await hash(sequence,previousHash,json);
    const result = await db.prepare(`INSERT INTO nexus_rbac_audit_chain(sequence,previous_hash,record_json,record_hash)
      SELECT ?,?,?,? WHERE coalesce((SELECT sequence FROM nexus_rbac_audit_chain ORDER BY sequence DESC LIMIT 1),0)=?
      AND coalesce((SELECT record_hash FROM nexus_rbac_audit_chain ORDER BY sequence DESC LIMIT 1),?)=?
      ON CONFLICT(sequence) DO NOTHING`).bind(sequence,previousHash,json,digest,sequence-1,GENESIS,previousHash).run();
    if (result.meta.changes === 1) return {sequence,hash:digest};
    } catch { throw new Error('AUDIT_STORAGE_UNAVAILABLE'); }
  }
  throw new Error('AUDIT_APPEND_CONFLICT');
}
/** Checkpoint MUST come from a separately trusted witness; DB-local heads are
 * not independent evidence. Full history from genesis is required.
 */
export async function verifyChain(rows: ChainRow[], checkpoint?: Checkpoint): Promise<'VERIFIED_TO_CHECKPOINT' | 'UNANCHORED'> {
  let previous = GENESIS;
  for (let i=0;i<rows.length;i++) {
    const row=rows[i];
    try {
      const values:unknown=JSON.parse(row.record_json);
      if (!Array.isArray(values) || values.length!==7 || canonical({actor:values[0],action:values[1],project:values[2],outcome:values[3],reason:values[4],requestId:values[5],timestamp:values[6]})!==row.record_json) throw new Error();
    } catch { throw new Error('AUDIT_INTEGRITY_FAILED'); }
    if(row.sequence!==i+1 || row.previous_hash!==previous || !/^[a-f0-9]{64}$/.test(row.record_hash) ||
        await hash(row.sequence,previous,row.record_json)!==row.record_hash) throw new Error('AUDIT_INTEGRITY_FAILED');
    previous=row.record_hash;
  }
  if (!checkpoint) return 'UNANCHORED';
  if (!Number.isSafeInteger(checkpoint.sequence) || checkpoint.sequence<1 ||
      rows[checkpoint.sequence-1]?.record_hash!==checkpoint.hash) throw new Error('AUDIT_CHECKPOINT_FAILED');
  return 'VERIFIED_TO_CHECKPOINT';
}

/** A privileged consumer cannot treat an anchored prefix as an anchored tail.
 * Caller still must establish independent provenance/freshness of checkpoint.
 */
export async function verifyCompleteChain(rows:ChainRow[],checkpoint?:Checkpoint):Promise<void>{
  if(!checkpoint)throw Error('AUDIT_UNANCHORED');
  await verifyChain(rows,checkpoint);
  if(checkpoint.sequence!==rows.length)throw Error('AUDIT_TAIL_UNANCHORED');
}
