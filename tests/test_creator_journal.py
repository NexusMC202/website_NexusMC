import ast
import contextlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("journal", ROOT / "control-plane/creator_operation_journal.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

@contextlib.contextmanager
def local_lock(_root):
    yield

class JournalTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / "fixture.operations"
        self.identity = ("alice", "a" * 64)
        self.calls = 0
        self.journal = self.make()

    def writer(self, path, value):
        path.write_text(json.dumps(value), encoding="utf8")

    def make(self):
        return m.CreatorOperationJournal(self.path, lambda: self.identity, self.writer, local_lock)

    def send(self, payload, headers):
        self.calls += 1
        saved = json.loads(self.path.read_text(encoding="utf8"))["operations"][headers["Idempotency-Key"]]
        self.assertEqual(saved["state"], "SENDING")
        self.assertEqual(json.loads(saved["payload"]), payload)
        return {"submissionId": "fixture-created"}

    def execute(self, key="fixture-operation", payload=None, send=None):
        return self.journal.execute("create", "account", key, payload or {"expectedRevision": 0, "title": "Fixture"}, send or self.send)

    def test_persist_before_send_and_restart_identity(self):
        self.execute()
        old = json.loads(self.path.read_text(encoding="utf8"))
        self.journal = self.make()
        with self.assertRaisesRegex(m.JournalError, "STATUS_RECOVERY_REQUIRED"):
            self.execute()
        self.assertEqual(self.calls, 1)
        self.assertEqual(json.loads(self.path.read_text(encoding="utf8")), old)
        result = self.journal.recover("fixture-operation", lambda *args: {"state": "CONFIRMED", "status": 201, "result": {"submissionId": "fixture-created"}})
        self.assertEqual(result["submissionId"], "fixture-created")

    def test_timeout_is_unknown_and_never_new_key(self):
        def timeout(*_args):
            self.calls += 1
            raise TimeoutError()
        with self.assertRaises(TimeoutError):
            self.execute(send=timeout)
        self.assertEqual(self.journal.load()["operations"]["fixture-operation"]["state"], "UNKNOWN")
        with self.assertRaises(m.JournalError):
            self.make().execute("create", "account", "fixture-operation", {"expectedRevision": 0, "title": "Fixture"}, self.send)
        self.assertEqual(self.calls, 1)
        with self.assertRaisesRegex(m.JournalError, "STATUS_RECOVERY_REQUIRED"):
            self.journal.recover("fixture-operation", lambda *_: {"state": "UNKNOWN"})

    def test_payload_and_account_and_session_conflicts(self):
        self.execute()
        with self.assertRaisesRegex(m.JournalError, "BINDING_CONFLICT"):
            self.execute(payload={"expectedRevision": 1})
        for identity in [("bob", "b" * 64), ("alice", "b" * 64)]:
            self.identity = identity
            with self.assertRaisesRegex(m.JournalError, "BINDING_CONFLICT"):
                self.execute()
            with self.assertRaisesRegex(m.JournalError, "BINDING_CONFLICT"):
                self.journal.recover("fixture-operation", lambda *_: self.fail("foreign query"))
        self.assertEqual(self.calls, 1)

    def test_corruption_and_secret_fields_fail_closed(self):
        self.path.write_text("{broken", encoding="utf8")
        with self.assertRaisesRegex(m.JournalError, "CORRUPT"):
            self.execute()
        self.assertEqual(self.calls, 0)
        with self.assertRaisesRegex(m.JournalError, "UNSAFE"):
            m.canonical({"nested": {"bearerToken": "fixture-only"}})

    def test_http_states_and_no_rebase(self):
        for status, state in [(409, "CONFLICT"), (428, "PRECONDITION"), (410, "EXPIRED")]:
            class Error(Exception):
                http_status = status
                code = "FIXTURE_ERROR"
            def fail(*_):
                raise Error()
            key = "fixture-status-" + str(status)
            with self.assertRaises(Error):
                self.execute(key=key, send=fail)
            row = self.journal.load()["operations"][key]
            self.assertEqual(row["state"], state)
            self.assertEqual(row["version"], 0)
            with self.assertRaises(m.JournalError):
                self.execute(key=key)
        self.assertEqual(self.calls, 0)

    def test_switch_during_send_keeps_old_operation(self):
        def switch(payload, headers):
            result = self.send(payload, headers)
            self.identity = ("bob", "b" * 64)
            return result
        with self.assertRaisesRegex(m.JournalError, "ACCOUNT_CHANGED"):
            self.execute(send=switch)
        self.assertEqual(self.journal.load()["operations"]["fixture-operation"]["account"], "alice")

    def test_real_transport_session_guard_prevents_account_switch_dispatch(self):
        import hashlib
        import urllib.request
        import urllib.error
        import urllib.parse
        import uuid
        source = Path("D:/nexus2/launcher-next/remote_publishing.py").read_text(encoding="utf8")
        classes = [x for x in ast.parse(source).body if isinstance(x, ast.ClassDef) and x.name in {"RemotePublishingError", "ControlPlaneClient"}]
        sent = []
        class Reply:
            def __enter__(self): return self
            def __exit__(self, *_): pass
        def opener(request, **_):
            self.assertNotIn("X-local-session-binding", dict(request.header_items()))
            sent.append(request)
            return Reply()
        ns = dict(urllib=urllib, hashlib=hashlib, uuid=uuid, json=json, origin=lambda _: None, open_https=opener, read_limited=lambda *_: b'{"submissionId":"fixture-created"}', MAX_RESPONSE=1024)
        exec(compile(ast.Module(body=classes, type_ignores=[]), "fixture-consumer", "exec"), ns)
        fixture_token = "fixture-not-a-real-credential"
        client = ns["ControlPlaneClient"]("https://fixture.invalid", lambda: fixture_token)
        with self.assertRaises(ns["RemotePublishingError"]):
            client.request("/fixture", headers={"X-Local-Session-Binding": hashlib.sha256(b"previous-fixture-session").hexdigest()})
        self.assertEqual(sent, [])
        with self.assertRaises(ns["RemotePublishingError"]):
            client.request("/fixture", headers={"Authorization": "fixture-override"})
        self.assertEqual(sent, [])
        client.request("/fixture", headers={"X-Local-Session-Binding": hashlib.sha256(fixture_token.encode()).hexdigest()})
        self.assertEqual(len(sent), 1)

    def test_real_consumer_class_uses_journal_and_closes_multipart(self):
        for path in [Path("D:/nexus2/launcher-next/remote_publishing.py"), Path("D:/nexus-work/launcher/remote_publishing.py")]:
            self.assertEqual(path.with_name("creator_operation_journal.py").read_bytes(), (ROOT / "control-plane/creator_operation_journal.py").read_bytes())
            tree = ast.parse(path.read_text(encoding="utf8"))
            cls = next(x for x in tree.body if isinstance(x, ast.ClassDef) and x.name == "RemoteSubmissionRepository")
            ns = dict(Path=Path, ControlPlaneClient=object, CreatorOperationJournal=m.CreatorOperationJournal, JournalError=m.JournalError, atomic_json=self.writer, update_lock=local_lock)
            exec(compile(ast.Module(body=[cls], type_ignores=[]), str(path), "exec"), ns)
            outer = self
            class Client:
                def request(self, _path, **kwargs):
                    return outer.send(kwargs["payload"], kwargs["headers"])
            repo = ns["RemoteSubmissionRepository"](Client(), Path(self.temp.name) / path.parent.name, binding_provider=lambda: self.identity)
            # sender observes the consumer-specific journal rather than canonical fixture path
            self.path = repo.journal.path
            self.assertEqual(repo.create({"expectedRevision": 0}, "consumer-operation")["submissionId"], "fixture-created")
            with self.assertRaisesRegex(m.JournalError, "MULTIPART"):
                repo.upload("resource", "CLIENT", Path("unopened-fixture"))
            with self.assertRaises(m.JournalError):
                repo.finalize("resource")

if __name__ == "__main__":
    unittest.main()
