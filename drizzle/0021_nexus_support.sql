-- Additive support schema. Do not replay historical migrations to install this.
CREATE TABLE nexus_support_tickets (
 id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id), source TEXT NOT NULL CHECK(source IN ('launcher','website')),
 subject TEXT NOT NULL, category TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('open','waiting_for_staff','waiting_for_user','closed')),
 assigned_user_id TEXT REFERENCES users(id), version INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, closed_at INTEGER
);
CREATE INDEX support_owner ON nexus_support_tickets(owner_id,updated_at DESC,id);
CREATE TABLE nexus_support_messages (
 sequence INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, ticket_id TEXT NOT NULL REFERENCES nexus_support_tickets(id),
 author_id TEXT NOT NULL REFERENCES users(id), source TEXT NOT NULL CHECK(source IN ('launcher','website','telegram')),
 body TEXT NOT NULL, event_id TEXT NOT NULL UNIQUE, request_hash TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX support_history ON nexus_support_messages(ticket_id,sequence);
CREATE TABLE nexus_support_outbox (
 id TEXT PRIMARY KEY, ticket_id TEXT NOT NULL REFERENCES nexus_support_tickets(id), message_id TEXT NOT NULL UNIQUE REFERENCES nexus_support_messages(id),
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','leased','dispatching','delivered','uncertain','failed')),
 attempts INTEGER NOT NULL DEFAULT 0, available_at INTEGER NOT NULL, lease_token TEXT, lease_until INTEGER,
 error_code TEXT, telegram_message_id TEXT, created_at INTEGER NOT NULL, resolution_event TEXT
);
CREATE INDEX support_due ON nexus_support_outbox(state,available_at,created_at);
CREATE TABLE nexus_support_bindings (
 bot_id TEXT NOT NULL, chat_id TEXT NOT NULL, topic_id TEXT NOT NULL, telegram_message_id TEXT NOT NULL,
 ticket_id TEXT NOT NULL REFERENCES nexus_support_tickets(id), task_id TEXT NOT NULL UNIQUE REFERENCES nexus_support_outbox(id),
 PRIMARY KEY(bot_id,chat_id,telegram_message_id)
);
CREATE INDEX support_topic ON nexus_support_bindings(bot_id,chat_id,topic_id);
CREATE TABLE nexus_support_staff (
 user_id TEXT PRIMARY KEY REFERENCES users(id), telegram_id TEXT NOT NULL UNIQUE, can_reply INTEGER NOT NULL CHECK(can_reply IN (0,1)),
 can_manage INTEGER NOT NULL CHECK(can_manage IN (0,1)), granted_by TEXT NOT NULL REFERENCES users(id), updated_at INTEGER NOT NULL
);
CREATE TABLE nexus_support_events (
 event_id TEXT PRIMARY KEY, request_hash TEXT NOT NULL, result_json TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE TABLE nexus_support_claims (request_id TEXT PRIMARY KEY,lease_token TEXT NOT NULL UNIQUE,task_id TEXT,created_at INTEGER NOT NULL);
CREATE TABLE nexus_support_limits (bucket TEXT PRIMARY KEY,hits INTEGER NOT NULL,expires_at INTEGER NOT NULL);
CREATE TABLE nexus_support_audit (
 id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, action TEXT NOT NULL, ticket_id TEXT, detail_json TEXT NOT NULL, created_at INTEGER NOT NULL
);
