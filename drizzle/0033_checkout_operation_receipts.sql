CREATE TABLE checkout_operation_receipts (
 actor_id TEXT NOT NULL REFERENCES users(id),
 operation_key TEXT NOT NULL,
 payload_hash TEXT NOT NULL,
 order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
 state TEXT NOT NULL CHECK(state IN ('RESERVED','STARTED','UNCERTAIN','DONE')),
 response_json TEXT NOT NULL DEFAULT '',
 created_at INTEGER NOT NULL,
 PRIMARY KEY(actor_id,operation_key)
);
