-- hasJoined: extend the existing atomic consumption predicates to the bound handshake.
UPDATE gearmorph_login_tickets AS t
SET consumed_at = :now
WHERE t.server_challenge = :challenge
  AND t.minecraft_nick = :minecraft_nick COLLATE BINARY
  AND t.consumed_at IS NULL
  AND t.expires_at > :now
  AND t.user_id IN (:allowed_account_a, :allowed_account_b)
  AND EXISTS (
    SELECT 1 FROM users u JOIN launcher_sessions s ON s.user_id = u.id
    WHERE u.id = t.user_id AND u.status = 'active'
      AND u.minecraft_nick = t.minecraft_nick COLLATE BINARY
      AND lower(replace(u.minecraft_uuid, '-', '')) = t.profile_uuid
      AND s.token_hash = t.issuer_session_hash AND s.expires_at > :now
  )
RETURNING profile_uuid, minecraft_nick;
