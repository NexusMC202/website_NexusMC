CREATE TABLE cosmetic_operation_receipts (
 actor_id TEXT NOT NULL REFERENCES users(id),
 operation TEXT NOT NULL CHECK(operation IN ('tag','name-style','name-color','active-tag','frame','background')),
 resource TEXT NOT NULL,
 operation_key TEXT NOT NULL,
 issuer_binding TEXT NOT NULL,
 payload_hash TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('RESERVED','COMMITTED')),
 execution_id TEXT NOT NULL,
 response_json TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 PRIMARY KEY(actor_id,operation,operation_key)
);
CREATE INDEX cosmetic_receipt_resource ON cosmetic_operation_receipts(actor_id,resource);
