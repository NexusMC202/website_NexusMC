-- Apply after gearmorph-login-tickets.sql, on a test database first.
ALTER TABLE gearmorph_login_tickets ADD COLUMN profile_uuid TEXT;
ALTER TABLE gearmorph_login_tickets ADD COLUMN server_challenge TEXT;
CREATE UNIQUE INDEX gearmorph_join_challenge
    ON gearmorph_login_tickets(server_challenge) WHERE server_challenge IS NOT NULL;
