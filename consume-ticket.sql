UPDATE gearmorph_login_tickets AS t
SET consumed_at = :now
WHERE t.ticket_hash = :ticket_hash
  AND t.minecraft_nick = :minecraft_nick COLLATE BINARY
  AND t.consumed_at IS NULL
  AND t.expires_at > :now
  AND t.user_id IN (:allowed_account_a, :allowed_account_b)
  AND EXISTS (
    SELECT 1 FROM users AS u
    JOIN launcher_sessions AS s ON s.user_id = u.id
    WHERE u.id = t.user_id AND u.status = 'active'
      AND u.minecraft_nick = t.minecraft_nick COLLATE BINARY
      AND s.token_hash = t.issuer_session_hash
      AND s.expires_at > :now
  )
RETURNING user_id, minecraft_nick;
