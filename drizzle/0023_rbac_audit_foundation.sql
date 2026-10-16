-- Local foundation only. No permission grants, existing-audit rewrites or seeds.
CREATE TABLE nexus_rbac_audit_chain (
 sequence INTEGER PRIMARY KEY CHECK(sequence > 0),
 previous_hash TEXT NOT NULL CHECK(length(previous_hash)=64),
 record_json TEXT NOT NULL,
 record_hash TEXT NOT NULL UNIQUE CHECK(length(record_hash)=64)
);
CREATE TRIGGER rbac_audit_no_update BEFORE UPDATE ON nexus_rbac_audit_chain
 BEGIN SELECT RAISE(ABORT,'AUDIT_WRITE_REJECTED'); END;
CREATE TRIGGER rbac_audit_no_delete BEFORE DELETE ON nexus_rbac_audit_chain
 BEGIN SELECT RAISE(ABORT,'AUDIT_WRITE_REJECTED'); END;
