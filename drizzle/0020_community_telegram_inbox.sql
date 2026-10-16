-- Stage B only: durable ingress in the existing NEXUS D1 database.
-- No user/role/news/ticket replacement and no destructive auth migration.
CREATE TABLE community_telegram_inbox (
  bot_id TEXT NOT NULL,
  update_id INTEGER NOT NULL CHECK (update_id >= 0),
  kind TEXT NOT NULL CHECK (kind IN ('message','callback_query','ignored')),
  actor_id TEXT,
  chat_id TEXT,
  payload_json TEXT,
  state TEXT NOT NULL CHECK (state IN ('pending','processing','processed','ignored','failed')),
  received_at INTEGER NOT NULL,
  available_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  lease_token TEXT,
  lease_until INTEGER,
  processed_at INTEGER,
  error_code TEXT,
  PRIMARY KEY(bot_id,update_id),
  CHECK ((kind='ignored' AND payload_json IS NULL AND actor_id IS NULL AND chat_id IS NULL AND state='ignored')
    OR (kind<>'ignored' AND actor_id IS NOT NULL AND chat_id IS NOT NULL)),
  CHECK ((state='processing' AND lease_token IS NOT NULL AND lease_until IS NOT NULL)
    OR (state<>'processing' AND lease_token IS NULL AND lease_until IS NULL))
);
CREATE INDEX community_telegram_pending ON community_telegram_inbox(bot_id,state,available_at,update_id);
CREATE INDEX community_telegram_actor ON community_telegram_inbox(actor_id,received_at);
