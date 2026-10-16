"""Run the private RC test world's real player acceptance stages on Windows."""
from __future__ import annotations

import argparse
import ctypes
import hashlib
import json
import os
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "launcher"))

from launcher_core import MinecraftLauncher
from remote_publishing import RemoteWorldCatalogueRepository
from updater import InstallState, ModpackUpdater
import build_channel

STATE = ROOT / "website_NexusMC/.staging-e2e/rc-world.json"
TRUST = ROOT / "launcher/assets/staging-control-plane.json"
JAVA = Path(r"C:\Program Files\Eclipse Adoptium\jdk-21.0.11.10-hotspot\bin\javaw.exe")


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def current_world() -> dict:
    trust = json.loads(TRUST.read_text(encoding="utf-8"))
    repository = RemoteWorldCatalogueRepository(
        trust["catalogue"],
        trust["catalogueKeys"],
        ROOT / "website_NexusMC/.staging-e2e/rc-highest.json",
        ROOT / "website_NexusMC/.staging-e2e/rc-catalogue.json",
    )
    project_id = json.loads(STATE.read_text(encoding="utf-8"))["projectId"]
    return next(world for world in repository.list_worlds() if world["id"] == project_id)


def close_windows(pid: int) -> int:
    count = 0
    callback_type = ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)

    @callback_type
    def callback(hwnd, _):
        nonlocal count
        owner = ctypes.c_ulong()
        ctypes.windll.user32.GetWindowThreadProcessId(hwnd, ctypes.byref(owner))
        if owner.value == pid and ctypes.windll.user32.IsWindowVisible(hwnd):
            ctypes.windll.user32.PostMessageW(hwnd, 0x0010, 0, 0)  # WM_CLOSE
            count += 1
        return True

    ctypes.windll.user32.EnumWindows(callback, 0)
    return count


