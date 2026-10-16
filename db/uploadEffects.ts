/** Durable side-effect ledger. STARTED means unknown R2 outcome, never automatic retry/GC. */
export type UploadEffect={id:string;owner:string;kind:'skin'|'figura';resource:string;key:string};
export function effectFence(){return "EXISTS(SELECT 1 FROM upload_effects e WHERE e.id=? AND e.object_key=? AND e.state='UPLOADED')";}
const unreferenced="NOT EXISTS(SELECT 1 FROM users WHERE skin_key=upload_effects.object_key) AND NOT EXISTS(SELECT 1 FROM figura_avatars WHERE object_key=upload_effects.object_key)";
export async function beginEffect(db:D1Database,owner:string,kind:'skin'|'figura',resource:string):Promise<UploadEffect>{
 const id=crypto.randomUUID(),key=kind==='skin'?`skins/${owner}/${id}.png`:`figura/avatars/${resource}/${id}.nbt`;
 await db.prepare("INSERT INTO upload_effects(id,owner_id,kind,resource,object_key,state,created_at) VALUES(?,?,?,?,?,'STARTED',?)").bind(id,owner,kind,resource,key,Date.now()).run();return {id,owner,kind,resource,key};
}
export async function uploadedEffect(db:D1Database,e:UploadEffect){const row=await db.prepare("UPDATE upload_effects SET state='UPLOADED' WHERE id=? AND owner_id=? AND object_key=? AND state='STARTED' RETURNING id").bind(e.id,e.owner,e.key).first();if(!row)throw Error('UPLOAD_EFFECT_CONFLICT');}
export function bindEffect(db:D1Database,e:UploadEffect){return db.prepare("UPDATE upload_effects SET state='BOUND' WHERE id=? AND owner_id=? AND object_key=? AND state='UPLOADED' AND (EXISTS(SELECT 1 FROM users WHERE id=upload_effects.owner_id AND skin_key=upload_effects.object_key) OR EXISTS(SELECT 1 FROM figura_avatars WHERE player_uuid=upload_effects.resource AND object_key=upload_effects.object_key))").bind(e.id,e.owner,e.key);}
export async function orphanEffect(db:D1Database,e:UploadEffect){await db.prepare("UPDATE upload_effects SET state='ORPHAN' WHERE id=? AND owner_id=? AND object_key=? AND state='UPLOADED' AND "+unreferenced).bind(e.id,e.owner,e.key).run();}
/** Not an exposed grant/GC API or scheduler. Trusted offline maintenance only until deployment authority approved.
 * Atomically fences future ledger-bound commits; all binding paths must respect DELETING.
 * Legacy/untracked keys and uncertain STARTED uploads cannot be deleted by this function.
 */
export async function collectOrphan(db:D1Database,bucket:Pick<R2Bucket,'delete'>,id:string,owner:string):Promise<boolean>{
 const e=await db.prepare('SELECT kind,resource,object_key,state FROM upload_effects WHERE id=? AND owner_id=?').bind(id,owner).first<{kind:string;resource:string;object_key:string;state:string}>();if(!e)return false;
 const expected=e.kind==='skin'?`skins/${owner}/${id}.png`:e.kind==='figura'?`figura/avatars/${e.resource}/${id}.nbt`:null;if(!expected||e.object_key!==expected)return false;
 const claimed=await db.prepare("UPDATE upload_effects SET state='DELETING' WHERE id=? AND owner_id=? AND state='ORPHAN' AND "+unreferenced+" RETURNING object_key").bind(id,owner).first<{object_key:string}>();if(!claimed)return false;
 // No replay after uncertain delete. Remain DELETING for explicit reconciliation.
 await bucket.delete(claimed.object_key);await db.prepare("UPDATE upload_effects SET state='DELETED' WHERE id=? AND state='DELETING' AND "+unreferenced).bind(id).run();return true;
}

export async function retireUnreferenced(db:D1Database,owner:string,kind:'skin'|'figura',resource:string){
 await db.prepare("UPDATE upload_effects SET state='ORPHAN' WHERE owner_id=? AND kind=? AND resource=? AND state='BOUND' AND "+unreferenced).bind(owner,kind,resource).run();
}
