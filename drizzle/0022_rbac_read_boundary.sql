-- Additive local migration; no seed privileges and no legacy-admin conversion.
CREATE TABLE nexus_rbac_role_assignments (
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id),
 project_id TEXT NOT NULL CHECK(project_id IN ('NEXUS','Gearmorph')),
 role_id TEXT NOT NULL,
 expires_at INTEGER NOT NULL,
 revoked_at INTEGER
);
CREATE INDEX rbac_roles_user_project ON nexus_rbac_role_assignments(user_id,project_id);
CREATE TABLE nexus_rbac_denies (
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id),
 project_id TEXT NOT NULL CHECK(project_id IN ('NEXUS','Gearmorph')),
 permission_id TEXT NOT NULL,
 resource_id TEXT,
 expires_at INTEGER NOT NULL,
 revoked_at INTEGER
);
CREATE INDEX rbac_denies_user_project ON nexus_rbac_denies(user_id,project_id,permission_id);
