"""Local bridge for end-to-end tests without installing the extension.

Zhihu's CSP blocks fetch/form requests from zhihu.com to localhost, so a
logged-in zhihu.com tab collects raw API data and then navigates to
http://127.0.0.1:8765/recv#<url-encoded JSON array>. The /recv page reads the
fragment (never sent over the network) and POSTs it back to this server.

Run: python3 test/bridge.py <out_dir>
  GET  /recv              -> receiver page
  POST /save              -> body: [{token, profile, history}, ...];
                             writes <out_dir>/<token>.raw.json
Then: DEEPSEEK_API_KEY=... node test/e2e.js <out_dir> [expected.json]
"""
import json
import os
import re
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "payloads")
os.makedirs(OUT, exist_ok=True)

RECV = b"""<!doctype html><meta charset="utf-8"><title>kta bridge</title><pre id=o>...</pre><script>
// "#gz:<base64 gzip JSON>" for big batches, else "#<url-encoded JSON>"
const h = location.hash.slice(1);
const load = h.startsWith("gz:")
  ? new Response(new Blob([Uint8Array.from(atob(h.slice(3)), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream("gzip"))).text()
  : Promise.resolve(decodeURIComponent(h) || "[]");
load.then(t => fetch("/save", {method: "POST", body: t}))
  .then(r => r.text()).then(t => { document.getElementById("o").textContent = t; history.replaceState(null, "", "/recv"); });
</script>"""


class H(BaseHTTPRequestHandler):
    def send(self, code, body, ctype="text/plain; charset=utf-8"):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.split("#")[0] == "/recv":
            return self.send(200, RECV, "text/html; charset=utf-8")
        self.send(404, b"not found")

    def do_POST(self):
        if self.path != "/save":
            return self.send(404, b"not found")
        items = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
        saved = []
        for it in items:
            token = re.sub(r"[^A-Za-z0-9_.-]", "_", str(it.get("token", "")))
            if not token:
                continue
            with open(os.path.join(OUT, token + ".raw.json"), "w", encoding="utf-8") as f:
                json.dump(it, f, ensure_ascii=False)
            saved.append(token)
        self.send(200, ("saved " + ", ".join(saved)).encode("utf-8"))


HTTPServer(("127.0.0.1", 8765), H).serve_forever()
