CREATE TABLE IF NOT EXISTS figura_sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  player_uuid TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_figura_sessions_player ON figura_sessions(player_uuid);
CREATE INDEX IF NOT EXISTS idx_figura_sessions_expiry ON figura_sessions(expires_at);

CREATE TABLE IF NOT EXISTS figura_avatars (
  player_uuid TEXT PRIMARY KEY NOT NULL,
  object_key TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  equipped INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
);
