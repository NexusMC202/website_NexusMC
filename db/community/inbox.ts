import type {StoredUpdate} from './protocol';

export type InboxRow = {
  bot_id: string;
  update_id: number;
  kind: StoredUpdate['kind'];
  actor_id: string | null;
  chat_id: string | null;
  payload_json: string | null;
  state: 'pending' | 'processing' | 'processed' | 'ignored' | 'failed';
  attempts: number;
  lease_token: string | null;
};

/** Commit before returning HTTP 200. Telegram retries safely after database failures. */
export async function receiveUpdate(db: D1Database, update: StoredUpdate, now = Date.now()): Promise<void> {
  await db.prepare(`INSERT INTO community_telegram_inbox
    (bot_id,update_id,kind,actor_id,chat_id,payload_json,state,received_at,available_at)
    VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(bot_id,update_id) DO NOTHING`)
    .bind(update.botId, update.updateId, update.kind, update.actorId, update.chatId, update.payload, update.kind === 'ignored' ? 'ignored' : 'pending', now, now).run();
}

/** CAS lease: a future consumer must use the returned fencing token for every commit. */
export async function claimUpdate(db: D1Database, botId: string, now = Date.now()): Promise<InboxRow | null> {
  return db.prepare(`UPDATE community_telegram_inbox SET state='processing',lease_token=?,lease_until=?,attempts=attempts+1,error_code=NULL
    WHERE bot_id=? AND update_id=(SELECT update_id FROM community_telegram_inbox
      WHERE bot_id=? AND ((state='pending' AND available_at<=?) OR (state='processing' AND lease_until<=?))
      ORDER BY update_id LIMIT 1) RETURNING *`)
    .bind(crypto.randomUUID(), now + 60000, botId, botId, now, now).first<InboxRow>();
}

export async function finishUpdate(db: D1Database, botId: string, updateId: number, leaseToken: string, now = Date.now()): Promise<boolean> {
  const row = await db.prepare(`UPDATE community_telegram_inbox
    SET state='processed',processed_at=?,lease_token=NULL,lease_until=NULL,error_code=NULL
    WHERE bot_id=? AND update_id=? AND state='processing' AND lease_token=? AND lease_until>? RETURNING update_id`)
    .bind(now, botId, updateId, leaseToken, now).first();
  return Boolean(row);
}

export async function retryUpdate(db: D1Database, botId: string, updateId: number, leaseToken: string, now = Date.now()): Promise<boolean> {
  // No exception text, Telegram response or personal content is written into error_code.
  const row = await db.prepare(`UPDATE community_telegram_inbox SET
    state=CASE WHEN attempts>=8 THEN 'failed' ELSE 'pending' END,
    available_at=? + min(3600000,3000*(1 << min(attempts,10))),
    lease_token=NULL,lease_until=NULL,error_code='PROCESSING_FAILED'
    WHERE bot_id=? AND update_id=? AND state='processing' AND lease_token=? AND lease_until>? RETURNING update_id`)
    .bind(now, botId, updateId, leaseToken, now).first();
  return Boolean(row);
}

/** Privacy cleanup keeps event IDs as replay tombstones; pending events are never discarded. */
export async function pruneProcessedPayloads(db: D1Database, now = Date.now()): Promise<void> {
  await db.prepare(`UPDATE community_telegram_inbox SET payload_json=NULL,actor_id='redacted',chat_id='redacted'
    WHERE state='processed' AND processed_at<? AND payload_json IS NOT NULL`)
    .bind(now - 30 * 86400000).run();
}
