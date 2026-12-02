import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import assert from "node:assert/strict";
import {createGearMorphAuth} from "./gearmorph-prelogin.mjs";

const sql = name => readFileSync(new URL(name, import.meta.url), "utf8").replace(/^\uFEFF/, "");
const fixture = new DatabaseSync(":memory:");
fixture.exec(`
CREATE TABLE users(id TEXT PRIMARY KEY,status TEXT,minecraft_nick TEXT,minecraft_uuid TEXT);
CREATE TABLE launcher_sessions(user_id TEXT,token_hash TEXT,expires_at INTEGER);
INSERT INTO users VALUES ('a','active','Server','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'),
 ('b','active','StarFox','bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'),('c','active','Other','cccccccccccccccccccccccccccccccc');
INSERT INTO launcher_sessions VALUES ('a','sa',999999),('b','sb',999999),('c','sc',999999);
`);
fixture.exec(sql("gearmorph-login-tickets.sql"));
fixture.exec(sql("prelogin-challenge.sql"));
let unavailable = false;
let time = 10;
const auth = createGearMorphAuth({
    db: {prepare(query) {
        if (unavailable) throw Error("database unavailable");
        // node:sqlite does not bind numbered placeholders through positional arguments.
        const statement = fixture.prepare(query.replace(/\?\d+/g, "?"));
        return {bind: (...args) => ({first: () => statement.get(...args)})};
    }},
    allowedAccounts: ["a", "b"], now: () => time,
    authenticateLauncher(request) {
        const id = request.headers.get("x-test-issuer");
        if (!id) return null;
        return fixture.prepare("SELECT u.*,s.token_hash FROM users u JOIN launcher_sessions s ON s.user_id=u.id WHERE u.id=?").get(id);
    },
    authenticateVerifier: request => request.headers.get("x-test-verifier") === "fixture",
    hashTicket: ticket => createHash("sha256").update(ticket).digest("hex"),
    bindSql: sql("bind-join.sql"), consumeSql: sql("consume-join.sql"),
});
const endpoint = "https://localhost";
const issue = id => auth.issue(new Request(endpoint, {headers: id ? {"x-test-issuer": id} : {}}));
const join = (ticket, profile, challenge) => auth.join(new Request(endpoint, {method: "POST", body: JSON.stringify({
    accessToken: ticket, selectedProfile: profile, serverId: challenge,
})}));
const verify = (name, challenge, key = "fixture") => auth.hasJoined(new Request(
    endpoint + "/?username=" + name + "&serverId=" + challenge, {headers: {"x-test-verifier": key}}));
assert.equal((await issue()).status, 401);
assert.equal((await issue("c")).status, 403);
const a = await (await issue("a")).json();
const b = await (await issue("b")).json();
assert.equal((await verify("Server", "aa")).status, 204);
assert.equal((await join(a.ticket, b.profileUuid, "aa")).status, 403);
assert.equal((await join(a.ticket, a.profileUuid, "aa")).status, 204);
assert.equal((await verify("Server", "aa", "wrong")).status, 403);
assert.equal((await verify("StarFox", "aa")).status, 204);
assert.equal((await join(b.ticket, b.profileUuid, "aa")).status, 403);
assert.equal((await verify("Server", "aa")).status, 200);
assert.equal((await verify("Server", "aa")).status, 204);
assert.equal((await join(b.ticket, b.profileUuid, "bb")).status, 204);
unavailable = true;
assert.equal((await verify("StarFox", "bb")).status, 503);
unavailable = false;
const starFox = await verify("StarFox", "bb");
assert.equal(starFox.status, 200);
assert.deepEqual(await starFox.json(), {id: b.profileUuid, name: "StarFox", properties: []});
const expired = await (await issue("a")).json();
time = expired.expiresAt;
assert.equal((await join(expired.ticket, expired.profileUuid, "cc")).status, 403);
console.log("PASS: pre-login HTTP handlers and SQLite");