def launch_to_menu(game_dir: Path, updater: ModpackUpdater, label: str) -> dict:
    log_path = game_dir / "logs/latest.log"
    log_path.unlink(missing_ok=True)
    launcher = MinecraftLauncher(game_dir, lambda message: print(message, flush=True))
    process = launcher.launch(
        "1.21.1", "NexusRCTest", 2048, loader="neoforge", loader_version="21.1.248",
        java_path=str(JAVA), java_required_major=21,
    )
    updater.mark_running(True)
    if updater.delivery_snapshot().state is not InstallState.RUNNING:
        raise AssertionError("Updater did not enter RUNNING")
    deadline = time.monotonic() + 150
    loaded = False
    fatal = ""
    while time.monotonic() < deadline and process.poll() is None:
        text = log_path.read_text(encoding="utf-8", errors="replace") if log_path.is_file() else ""
        if "/FATAL]" in text or "Reported exception thrown" in text:
            fatal = text[-4000:]
            break
        if "Loaded 0 entity animations" in text and "NeoForge mod loading, version 21.1.248" in text:
            loaded = True
            break
        time.sleep(1)
    if not loaded:
        if process.poll() is None:
            close_windows(process.pid)
            process.wait(timeout=30)
        updater.mark_running(False)
        raise AssertionError(f"{label}: main menu was not reached; fatal={fatal!r}; code={process.poll()}")
    windows = close_windows(process.pid)
    if not windows:
        raise AssertionError(f"{label}: no visible Minecraft window for graceful close")
    code = process.wait(timeout=30)
    updater.mark_running(False)
    if updater.delivery_snapshot().state is not InstallState.READY:
        raise AssertionError("Updater did not return to READY")
    return {"label": label, "pid": process.pid, "exitCode": code, "gracefulWindows": windows,
            "mainMenu": True, "stateFlow": ["RUNNING", "READY"]}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("stage", choices=("v2-repair", "v3-rollback"))
    args = parser.parse_args()
    os.environ["NEXUS_ENVIRONMENT"] = "staging"
    build_channel.STAGING_BUILD = True
    state = json.loads(STATE.read_text(encoding="utf-8"))
    game_dir = Path(state["playerDir"])
    updater = ModpackUpdater(game_dir, instance_id=state["projectId"])
    world = current_world()
    manifest_url = world["delivery"]["manifestUrl"]
    results: dict = {"stage": args.stage, "catalogueSequence": json.loads(
        (ROOT / "website_NexusMC/.staging-e2e/rc-highest.json").read_text())["sequence"]}

    if args.stage == "v2-repair":
        if world["metadata"]["version"] != "1.0.0-test.2":
            raise AssertionError("Signed catalogue does not point to V2")
        results["detectedUpdate"] = bool(state.get("v2UpdateDetected")) or updater.installed_version == "1.0.0-test.1"
        events: list[str] = []
        updater.event_callback = lambda event: events.append(event.phase)
        updater.update_if_needed(manifest_url)
        marker = game_dir / "nexus-rc-version.txt"
        config = game_dir / "config/nexus-rc-v2.txt"
        assert marker.read_text(encoding="utf-8") == "NEXUS RC TEST WORLD\nVERSION=1.0.0-test.2\n"
        assert config.read_text(encoding="utf-8") == "NEXUS RC managed config\nVERSION=1.0.0-test.2\n"
        results["updateEvents"] = events
        results["updatePlay"] = launch_to_menu(game_dir, updater, "V2 after update")

        save = game_dir / "saves/RC-Test-Save/nexus-preserve.bin"
        screenshot = game_dir / "screenshots/rc-test.png"
        save.parent.mkdir(parents=True, exist_ok=True)
        screenshot.parent.mkdir(parents=True, exist_ok=True)
        (save.parent / "level.dat").unlink(missing_ok=True)
        save.write_bytes(b"NEXUS-RC-SAVE-PRESERVE")
        screenshot.write_bytes(b"NEXUS-RC-SCREENSHOT-PRESERVE")
        preserved = {"save": digest(save), "screenshot": digest(screenshot)}
        marker.write_text("CORRUPTED\n", encoding="utf-8")
        config.unlink()
        results["auditBeforeRepair"] = updater.audit_managed_files()
        repair = updater.repair(manifest_url)
        assert marker.read_text(encoding="utf-8") == "NEXUS RC TEST WORLD\nVERSION=1.0.0-test.2\n"
        assert config.read_text(encoding="utf-8") == "NEXUS RC managed config\nVERSION=1.0.0-test.2\n"
        assert preserved == {"save": digest(save), "screenshot": digest(screenshot)}
        results["repair"] = {"checked": repair.checked, "repaired": repair.repaired,
                             "downloaded": repair.downloaded, "preserved": True}
        results["repairPlay"] = launch_to_menu(game_dir, updater, "V2 after repair")
    else:
        if world["metadata"]["version"] != "1.0.0-test.3":
            raise AssertionError("Signed catalogue does not point to V3")
        import updater as updater_module
        # Reset the fixture to its known-good V2 before injecting the V3 APPLY failure.
        v2_url = state["revisions"]["1.0.0-test.2"]["manifestUrl"]
        updater.update_if_needed(v2_url, force=True)
        assert updater.installed_version == "1.0.0-test.2"
        original = updater_module.replace_file
        replacements = 0

        def fail_after_first_replace(source, target) -> None:
            nonlocal replacements
            original(source, target)
            replacements += 1
            if replacements == 1:
                raise RuntimeError("RC deterministic APPLY failure")

        updater_module.replace_file = fail_after_first_replace
        try:
            try:
                updater.update_if_needed(manifest_url)
                raise AssertionError("Injected V3 update unexpectedly succeeded")
            except RuntimeError as error:
                if str(error) != "RC deterministic APPLY failure":
                    raise
        finally:
            updater_module.replace_file = original
        recovered = ModpackUpdater(game_dir, instance_id=state["projectId"])
        marker = game_dir / "nexus-rc-version.txt"
        config = game_dir / "config/nexus-rc-v2.txt"
        assert recovered.installed_version == "1.0.0-test.2"
        assert "1.0.0-test.2" in marker.read_text(encoding="utf-8")
        assert "1.0.0-test.2" in config.read_text(encoding="utf-8")
        results["rollback"] = {"failurePhase": "APPLY", "restoredVersion": recovered.installed_version,
                               "mutationsBeforeFailure": replacements}
        results["rollbackPlay"] = launch_to_menu(game_dir, recovered, "V2 after V3 rollback")

    output = ROOT / f"website_NexusMC/.staging-e2e/rc-{args.stage}-result.json"
    output.write_text(json.dumps(results, indent=2), encoding="utf-8")
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
