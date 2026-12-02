import sqlite3
from pathlib import Path

root = Path(__file__).parent
with sqlite3.connect(":memory:") as db:
    db.executescript("""
    CREATE TABLE users (id TEXT PRIMARY KEY, status TEXT, minecraft_nick TEXT);
    CREATE TABLE launcher_sessions (user_id TEXT, token_hash TEXT, expires_at INTEGER);
    INSERT INTO users VALUES ('a','active','Server'),('b','active','StarFox'),('c','active','Other');
    INSERT INTO launcher_sessions VALUES ('a','sa',100),('b','sb',100),('c','sc',100);
    """)
    db.executescript((root / "gearmorph-login-tickets.sql").read_text(encoding="utf-8-sig"))
    sql = (root / "consume-ticket.sql").read_text(encoding="utf-8-sig")

    def run(ticket_hash, nick):
        return db.execute(sql, dict(now=25, ticket_hash=ticket_hash, minecraft_nick=nick,
                                    allowed_account_a="a", allowed_account_b="b")).fetchall()

    db.executemany("INSERT INTO gearmorph_login_tickets VALUES (?,?,?,?,?,NULL)", [
        ("ta", "a", "sa", "Server", 50),
        ("tb", "b", "sb", "StarFox", 50),
        ("tc", "c", "sc", "Other", 50),
        ("expired", "a", "sa", "Server", 25),
        ("wrong-issuer", "a", "sb", "Server", 50),
    ])
    assert run("ta", "StarFox") == []
    assert run("ta", "server") == []
    assert run("ta", "Server") == [("a", "Server")]
    assert run("ta", "Server") == []
    assert run("tb", "StarFox") == [("b", "StarFox")]
    assert run("tc", "Other") == []
    assert run("expired", "Server") == []
    assert run("wrong-issuer", "Server") == []
    print("PASS: 8 SQLite assertions")
