"""Real HTTP staging workflow. Reads ephemeral identities and emits no bearer tokens."""
import hashlib, json, os, sys, tempfile, urllib.error, urllib.request, uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "launcher"))
from remote_publishing import (ControlPlaneClient, RemotePublishingError, RemoteReviewRepository,
                               RemoteSubmissionRepository, RemoteWorldCatalogueRepository)

BASE = "https://nexusmc-control-plane-staging.robloxksergg.workers.dev"
identities = {x["role"]:x for x in json.loads((ROOT/"website_NexusMC/.staging-e2e/identities.json").read_text())}
results=[]
def record(name, ok, detail=""): results.append({"name":name,"pass":bool(ok),"detail":str(detail)[:240]})
def client(role): return ControlPlaneClient(BASE, lambda: identities[role]["token"], timeout=120)

try:
    urllib.request.urlopen(BASE+"/api/v1/capabilities",timeout=20)
    record("no token rejected",False)
except urllib.error.HTTPError as e: record("no token rejected",e.code in {401,403},e.code)

creator, reviewer, admin = client("creator"), RemoteReviewRepository(client("reviewer")), RemoteReviewRepository(client("admin"))
caps=creator.request("/api/v1/capabilities"); record("creator capability from backend","submission:create" in caps.get("capabilities",[]))
try: client("player").request("/api/v1/review/submissions"); record("player review denied",False)
except RemotePublishingError as e: record("player review denied",e.code=="FORBIDDEN",e.code)
try: creator.request("/api/v1/review/submissions"); record("creator review denied",False)
except RemotePublishingError as e: record("creator review denied",e.code=="FORBIDDEN",e.code)

repo=RemoteSubmissionRepository(creator,ROOT/"website_NexusMC/.staging-e2e/recovery.json")
project_id=str(uuid.uuid4()); slug="pass8-"+project_id[:8]
first=repo.create({"projectId":project_id,"slug":slug,"title":"Pass 8 Network World","version":"1.0.0","minecraft":"1.21.1","loader":"neoforge","category":"TEST","visibility":"private"})
sid=first["submissionId"]; record("remote submission revision 1",first["revision"]==1,first)
try: client("player").request(f"/api/v1/submissions/{sid}"); record("submission IDOR denied",False)
except RemotePublishingError as e: record("submission IDOR denied",e.code=="FORBIDDEN",e.code)

artifact=ROOT/"website_NexusMC/.staging-e2e/pass8-artifact.bin"
artifact.write_bytes(os.urandom(20*1024*1024+123))
size=artifact.stat().st_size; sha=hashlib.sha256(artifact.read_bytes()).hexdigest()
session=creator.request(f"/api/v1/submissions/{sid}/uploads",method="POST",payload={"kind":"CLIENT","size":size,"sha256":sha},headers={"Idempotency-Key":str(uuid.uuid4())})
block=artifact.read_bytes()[:session["partSize"]]
try: creator.request(f"/api/v1/uploads/{session['uploadId']}/parts/1",method="PUT",data=block,headers={"Content-Type":"application/octet-stream","X-Part-Sha256":"0"*64}); record("bad chunk rejected",False)
except RemotePublishingError as e: record("bad chunk rejected",e.code=="PART_HASH_MISMATCH",e.code)
good=hashlib.sha256(block).hexdigest(); creator.request(f"/api/v1/uploads/{session['uploadId']}/parts/1",method="PUT",data=block,headers={"Content-Type":"application/octet-stream","X-Part-Sha256":good})
fingerprint=f"{sid}:CLIENT:{size}:{sha}"; repo._save_recovery({fingerprint:session})
uploaded=repo.upload(sid,"CLIENT",artifact); record("interrupted upload resumed",uploaded.get("sha256")==sha,uploaded)
final=repo.finalize(sid); record("revision 1 finalized",final.get("state")=="SUBMITTED",final)
inbox=reviewer.inbox(); row=next(x for x in inbox if x["id"]==sid)
changed=reviewer.decide(sid,"request_changes",row["version"],category="Presentation",message="Replace poster 16:9",target="poster")
record("real request changes",changed.get("state")=="CHANGES_REQUESTED",changed)

second=repo.create({"projectId":project_id,"slug":slug,"title":"Pass 8 Network World","version":"1.0.1","minecraft":"1.21.1","loader":"neoforge","category":"TEST","visibility":"private"})
record("remote revision increment",second["revision"]==2,second); sid2=second["submissionId"]
repo.upload(sid2,"CLIENT",artifact); repo.finalize(sid2); row=next(x for x in reviewer.inbox() if x["id"]==sid2)
approved=reviewer.decide(sid2,"approve",row["version"]); record("real approve",approved.get("state")=="APPROVED",approved)
try: reviewer.publish_staging(sid2); record("reviewer cannot publish",False)
except RemotePublishingError as e: record("reviewer cannot publish",e.code=="FORBIDDEN",e.code)
published=admin.publish_staging(sid2); record("admin staging publish",published.get("state")=="PUBLISHED",published)

trust=json.loads((ROOT/"launcher/assets/staging-control-plane.json").read_text())
catalogue=RemoteWorldCatalogueRepository(trust["catalogue"],trust["catalogueKeys"],ROOT/"website_NexusMC/.staging-e2e/highest.json",ROOT/"website_NexusMC/.staging-e2e/catalogue.json")
worlds=catalogue.list_worlds(); record("signed remote catalogue",any(x["id"]==project_id for x in worlds),len(worlds))
excepted=[x for x in results if not x["pass"]]
print(json.dumps({"passed":len(results)-len(excepted),"failed":len(excepted),"checks":results},indent=2))
sys.exit(1 if excepted else 0)
