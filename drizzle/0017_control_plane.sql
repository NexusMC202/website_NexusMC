CREATE TABLE control_plane_roles (
  user_id TEXT NOT NULL REFERENCES users(id), role TEXT NOT NULL,
  created_at INTEGER NOT NULL, PRIMARY KEY (user_id, role),
  CHECK (role IN ('PLAYER','CREATOR','REVIEWER','ADMIN','PUBLISHER'))
);
CREATE TABLE world_projects (
  id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id), slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE project_collaborators (
  project_id TEXT NOT NULL REFERENCES world_projects(id), user_id TEXT NOT NULL REFERENCES users(id),
  permission TEXT NOT NULL DEFAULT 'EDIT', created_at INTEGER NOT NULL,
  PRIMARY KEY (project_id, user_id), CHECK (permission IN ('VIEW','EDIT','MANAGE'))
);
CREATE TABLE world_submissions (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES world_projects(id), owner_id TEXT NOT NULL REFERENCES users(id),
  revision INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'DRAFT', version INTEGER NOT NULL DEFAULT 1,
  metadata_json TEXT NOT NULL, validation_json TEXT NOT NULL DEFAULT '{}', assigned_reviewer_id TEXT,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, finalized_at INTEGER,
  UNIQUE(project_id, revision),
  CHECK (state IN ('DRAFT','UPLOADING','READY','SUBMITTED','UNDER_REVIEW','CHANGES_REQUESTED','REJECTED','APPROVED','WITHDRAWN','RELEASE_CANDIDATE','PUBLISHED','SUSPENDED','ARCHIVED'))
);
CREATE TABLE artifact_uploads (
  id TEXT PRIMARY KEY, submission_id TEXT NOT NULL REFERENCES world_submissions(id), owner_id TEXT NOT NULL,
  kind TEXT NOT NULL, object_key TEXT NOT NULL UNIQUE, multipart_id TEXT NOT NULL, expected_size INTEGER NOT NULL,
  expected_sha256 TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'UPLOADING', expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL, completed_at INTEGER,
  CHECK (kind IN ('CLIENT','SERVER','ICON','BANNER','POSTER','VIDEO')),
  CHECK (state IN ('UPLOADING','COMPLETE','ABORTED','EXPIRED'))
);
CREATE TABLE artifact_upload_parts (
  upload_id TEXT NOT NULL REFERENCES artifact_uploads(id), part_number INTEGER NOT NULL,
  etag TEXT NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL, created_at INTEGER NOT NULL,
  PRIMARY KEY (upload_id, part_number)
);
CREATE TABLE submission_artifacts (
  id TEXT PRIMARY KEY, submission_id TEXT NOT NULL REFERENCES world_submissions(id), kind TEXT NOT NULL,
  object_key TEXT NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL, scan_state TEXT NOT NULL DEFAULT 'NOT_SCANNED',
  created_at INTEGER NOT NULL, UNIQUE(submission_id, kind)
);
CREATE TABLE review_events (
  id TEXT PRIMARY KEY, submission_id TEXT NOT NULL REFERENCES world_submissions(id), actor_id TEXT NOT NULL,
  action TEXT NOT NULL, from_state TEXT, to_state TEXT, comment TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL
);
CREATE TABLE control_plane_jobs (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, target_id TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'QUEUED',
  progress INTEGER NOT NULL DEFAULT 0, error_code TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
  CHECK (state IN ('QUEUED','RUNNING','SUCCEEDED','FAILED','CANCELLED'))
);
CREATE TABLE staging_catalogues (
  sequence INTEGER PRIMARY KEY, payload_json TEXT NOT NULL, signature TEXT NOT NULL,
  key_id TEXT NOT NULL, created_by TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE TABLE control_plane_idempotency (
  actor_id TEXT NOT NULL, operation TEXT NOT NULL, idem_key TEXT NOT NULL,
  status INTEGER NOT NULL, response_json TEXT NOT NULL, created_at INTEGER NOT NULL,
  PRIMARY KEY(actor_id, operation, idem_key)
);
CREATE TABLE control_plane_audit (
  id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, action TEXT NOT NULL, target_type TEXT NOT NULL,
  target_id TEXT NOT NULL, request_id TEXT NOT NULL, detail_json TEXT NOT NULL DEFAULT '{}', created_at INTEGER NOT NULL
);
CREATE INDEX idx_submissions_owner ON world_submissions(owner_id, updated_at DESC);
CREATE INDEX idx_submissions_review ON world_submissions(state, updated_at DESC);
CREATE INDEX idx_uploads_submission ON artifact_uploads(submission_id, state);
CREATE INDEX idx_audit_target ON control_plane_audit(target_type, target_id, created_at);
CREATE TRIGGER review_events_no_update BEFORE UPDATE ON review_events BEGIN SELECT RAISE(ABORT, 'review events are immutable'); END;
CREATE TRIGGER review_events_no_delete BEFORE DELETE ON review_events BEGIN SELECT RAISE(ABORT, 'review events are immutable'); END;
CREATE TRIGGER audit_no_update BEFORE UPDATE ON control_plane_audit BEGIN SELECT RAISE(ABORT, 'audit is immutable'); END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON control_plane_audit BEGIN SELECT RAISE(ABORT, 'audit is immutable'); END;
