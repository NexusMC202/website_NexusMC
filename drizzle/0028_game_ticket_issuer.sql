-- Additive. Legacy tickets without context remain unusable; no bearer is copied.
CREATE TABLE game_ticket_contexts (
  ticket_hash TEXT PRIMARY KEY REFERENCES game_login_tickets(ticket_hash) ON DELETE CASCADE,
  issuer_session_hash TEXT NOT NULL REFERENCES launcher_sessions(token_hash) ON DELETE CASCADE,
  audience TEXT NOT NULL CHECK (audience = 'nexus-minecraft'),
  operation TEXT NOT NULL CHECK (operation = 'game-login'),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version = 1),
  consumed_at INTEGER
);
CREATE INDEX idx_game_ticket_issuer ON game_ticket_contexts(issuer_session_hash);
