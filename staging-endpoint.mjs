import {createGearMorphAuth} from "./gearmorph-prelogin.mjs";

const ROOT = "/api/gearmorph-staging";
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const SECRET = /^[a-f0-9]{64}$/;
const unavailable = () => new Response(null, {status: 503, headers: {"Cache-Control": "no-store"}});
const denied = () => new Response(null, {status: 404, headers: {"Cache-Control": "no-store"}});

async function sha256(value) {
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
    return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
}

function equalDigest(left, right) {
    let difference = 0;
    for (let index = 0; index < 64; index++) difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
    return difference === 0;
}

export function createStagingEndpoint({authenticateLauncher, hashTicket, bindSql, consumeSql}) {
    return async (request, env) => {
        const {pathname} = new URL(request.url);
        if (!pathname.startsWith(ROOT + "/")) return undefined;
        if (env.NEXUS_ENVIRONMENT !== "staging") return denied();

        const accountIds = (env.GEARMORPH_STAGING_ACCOUNT_IDS ?? "").split(",").map(value => value.trim());
        const verifierDigest = env.GEARMORPH_VERIFIER_SHA256;
        if (!env.DB || accountIds.length !== 2 || !accountIds.every(id => UUID.test(id))
            || new Set(accountIds.map(id => id.toLowerCase())).size !== 2
            || typeof verifierDigest !== "string" || !SECRET.test(verifierDigest)) return unavailable();

        const auth = createGearMorphAuth({
            db: env.DB, allowedAccounts: accountIds, hashTicket, bindSql, consumeSql,
            authenticateLauncher: async input => {
                const gate = await authenticateLauncher(input, env);
                return gate && !(gate instanceof Response) ? gate : null;
            },
            async authenticateVerifier(input) {
                const token = input.headers.get("Authorization")?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
                return !!token && equalDigest(await sha256(token), verifierDigest);
            },
        });

        if (pathname === ROOT + "/ticket" && request.method === "POST") return auth.issue(request);
        if (pathname === ROOT + "/sessionserver/session/minecraft/join" && request.method === "POST") {
            return auth.join(request);
        }
        if (pathname === ROOT + "/sessionserver/session/minecraft/hasJoined" && request.method === "GET") {
            return auth.hasJoined(request);
        }
        return denied();
    };
}
