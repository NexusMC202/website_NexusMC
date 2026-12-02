"""Staging-only launch inputs for the managed GearMorph instance."""
import hashlib
import re
import time
from pathlib import Path
from urllib.parse import urlsplit


def prepare_gearmorph_launch(*, environment, api_root, expected_origin, jar, jar_sha256, issue_ticket,
                             expected_nick, now_ms=None):
    """Return Java arguments and a fresh Minecraft session. Never persist the result."""
    if environment != "staging" or not re.fullmatch(r"[a-f0-9]{64}", jar_sha256):
        raise PermissionError("Вход GearMorph доступен только в тестовой среде.")
    origin = urlsplit(api_root)
    if (origin.scheme != "https" or origin.netloc != expected_origin or origin.username
            or origin.password or origin.path != "/api/gearmorph-staging"
            or origin.query or origin.fragment):
        raise PermissionError("Адрес тестовой авторизации GearMorph не прошёл проверку.")
    agent = Path(jar).resolve(strict=True)
    with agent.open("rb") as source:
        if hashlib.file_digest(source, "sha256").hexdigest() != jar_sha256:
            raise PermissionError("Компонент входа GearMorph не прошёл проверку целостности.")
    try:
        issued = issue_ticket()
        token = issued["ticket"]
        uuid = issued["profileUuid"]
        nick = issued["minecraftNick"]
        expires_at = issued["expiresAt"]
        now = now_ms() if now_ms else time.time_ns() // 1_000_000
        if (nick != expected_nick or not re.fullmatch(r"[A-Za-z0-9_]{3,16}", nick)
                or not re.fullmatch(r"[a-f0-9]{64}", token) or not re.fullmatch(r"[a-f0-9]{32}", uuid)
                or type(expires_at) is not int or not 5_000 <= expires_at - now <= 125_000):
            raise ValueError("Invalid or expired session")
    except Exception:
        raise PermissionError("Не удалось подтвердить вход на GearMorph. Повторите запуск из лаунчера.") from None
    return [f"-javaagent:{agent}={api_root}"], (nick, uuid, token)
