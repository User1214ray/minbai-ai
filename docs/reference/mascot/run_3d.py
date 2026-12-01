"""Submit one image-to-3D job without putting the base64 image on the command line."""
import base64
import importlib.util
import json
import os
import sys
from pathlib import Path

SCRIPT = sys.argv[1]
IMAGE = sys.argv[2]
OUT = Path(sys.argv[3])

spec = importlib.util.spec_from_file_location("mm", SCRIPT)
mm = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mm)
mm._ensure_requests()
token = os.environ["WB_TOKEN"]
endpoint = mm._DEFAULT_ENDPOINT
cfg = mm._PROVIDER_MAP["3d"]

image_b64 = base64.b64encode(Path(IMAGE).read_bytes()).decode()
body = mm._build_3d_body(
    model="3.1", image_base64=image_b64, face_count=40000)

submit = mm._call_api(endpoint, cfg["provider"], cfg["service"], cfg["version"],
                      cfg["submit_action"], body, token)
job_id = submit.get("JobId")
OUT.write_text(json.dumps({"job_id": job_id, "submit": submit}, ensure_ascii=False), encoding="utf-8")
if not job_id:
    print(json.dumps(mm._format_output(submit), ensure_ascii=False))
    sys.exit(0)
print("job submitted", file=sys.stderr)
result = mm._poll_job(endpoint, cfg["provider"], cfg["service"], cfg["version"],
                      cfg["query_action"], job_id, token, 5, 540)
formatted = mm._format_output(result, job_id=job_id)
OUT.write_text(json.dumps(formatted, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps(formatted, ensure_ascii=False))
