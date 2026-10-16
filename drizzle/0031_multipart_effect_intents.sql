CREATE TABLE creator_part_effects (
 upload_id TEXT NOT NULL REFERENCES artifact_uploads(id),
 part_number INTEGER NOT NULL CHECK(part_number BETWEEN 1 AND 10000),
 sha256 TEXT NOT NULL,
 size INTEGER NOT NULL CHECK(size > 0),
 state TEXT NOT NULL CHECK(state IN ('SENDING','CONFIRMED','UNKNOWN')),
 execution_id TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 PRIMARY KEY(upload_id,part_number)
);
CREATE TABLE creator_complete_effects (
 upload_id TEXT PRIMARY KEY REFERENCES artifact_uploads(id),
 manifest_hash TEXT NOT NULL,
 manifest_json TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('SENDING','CONFIRMED','UNKNOWN')),
 execution_id TEXT NOT NULL,
 created_at INTEGER NOT NULL
);
CREATE TABLE creator_upload_initializations (
 actor_id TEXT NOT NULL REFERENCES users(id),
 submission_id TEXT NOT NULL REFERENCES world_submissions(id),
 operation_key TEXT NOT NULL,
 request_hash TEXT NOT NULL,
 issuer_session_hash TEXT NOT NULL,
 parent_version INTEGER NOT NULL,
 upload_id TEXT NOT NULL UNIQUE,
 object_key TEXT NOT NULL UNIQUE,
 execution_id TEXT NOT NULL,
 multipart_id TEXT,
 state TEXT NOT NULL CHECK(state IN ('SENDING','CONFIRMED','UNKNOWN')),
 expires_at INTEGER NOT NULL,
 created_at INTEGER NOT NULL,
 PRIMARY KEY(actor_id,submission_id,operation_key)
);
