CREATE TABLE upload_rate_limits(bucket TEXT PRIMARY KEY,hits INTEGER NOT NULL,expires_at INTEGER NOT NULL);
CREATE INDEX upload_rate_expiry ON upload_rate_limits(expires_at);
CREATE TABLE upload_effects (
 id TEXT PRIMARY KEY,
 owner_id TEXT NOT NULL REFERENCES users(id),
 kind TEXT NOT NULL CHECK(kind IN ('skin','figura')),
 resource TEXT NOT NULL,
 object_key TEXT NOT NULL UNIQUE,
 state TEXT NOT NULL CHECK(state IN ('RESERVED','STARTED','UPLOADED','BOUND','ORPHAN','DELETING','DELETED')),
 created_at INTEGER NOT NULL
);
CREATE INDEX upload_effect_owner ON upload_effects(owner_id,kind,resource);
