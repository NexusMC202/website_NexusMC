-- Passive requests, NOT effective assignments. No legacy rows converted.
CREATE TABLE nexus_rbac_assignment_requests (
 id TEXT PRIMARY KEY,
 subject_id TEXT NOT NULL REFERENCES users(id),
 initiator_id TEXT NOT NULL REFERENCES users(id),
 project_id TEXT NOT NULL CHECK(project_id IN ('NEXUS','Gearmorph')),
 role_id TEXT NOT NULL,
 policy_version TEXT NOT NULL,
 scope_json TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('PENDING','REJECTED','EXPIRED')),
 reason TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL CHECK(expires_at>created_at),
 version INTEGER NOT NULL CHECK(version>0),
 request_hash TEXT NOT NULL,
 CHECK(subject_id<>initiator_id)
);
CREATE TABLE nexus_rbac_assignment_request_events (
 id TEXT PRIMARY KEY,
 request_id TEXT NOT NULL REFERENCES nexus_rbac_assignment_requests(id),
 actor_id TEXT NOT NULL REFERENCES users(id),
 from_status TEXT CHECK(from_status IS NULL OR from_status='PENDING'),
 to_status TEXT NOT NULL CHECK(to_status IN ('PENDING','REJECTED','EXPIRED')),
 request_version INTEGER NOT NULL CHECK(request_version>0),
 created_at INTEGER NOT NULL,
 UNIQUE(request_id,request_version)
);
CREATE TRIGGER rbac_request_events_no_update BEFORE UPDATE ON nexus_rbac_assignment_request_events
 BEGIN SELECT RAISE(ABORT,'EVENT_WRITE_REJECTED'); END;
CREATE TRIGGER rbac_request_events_no_delete BEFORE DELETE ON nexus_rbac_assignment_request_events
 BEGIN SELECT RAISE(ABORT,'EVENT_WRITE_REJECTED'); END;
