-- Existing NULL receipts are not proof of payload binding and fail closed.
ALTER TABLE control_plane_idempotency ADD COLUMN request_hash TEXT;
