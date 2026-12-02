import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createStagingEndpoint} from "./staging-endpoint.mjs";

const token = "a".repeat(64);
const db = {prepare() { throw Error("D1 unavailable"); }};
const env = {
    NEXUS_ENVIRONMENT: "staging", DB: db,
    GEARMORPH_STAGING_ACCOUNT_IDS: "11111111-1111-4111-8111-111111111111,22222222-2222-4222-8222-222222222222",
    GEARMORPH_VERIFIER_SHA256: createHash("sha256").update(token).digest("hex"),
};
const run = createStagingEndpoint({authenticateLauncher: () => null, hashTicket: () => "", bindSql: "SELECT 1", consumeSql: "SELECT 1"});
const root = "https://staging.invalid/api/gearmorph-staging";
const verify = value => new Request(root + "/sessionserver/session/minecraft/hasJoined?username=Server&serverId=aa", {
    headers: value ? {Authorization: "Bearer " + value} : {},
});
assert.equal(await run(new Request("https://staging.invalid/profile"), env), undefined);
assert.equal((await run(verify(token), {...env, NEXUS_ENVIRONMENT:"production"})).status, 404);
assert.equal((await run(verify(token), {...env, GEARMORPH_VERIFIER_SHA256:undefined})).status, 503);
assert.equal((await run(verify(), env)).status, 403);
assert.equal((await run(verify("b".repeat(64)), env)).status, 403);
assert.equal((await run(verify(token), env)).status, 503);
assert.equal((await run(new Request(root + "/ticket", {method:"POST"}), env)).status, 401);
assert.equal((await run(new Request(root + "/ticket"), env)).status, 404);
console.log("PASS: 8 staging endpoint assertions");
