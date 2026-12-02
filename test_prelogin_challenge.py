import sqlite3
from pathlib import Path

root = Path(__file__).parent
db = sqlite3.connect(":memory:")
def sql(name):
    return (root / name).read_text(encoding="utf-8-sig")

db.executescript("""
CREATE TABLE users(id TEXT PRIMARY KEY, status TEXT, minecraft_nick TEXT, minecraft_uuid TEXT);
CREATE TABLE launcher_sessions(user_id TEXT, token_hash TEXT, expires_at INTEGER);
INSERT INTO users VALUES ('a','active','Server','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'),
 ('b','active','StarFox','bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'), ('c','active','Other','cccccccccccccccccccccccccccccccc');
INSERT INTO launcher_sessions VALUES ('a','sa',100),('b','sb',100),('c','sc',100);
""")
for migration in ("gearmorph-login-tickets.sql", "prelogin-challenge.sql"):
    db.executescript(sql(migration))
db.executemany("""INSERT INTO gearmorph_login_tickets
(ticket_hash,user_id,issuer_session_hash,minecraft_nick,expires_at,profile_uuid) VALUES (?,?,?,?,?,?)""", [
    ("ta","a","sa","Server",50,"a"*32), ("tb","b","sb","StarFox",50,"b"*32),
    ("tc","c","sc","Other",50,"c"*32), ("expired","a","sa","Server",25,"a"*32),
    ("wrong","a","sb","Server",50,"a"*32),
])

def bind(ticket, profile, challenge):
    return db.execute(sql("bind-join.sql"), dict(ticket_hash=ticket, profile_uuid=profile,
        challenge=challenge, now=25, allowed_account_a="a", allowed_account_b="b")).fetchone()

def consume(nick, challenge):
    return db.execute(sql("consume-join.sql"), dict(minecraft_nick=nick, challenge=challenge,
        now=25, allowed_account_a="a", allowed_account_b="b")).fetchone()

assert consume("Server", "one") is None
assert bind("ta", "b"*32, "one") is None
assert bind("wrong", "a"*32, "one") is None
assert bind("expired", "a"*32, "one") is None
assert bind("tc", "c"*32, "one") is None
assert bind("ta", "a"*32, "one") == ("a"*32,)
assert bind("ta", "a"*32, "different") is None
assert bind("tb", "b"*32, "one") is None
assert consume("StarFox", "one") is None
assert consume("Server", "one") == ("a"*32, "Server")
assert consume("Server", "one") is None
assert bind("tb", "b"*32, "two") == ("b"*32,)
assert consume("StarFox", "two") == ("b"*32, "StarFox")
print("PASS: 13 pre-login handshake storage assertions")
