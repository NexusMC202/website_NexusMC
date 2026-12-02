-- join: associate the ticket with the Minecraft encryption handshake once.
UPDATE OR IGNORE gearmorph_login_tickets AS t
SET server_challenge = :challenge
WHERE t.ticket_hash = :ticket_hash
  AND t.profile_uuid = :profile_uuid
  AND t.server_challenge IS NULL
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
RETURNING profile_uuid;
