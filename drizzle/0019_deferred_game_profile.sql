-- No user fields removed or fabricated nicknames created. Empty nick means pending profile.
-- Existing non-empty identities keep their uniqueness and all session data.
DROP INDEX IF EXISTS users_minecraft_nick_unique_idx;
CREATE UNIQUE INDEX users_minecraft_nick_unique_idx ON users(minecraft_nick COLLATE NOCASE) WHERE minecraft_nick <> '';
