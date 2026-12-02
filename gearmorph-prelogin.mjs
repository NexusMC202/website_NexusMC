const UUID = /^[a-f0-9]{32}$/;
const TICKET = /^[a-f0-9]{64}$/;
const CHALLENGE = /^-?[a-f0-9]{1,40}$/;
const NICK = /^[A-Za-z0-9_]{3,16}$/;
const MAX_BODY = 1024;
const TTL = 120_000;

function response(status, body) {
    const headers = {"Cache-Control": "no-store"};
    return body ? Response.json(body, {status, headers}) : new Response(null, {status, headers});
}

async function readJoin(request) {
    const reader = request.body?.getReader();
    if (!reader) return null;
    let size = 0;
    const decoder = new TextDecoder("utf-8", {fatal: true});
    let text = "";
    while (true) {
        const {done, value} = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_BODY) {
            await reader.cancel();
            return null;
        }
        text += decoder.decode(value, {stream: true});
    }
    try { return JSON.parse(text + decoder.decode()); } catch { return null; }
}

const ISSUANCE_SQL = `
INSERT INTO gearmorph_login_tickets
(ticket_hash,user_id,issuer_session_hash,minecraft_nick,expires_at,profile_uuid)
SELECT ?1,u.id,s.token_hash,u.minecraft_nick,?2,lower(replace(u.minecraft_uuid,'-',''))
FROM users u JOIN launcher_sessions s ON s.user_id=u.id
WHERE u.id=?3 AND s.token_hash=?4 AND s.expires_at>?5 AND u.status='active'
  AND u.minecraft_nick=?6 COLLATE BINARY AND lower(replace(u.minecraft_uuid,'-',''))=?7
RETURNING profile_uuid`;

function positional(sql, values) {
    const args = [];
    return [sql.replace(/:([a-z_]+)/g, (_, name) => {
        if (!Object.hasOwn(values, name)) throw new Error("Missing SQL parameter");
        args.push(values[name]);
        return "?";
    }), args];
}

// authenticateLauncher and authenticateVerifier are separate trust boundaries.
// The verifier must authenticate the server-side caller, never the game client.
export function createGearMorphAuth({
    db, allowedAccounts, authenticateLauncher, authenticateVerifier, hashTicket,
    bindSql, consumeSql, now = Date.now,
}) {
    const [a, b] = allowedAccounts;
    const enabled = allowedAccounts.length === 2 && a && b && a !== b;
    const scope = {allowed_account_a: a, allowed_account_b: b};
    async function execute(sql, values) {
        const [query, params] = positional(sql, {...scope, ...values});
        return db.prepare(query).bind(...params).first();
    }
    return {
        async issue(request) {
            if (!enabled) return response(503);
            try {
                const user = await authenticateLauncher(request);
                if (!user) return response(401);
                if (user.id !== a && user.id !== b) return response(403);
                const nick = user.minecraft_nick;
                const uuid = user.minecraft_uuid?.replaceAll("-", "").toLowerCase();
                if (typeof nick !== "string" || !NICK.test(nick) || !uuid || !UUID.test(uuid)) return response(409);
                const t = now();
                const ticket = Array.from(crypto.getRandomValues(new Uint8Array(32)),
                    byte => byte.toString(16).padStart(2, "0")).join("");
                const issued = await db.prepare(ISSUANCE_SQL)
                    .bind(await hashTicket(ticket), t + TTL, user.id, user.token_hash, t, nick, uuid).first();
                return issued ? response(200, {ticket, minecraftNick: nick, profileUuid: uuid, expiresAt: t + TTL}) : response(401);
            } catch { return response(503); }
        },
        async join(request) {
            if (!enabled) return response(503);
            try {
                const input = await readJoin(request);
                if (!input || typeof input.accessToken !== "string" || !TICKET.test(input.accessToken)
                    || typeof input.selectedProfile !== "string" || !UUID.test(input.selectedProfile)
                    || typeof input.serverId !== "string" || !CHALLENGE.test(input.serverId)) return response(400);
                const joined = await execute(bindSql, {ticket_hash: await hashTicket(input.accessToken),
                    profile_uuid: input.selectedProfile, challenge: input.serverId, now: now()});
                return response(joined ? 204 : 403);
            } catch { return response(503); }
        },
        async hasJoined(request) {
            if (!enabled) return response(503);
            try {
                if (!await authenticateVerifier(request)) return response(403);
                const query = new URL(request.url).searchParams;
                const nick = query.get("username");
                const challenge = query.get("serverId");
                if (!nick || !NICK.test(nick) || !challenge || !CHALLENGE.test(challenge)
                    || query.getAll("username").length !== 1 || query.getAll("serverId").length !== 1
                    || query.has("ip")) return response(400);
                const entry = await execute(consumeSql, {minecraft_nick: nick, challenge, now: now()});
                return entry ? response(200, {id: entry.profile_uuid, name: entry.minecraft_nick, properties: []}) : response(204);
            } catch { return response(503); }
        },
    };
}
