"""Publish one tiny RC test-world revision through the real staging workflow."""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
import tempfile
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "launcher"))
from remote_publishing import ControlPlaneClient, RemoteReviewRepository, RemoteSubmissionRepository

BASE = "https://nexusmc-control-plane-staging.robloxksergg.workers.dev"
STATE = ROOT / "website_NexusMC/.staging-e2e/rc-world.json"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("version", choices=("1.0.0-test.1", "1.0.0-test.2", "1.0.0-test.3"))
    args = parser.parse_args()
    identities = {x["role"]: x for x in json.loads((ROOT / "website_NexusMC/.staging-e2e/identities.json").read_text())}
    state = json.loads(STATE.read_text()) if STATE.is_file() else {"projectId": str(uuid.uuid4()), "slug": "nexus-rc-test-world"}
    STATE.write_text(json.dumps(state), encoding="utf-8")
    client = lambda role: ControlPlaneClient(BASE, lambda: identities[role]["token"], timeout=120)
    creator = RemoteSubmissionRepository(client("creator"), ROOT / "website_NexusMC/.staging-e2e/rc-recovery.json")
    reviewer, admin = RemoteReviewRepository(client("reviewer")), RemoteReviewRepository(client("admin"))
    manifest_kind = "SERVER" if args.version.endswith(".1") else "ICON"
    metadata = {"projectId": state["projectId"], "slug": state["slug"], "title": "NEXUS RC TEST WORLD",
                "version": args.version, "minecraft": "1.21.1", "loader": "neoforge",
                "loaderVersion": "21.1.248", "category": "TEST", "visibility": "private",
                "manifestKind": manifest_kind}
    created = creator.create(metadata)
    sid = created["submissionId"]
    base_url = f"{BASE}/api/v1/artifacts/{sid}"
    temporary = Path(tempfile.mkdtemp(prefix="nexus-rc-publish-"))
    marker = temporary / "marker.txt"
    marker.write_text(f"NEXUS RC TEST WORLD\nVERSION={args.version}\n", encoding="utf-8")
    uploads = [("CLIENT", marker, "nexus-rc-version.txt", "other")]
    if not args.version.endswith(".1"):
        config = temporary / "config.txt"
        config.write_text(f"NEXUS RC managed config\nVERSION={args.version}\n", encoding="utf-8")
        uploads.append(("SERVER", config, "config/nexus-rc-v2.txt", "config"))
    manifest_files = []
    for kind, path, target, file_type in uploads:
        creator.upload(sid, kind, path)
        manifest_files.append({"id": target, "name": Path(target).name, "version": args.version,
                               "path": target, "url": f"{base_url}/{kind}", "size": path.stat().st_size,
                               "sha256": hashlib.sha256(path.read_bytes()).hexdigest(), "required": True,
                               "mode": "required", "type": file_type})
    manifest = temporary / "manifest.json"
    manifest.write_text(json.dumps({"schemaVersion": 2, "version": args.version,
        "displayName": "NEXUS RC TEST WORLD", "minecraft": "1.21.1", "loader": "neoforge",
        "loaderVersion": "21.1.248", "visibility": "private", "files": manifest_files}, separators=(",", ":")), encoding="utf-8")
    creator.upload(sid, manifest_kind, manifest)
    creator.finalize(sid)
    row = next(item for item in reviewer.inbox() if item["id"] == sid)
    reviewer.decide(sid, "approve", row["version"])
    published = admin.publish_staging(sid)
    state.setdefault("revisions", {})[args.version] = {"submissionId": sid, "manifestKind": manifest_kind,
        "manifestUrl": f"{base_url}/{manifest_kind}"}
    STATE.write_text(json.dumps(state, indent=2), encoding="utf-8")
    print(json.dumps({"version": args.version, "projectId": state["projectId"], "submissionId": sid,
                      "manifestUrl": f"{base_url}/{manifest_kind}", "catalogueSequence": published["catalogueSequence"]}))


if __name__ == "__main__":
    main()
