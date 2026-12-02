-- Additive migration candidate. Existing launcher tickets remain unchanged.
CREATE TABLE gearmorph_login_tickets (
  ticket_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  issuer_session_hash TEXT NOT NULL,
  minecraft_nick TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER
);
CREATE INDEX gearmorph_login_ticket_expiry ON gearmorph_login_tickets(expires_at);
