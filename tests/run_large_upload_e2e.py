"""Upload a real 512 MiB+ object through the deployed staging multipart API."""
import hashlib, json, sys, uuid
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]; sys.path.insert(0,str(ROOT/"launcher"))
from remote_publishing import ControlPlaneClient, RemoteSubmissionRepository
identities={x["role"]:x for x in json.loads((ROOT/"website_NexusMC/.staging-e2e/identities.json").read_text())}
client=ControlPlaneClient("https://nexusmc-control-plane-staging.robloxksergg.workers.dev",lambda:identities["creator"]["token"],timeout=180)
repo=RemoteSubmissionRepository(client,ROOT/"website_NexusMC/.staging-e2e/large-recovery.json")
artifact=ROOT/"website_NexusMC/.staging-e2e/large-520MiB.bin"
size=520*1024*1024
with artifact.open("wb") as stream: stream.truncate(size)
project=str(uuid.uuid4()); created=repo.create({"projectId":project,"slug":"large-"+project[:8],"title":"Pass 8 Large Upload","version":"1.0.0","minecraft":"1.21.1","loader":"neoforge","visibility":"private"})
last=[-1]
def progress(done,total):
    percent=done*100//total
    if percent//10!=last[0]: last[0]=percent//10; print(f"UPLOAD_PROGRESS={percent}%",flush=True)
result=repo.upload(created["submissionId"],"CLIENT",artifact,progress)
print(json.dumps({"pass":result.get("size")==size,"size":result.get("size"),"sha256":result.get("sha256"),"uploadId":result.get("uploadId")},indent=2))
sys.exit(0 if result.get("size")==size else 1)
