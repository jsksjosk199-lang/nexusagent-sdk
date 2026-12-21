"""Free NEXUS preview. Use non-sensitive examples."""
import json
from http.client import HTTPSConnection

def _post(path, data):
    conn = HTTPSConnection("www.nexusagent.link", timeout=10)
    try:
        conn.request("POST", "/v1/" + path, json.dumps(data, ensure_ascii=False).encode(), {"Content-Type": "application/json"})
        res = conn.getresponse()
        if res.status != 200:
            raise RuntimeError(f"NEXUS HTTP {res.status}")
        return json.loads(res.read())
    finally:
        conn.close()

def plan(objective):
    return _post("plan", {"objective": objective})

def clean(text):
    return _post("clean", {"text": text})
