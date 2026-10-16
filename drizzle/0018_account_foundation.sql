-- Additive migration: existing Minecraft identity remains compatible.
-- Abort on duplicate case-insensitive identities; never merge/delete accounts.
ALTER TABLE users ADD COLUMN username TEXT;
ALTER TABLE users ADD COLUMN display_name TEXT;
ALTER TABLE users ADD COLUMN avatar TEXT;
ALTER TABLE users ADD COLUMN updated_at INTEGER;
ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended','disabled'));
ALTER TABLE users ADD COLUMN tester INTEGER NOT NULL DEFAULT 0 CHECK(tester IN (0,1));
UPDATE users SET username=lower(minecraft_nick),display_name=minecraft_nick,updated_at=created_at;
UPDATE users SET email=lower(trim(email));
CREATE UNIQUE INDEX users_username_unique_idx ON users(username COLLATE NOCASE);
CREATE UNIQUE INDEX users_email_normalized_unique_idx ON users(email COLLATE NOCASE);
