-- Passive intent infrastructure. No external adapter or queue is enabled.
CREATE TABLE nickname_change_intents (
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id),
 operation_key TEXT NOT NULL,
 payload_hash TEXT NOT NULL,
 issuer_session_id TEXT NOT NULL,
 previous_nick TEXT NOT NULL,
 requested_nick TEXT NOT NULL,
 requested_uuid TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('RESERVED','SENDING','CONFIRMED','REJECTED','UNKNOWN','BLOCKED','FINALIZED')),
 version INTEGER NOT NULL DEFAULT 1,
 result_code TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 UNIQUE(user_id,operation_key)
);
CREATE UNIQUE INDEX idx_nickname_intent_user_active ON nickname_change_intents(user_id) WHERE state NOT IN ('REJECTED','FINALIZED');
CREATE UNIQUE INDEX idx_nickname_intent_target_active ON nickname_change_intents(requested_nick COLLATE NOCASE) WHERE state NOT IN ('REJECTED','FINALIZED');
CREATE INDEX idx_nickname_intent_recovery ON nickname_change_intents(state,updated_at);
