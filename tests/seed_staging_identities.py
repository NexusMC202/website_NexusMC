"""Create ephemeral staging identities without printing bearer tokens."""
import hashlib, json, secrets, time, uuid
from pathlib import Path

root = Path(".staging-e2e")
root.mkdir(exist_ok=True)
now = int(time.time() * 1000)
identities, statements = [], []
for role in ("player", "creator", "reviewer", "admin"):
    user_id, token = str(uuid.uuid4()), secrets.token_hex(32)
    nickname = f"Nx{role[:3].title()}{user_id[:6]}"
    identities.append({"role": role, "userId": user_id, "token": token})
    statements.append(
        "INSERT INTO users(id,email,minecraft_nick,password_hash,password_salt,created_at,is_admin,is_technical_admin) "
        f"VALUES('{user_id}','{role}.{user_id[:8]}@staging.invalid','{nickname}','disabled','disabled',{now},{int(role == 'admin')},0);"
    )
    statements.append(
        "INSERT INTO launcher_sessions(token_hash,user_id,expires_at,created_at,last_used_at) "
        f"VALUES('{hashlib.sha256(token.encode()).hexdigest()}','{user_id}',{now + 86_400_000},{now},{now});"
    )
    statements.append(f"INSERT INTO control_plane_roles(user_id,role,created_at) VALUES('{user_id}','{role.upper()}',{now});")
(root / "identities.json").write_text(json.dumps(identities), encoding="utf-8")
(root / "seed.sql").write_text("\n".join(statements), encoding="utf-8")
