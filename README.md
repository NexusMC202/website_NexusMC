# GearMorph pre-login integration

The adapter implements the HTTPS Yggdrasil join and hasJoined contract. All configuration is unbound in this standalone review copy. No production account identifiers, keys or URLs are included.

Test the handler locally with Node 24: node test_gearmorph_prelogin.mjs. Test the database predicates with Python: python -B test_consume_ticket.py and python -B test_prelogin_challenge.py.

## Integration gate

1. Bind the three handlers to a dedicated staging Worker. Bind issue to the existing launcher session lookup and use validated staging account IDs and the existing ticket hash helper. Bind join to the Yggdrasil POST endpoint.
2. Publish hasJoined only to the dedicated game server via a server-authenticated route. Use a guest-local relay that attaches the staging verifier credential over verified HTTPS, and an explicit public-route denial. Preserve no-store, strip surrounding request headers, and never write challenges or credentials to logs. Leave production endpoints untouched.
3. Apply the two additive SQL migrations to a staging database. Set a cleanup policy for expired rows before allowing issuance traffic.
4. Verify the pinned authlib-injector agent against the exact Minecraft 1.21.1/NeoForge and Java runtime in staging. Configure the client to request a fresh ticket from the authorized API immediately before Java start and supply the issued canonical profile UUID and ticket for this GearMorph instance only. Configure the dedicated server agent to use the authenticated verifier route. Keep online-mode=true. If enforcing signed chat or IP validation conflicts with the isolated provider, stop and document the incompatibility before changing either setting.
5. Test with two known staging accounts, then test missing, wrong-profile, expired and replayed tickets, denial with verifier unavailable or unauthenticated, and direct connection with a stock client. Confirm that successful login does not modify OP or permission files. Report that switching the verified profile UUID may require an explicit player-data migration.

## Staging package

Wire staging-endpoint.mjs into the dedicated staging Worker fetch handler before dispatch. Pass the exact bind-join.sql and consume-join.sql strings, the existing ticket SHA-256 helper, and a callback that applies the existing token rate limit and authenticates the launcher bearer session. Delegate only when the endpoint returns undefined. Bind the dedicated D1 as DB and set NEXUS_ENVIRONMENT=staging. Configure the two confirmed staging UUIDs in GEARMORPH_STAGING_ACCOUNT_IDS. Generate a random 32-byte, lowercase hex bearer credential. Store the SHA-256 of the ASCII hex string as GEARMORPH_VERIFIER_SHA256 on the Worker and the bearer only on the game-server relay. Requests outside staging receive 404.

Integrate launcher_gearmorph_staging.py only in the separate staging Launcher. Call prepare_gearmorph_launch after installing Java and NeoForge and immediately before starting Java. Use the existing NEXUS HTTP client to POST /api/gearmorph-staging/ticket. Use the returned session for Minecraft launch options and apply the JVM agent only for the fixed staging GearMorph instance. Configure a verified agent and pin its SHA-256 before enabling the action. Exclude all token values from Java diagnostics and keep the response in memory only.

The version-specific session-provider metadata, server-side relay and real NeoForge handshake must be validated before promotion. The routes in this package are not bound to a live Worker.
