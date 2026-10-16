CREATE TABLE IF NOT EXISTS server_profiles (
 user_id TEXT NOT NULL,server_id TEXT NOT NULL,minecraft_nick TEXT,
 active_tag TEXT,name_style_json TEXT,playtime_seconds INTEGER NOT NULL DEFAULT 0,
 updated_at INTEGER NOT NULL,PRIMARY KEY(user_id,server_id)
);
CREATE TABLE IF NOT EXISTS server_design_credits (
 user_id TEXT NOT NULL,server_id TEXT NOT NULL,kind TEXT NOT NULL,
 balance INTEGER NOT NULL DEFAULT 0,updated_at INTEGER NOT NULL,
 PRIMARY KEY(user_id,server_id,kind)
);
