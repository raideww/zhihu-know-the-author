// Cloudflare Worker wrapper for handler.js. Not deployable on its own:
// proxy/build-worker.sh prepends deepseek.js and handler.js into one file (proxy/dist/worker.js)
// that can be pasted into the Cloudflare dashboard editor.
/* global KTA_PROXY, KTA_DS */

export default {
  async fetch(request, env) {
    const headers = {};
    request.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
    const body = request.method === "POST" ? await request.text() : "";
    const r = await KTA_PROXY.handle({ method: request.method, headers, body }, env, KTA_DS);
    return new Response(JSON.stringify(r.body), {
      status: r.status,
      headers: { "Content-Type": "application/json; charset=utf-8" }
    });
  }
};
