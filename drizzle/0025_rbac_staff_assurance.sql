-- Passive infrastructure. No factor secrets, grants or effective approvals.
CREATE TABLE nexus_staff_documents (
 id TEXT NOT NULL, version TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('AGREEMENT','KNOWLEDGE')),
 content_hash TEXT NOT NULL, project_id TEXT NOT NULL CHECK(project_id IN ('NEXUS','Gearmorph')),
 role_id TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('DRAFT','PUBLISHED','WITHDRAWN')),
 effective_at INTEGER NOT NULL, PRIMARY KEY(id,version)
);
CREATE TABLE nexus_staff_acceptances (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
 document_id TEXT NOT NULL, document_version TEXT NOT NULL, content_hash TEXT NOT NULL,
 context_hash TEXT NOT NULL, source TEXT NOT NULL CHECK(source='SERVER_SESSION'), accepted_at INTEGER NOT NULL,
 FOREIGN KEY(document_id,document_version) REFERENCES nexus_staff_documents(id,version),
 UNIQUE(user_id,document_id,document_version,context_hash)
);
CREATE TABLE nexus_staff_attempts (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), document_id TEXT NOT NULL,
 document_version TEXT NOT NULL, content_hash TEXT NOT NULL, context_hash TEXT NOT NULL,
 correct_count INTEGER NOT NULL CHECK(correct_count>=0), question_count INTEGER NOT NULL CHECK(question_count>0 AND correct_count<=question_count),
 result TEXT NOT NULL CHECK(result='CHECKED_NOT_QUALIFIED'), created_at INTEGER NOT NULL,
 FOREIGN KEY(document_id,document_version) REFERENCES nexus_staff_documents(id,version)
);
CREATE TABLE nexus_staff_approval_intents (
 id TEXT PRIMARY KEY, request_id TEXT NOT NULL REFERENCES nexus_rbac_assignment_requests(id),
 request_hash TEXT NOT NULL, initiator_id TEXT NOT NULL REFERENCES users(id),
 approver_id TEXT NOT NULL REFERENCES users(id), project_id TEXT NOT NULL CHECK(project_id IN ('NEXUS','Gearmorph')),
 approval_type TEXT NOT NULL CHECK(approval_type='ASSIGNMENT_REVIEW'),
 status TEXT NOT NULL CHECK(status IN ('PENDING','REJECTED')), version INTEGER NOT NULL CHECK(version>0),
 reason TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
 CHECK(initiator_id<>approver_id)
);
CREATE TABLE nexus_staff_approval_events (
 id TEXT PRIMARY KEY, intent_id TEXT NOT NULL REFERENCES nexus_staff_approval_intents(id),
 actor_id TEXT NOT NULL REFERENCES users(id), version INTEGER NOT NULL CHECK(version>0),
 status TEXT NOT NULL CHECK(status IN ('PENDING','REJECTED')), created_at INTEGER NOT NULL,
 UNIQUE(intent_id,version)
);
CREATE INDEX idx_staff_documents_required ON nexus_staff_documents(project_id,role_id,kind,status,effective_at);
CREATE INDEX idx_staff_acceptances_user ON nexus_staff_acceptances(user_id,document_id,document_version);
CREATE INDEX idx_staff_attempts_user ON nexus_staff_attempts(user_id,document_id,document_version,created_at);
CREATE INDEX idx_staff_approvals_request ON nexus_staff_approval_intents(request_id,status);
CREATE TRIGGER staff_document_identity BEFORE UPDATE OF id,version,kind,content_hash,project_id,role_id ON nexus_staff_documents BEGIN SELECT RAISE(ABORT,'DOCUMENT_VERSION_REQUIRED'); END;
CREATE TRIGGER staff_acceptance_update BEFORE UPDATE ON nexus_staff_acceptances BEGIN SELECT RAISE(ABORT,'HISTORY_WRITE_REJECTED'); END;
CREATE TRIGGER staff_acceptance_delete BEFORE DELETE ON nexus_staff_acceptances BEGIN SELECT RAISE(ABORT,'HISTORY_WRITE_REJECTED'); END;
CREATE TRIGGER staff_attempt_update BEFORE UPDATE ON nexus_staff_attempts BEGIN SELECT RAISE(ABORT,'HISTORY_WRITE_REJECTED'); END;
CREATE TRIGGER staff_attempt_delete BEFORE DELETE ON nexus_staff_attempts BEGIN SELECT RAISE(ABORT,'HISTORY_WRITE_REJECTED'); END;
CREATE TRIGGER staff_approval_event_update BEFORE UPDATE ON nexus_staff_approval_events BEGIN SELECT RAISE(ABORT,'HISTORY_WRITE_REJECTED'); END;
CREATE TRIGGER staff_approval_event_delete BEFORE DELETE ON nexus_staff_approval_events BEGIN SELECT RAISE(ABORT,'HISTORY_WRITE_REJECTED'); END;
