// Proxy logic, wrapped for Alibaba Cloud FC by proxy/index.js.
// The DeepSeek key stays on the server; the extension sends only the author payload.
// Not a general relay: the system prompt, model and limits are fixed here.
//
// env:  DEEPSEEK_KEY (required), KTA_TOKEN (required), DEEPSEEK_MODEL, DAILY_LIMIT (default 300)
// Request:  POST /  {"payload": {...}, "reasoning"?: "low"|"medium"}   header X-KTA-Token: <KTA_TOKEN>
//           POST /  {"task": "translate", "ai": {type, why, signals}}  (demo tools: English for a verdict)
//           POST /  {"task": "summarize", "question": "...", "items": [{id, type, text}]}  (question bar summary)
// Response: {"ok": true, "result": {...}} or {"ok": false, "error": "..."}

const KTA_PROXY = (() => {
  const MAX_BODY = 64 * 1024;
  let day = "", used = 0; // per instance / isolate, so only a rough cap

  function sameSecret(a, b) {
    a = String(a || ""); b = String(b || "");
    if (!a || a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  }

  function overLimit(env) {
    const today = new Date().toISOString().slice(0, 10);
    if (today !== day) { day = today; used = 0; }
    return used >= Number(env.DAILY_LIMIT || 300);
  }

  /** req: { method, headers (lower-case keys), body (string) } -> { status, body (object) } */
  async function handle(req, env, DS) {
    const out = (status, body) => ({ status, body });
    // Secrets pasted into a console often carry a trailing newline or space (pbcopy < file keeps the newline).
    env = { ...env, DEEPSEEK_KEY: String(env.DEEPSEEK_KEY || "").trim(), KTA_TOKEN: String(env.KTA_TOKEN || "").trim() };
    if (req.method === "GET") return out(200, { ok: true, service: "know-the-author" });
    if (req.method !== "POST") return out(405, { ok: false, error: "method" });
    if (!env.DEEPSEEK_KEY || !env.KTA_TOKEN) return out(500, { ok: false, error: "not_configured" });
    if (!sameSecret(req.headers["x-kta-token"], env.KTA_TOKEN)) return out(401, { ok: false, error: "token" });

    const body = req.body || "";
    if (body.length > MAX_BODY) return out(413, { ok: false, error: "too_large" });
    let req2;
    try { req2 = JSON.parse(body) || {}; } catch { return out(400, { ok: false, error: "bad_json" }); }
    const model = env.DEEPSEEK_MODEL || DS.DEFAULT_MODEL;

    // Second fixed task for the demo tools: translate a recorded verdict's why / signals to English.
    // Short strings only, fixed prompt: still not a general relay.
    if (req2.task === "translate") {
      const ai = req2.ai;
      const okStr = (s) => typeof s === "string" && s.length <= 200;
      if (!ai || !okStr(ai.why) || !Array.isArray(ai.signals) || ai.signals.length > 4 || !ai.signals.every(okStr)) {
        return out(400, { ok: false, error: "bad_payload" });
      }
      if (overLimit(env)) return out(429, { ok: false, error: "limit" });
      used++;
      try {
        return out(200, { ok: true, result: await DS.translateVerdict({ type: String(ai.type || ""), why: ai.why, signals: ai.signals }, env.DEEPSEEK_KEY, model) });
      } catch (e) {
        console.error("deepseek translate", e && e.message);
        return out(502, { ok: false, error: (e && e.code) || "deepseek" });
      }
    }

    // Third fixed task: the question bar's summary of what each group of authors says (fixed prompt in
    // deepseek.js). Up to 50 answer starts of 600 chars; types other than the four are dropped there.
    if (req2.task === "summarize") {
      const items = req2.items;
      const okId = (id) => id == null || (typeof id === "string" && id.length <= 40) || Number.isFinite(id);
      const okItem = (it) => it && typeof it === "object" && typeof it.type === "string" && it.type.length <= 10 &&
        typeof it.text === "string" && it.text.length <= 600 && okId(it.id);
      if (!Array.isArray(items) || !items.length || items.length > 50 || !items.every(okItem) ||
          (req2.question != null && (typeof req2.question !== "string" || req2.question.length > 200))) {
        return out(400, { ok: false, error: "bad_payload" });
      }
      if (overLimit(env)) return out(429, { ok: false, error: "limit" });
      used++;
      try {
        return out(200, { ok: true, result: await DS.summarize(req2.question || "", items, env.DEEPSEEK_KEY, model) });
      } catch (e) {
        console.error("deepseek summarize", e && e.message);
        const code = (e && e.code) || (e && e.name === "AbortError" ? "dstimeout" : "deepseek");
        return out(502, { ok: false, error: code });
      }
    }

    const payload = req2.payload;
    if (!payload || typeof payload !== "object" || !payload.author) return out(400, { ok: false, error: "bad_payload" });
    // Optional, for prompt evaluation; the extension never sends it. "high" is not offered (cost, latency).
    const reasoningEffort = ["low", "medium"].includes(req2.reasoning) ? req2.reasoning : "low";

    if (overLimit(env)) return out(429, { ok: false, error: "limit" });
    used++;
    try {
      const raw = await DS.ask(payload, env.DEEPSEEK_KEY, model, { reasoningEffort });
      return out(200, { ok: true, result: DS.normalize(raw) });
    } catch (e) {
      console.error("deepseek", e && e.message);
      // dskey / dsbusy / dstimeout let the card say what went wrong; anything else stays "deepseek"
      const code = (e && e.code) || (e && e.name === "AbortError" ? "dstimeout" : "deepseek");
      return out(502, { ok: false, error: code });
    }
  }

  return { handle };
})();

if (typeof module !== "undefined") module.exports = KTA_PROXY;
