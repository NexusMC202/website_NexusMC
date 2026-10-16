"""Real staging session persistence/logout/login-again soak without printing tokens."""
from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "launcher"))
os.environ["NEXUS_ENVIRONMENT"] = "staging"

import nexus_account
from nexus_account import KEYRING_ACCOUNT, KEYRING_SERVICE, NexusAccountClient

BASE = "https://nexusmc-control-plane-staging.robloxksergg.workers.dev"


class MemoryKeyring:
    def __init__(self): self.values = {}
    def get_password(self, service, account): return self.values.get((service, account))
    def set_password(self, service, account, value): self.values[(service, account)] = value
    def delete_password(self, service, account): self.values.pop((service, account), None)


def rejected(token: str) -> bool:
    request = urllib.request.Request(BASE + "/api/launcher/profile", headers={
        "Authorization": "Bearer " + token, "User-Agent": "NEXUS-Launcher/1.0",
    })
    try:
        urllib.request.urlopen(request, timeout=20)
        return False
    except urllib.error.HTTPError as error:
        return error.code == 401


def main() -> None:
    identities = {row["role"]: row for row in json.loads(
        (ROOT / "website_NexusMC/.staging-e2e/identities.json").read_text(encoding="utf-8"))}
    keyring = MemoryKeyring()
    nexus_account.keyring = keyring
    player_token = identities["player"]["token"]
    keyring.set_password(KEYRING_SERVICE, KEYRING_ACCOUNT, player_token)
    first = NexusAccountClient(BASE).restore()
    second = NexusAccountClient(BASE).restore()
    assert first and second and first.minecraft_nick == second.minecraft_nick
    NexusAccountClient(BASE).logout()
    assert keyring.get_password(KEYRING_SERVICE, KEYRING_ACCOUNT) is None
    assert rejected(player_token)
    keyring.set_password(KEYRING_SERVICE, KEYRING_ACCOUNT, identities["creator"]["token"])
    logged_in_again = NexusAccountClient(BASE).restore()
    assert logged_in_again and logged_in_again.minecraft_nick != first.minecraft_nick
    result = {"initialSession": "PASS", "restartRestore": "PASS", "logoutLocal": "PASS",
              "logoutServerRevocation": "PASS", "loginAgain": "PASS"}
    output = ROOT / "website_NexusMC/.staging-e2e/rc1-session-result.json"
    output.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(json.dumps(result))


if __name__ == "__main__":
    main()
