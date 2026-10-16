-- Local coordinator state only; no trigger, endpoint or scheduler executes it.
CREATE TABLE nexus_rbac_revocations (
 id TEXT PRIMARY KEY, subject_id TEXT NOT NULL REFERENCES users(id), project_id TEXT NOT NULL CHECK(project_id IN ('NEXUS','Gearmorph')),
 assignment_id TEXT NOT NULL REFERENCES nexus_rbac_role_assignments(id), initiator_id TEXT NOT NULL REFERENCES users(id),
 reason TEXT NOT NULL, request_hash TEXT NOT NULL, created_at INTEGER NOT NULL, completed_at INTEGER,
 status TEXT NOT NULL CHECK(status IN ('PENDING','LOCAL_BLOCKED','COMPLETE')), version INTEGER NOT NULL CHECK(version>0), execution_token TEXT,
 CHECK(subject_id<>initiator_id)
);
CREATE TABLE nexus_rbac_revocation_events (
 request_id TEXT NOT NULL REFERENCES nexus_rbac_revocations(id), version INTEGER NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('PENDING','LOCAL_BLOCKED','COMPLETE')), created_at INTEGER NOT NULL,
 PRIMARY KEY(request_id,version)
);
CREATE TABLE nexus_rbac_revocation_dependencies (
 request_id TEXT NOT NULL REFERENCES nexus_rbac_revocations(id), kind TEXT NOT NULL CHECK(kind IN ('FACTOR_PROVIDER','SERVICE_PRINCIPAL','EXTERNAL_BINDINGS','QUEUES','RESPONSIBILITY_TRANSFER')),
 status TEXT NOT NULL CHECK(status IN ('BLOCKED','CONFIRMED')), version INTEGER NOT NULL CHECK(version>0),
 PRIMARY KEY(request_id,kind)
);
CREATE INDEX idx_revocation_subject ON nexus_rbac_revocations(subject_id,project_id,status);
CREATE TRIGGER revocation_event_update BEFORE UPDATE ON nexus_rbac_revocation_events BEGIN SELECT RAISE(ABORT,'HISTORY_WRITE_REJECTED'); END;
CREATE TRIGGER revocation_event_delete BEFORE DELETE ON nexus_rbac_revocation_events BEGIN SELECT RAISE(ABORT,'HISTORY_WRITE_REJECTED'); END;
