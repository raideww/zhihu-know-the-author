// Run: node test/proxy.test.js
// Calls proxy/index.js with FC 3.0 HTTP trigger events; DeepSeek is mocked.
const assert = require("node:assert");

let sent = null;
global.fetch = async (url, opts) => {
  sent = { url, auth: opts.headers.Authorization, body: JSON.parse(opts.body) };
  return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ type: "商家或品牌", confidence: "high", why: "测试", signals: ["a"], why_en: "", signals_en: [], badge_fit: null }) } }] }) };
};
process.env.DEEPSEEK_KEY = "sk-test";
process.env.KTA_TOKEN = "secret\n"; // trailing newline, as pasted from pbcopy
process.env.DAILY_LIMIT = "2";
const { handler } = require("../proxy/index.js");

const ev = (method, body, token, b64) => Buffer.from(JSON.stringify({
  version: "v1", rawPath: "/", headers: token ? { "X-Kta-Token": token } : {},
  requestContext: { http: { method } },
  body: b64 ? Buffer.from(body).toString("base64") : body, isBase64Encoded: !!b64
}));
const call = async (...a) => { const r = await handler(ev(...a)); return { status: r.statusCode, ...JSON.parse(r.body) }; };
const good = JSON.stringify({ payload: { author: { url_token: "x" } } });

(async () => {
  assert.strictEqual((await call("GET")).status, 200);
  assert.strictEqual((await call("POST", good)).status, 401, "no token");
  assert.strictEqual((await call("POST", good, "wrong")).status, 401, "wrong token");
  assert.strictEqual((await call("POST", "{}", "secret")).status, 400, "no payload");
  assert.strictEqual((await call("POST", "x".repeat(70000), "secret")).status, 413);

  const r = await call("POST", good, "secret");
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(r.result, { type: "商家或品牌", confidence: "high", why: "测试", signals: ["a"], why_en: "", signals_en: [], badge_fit: null });
  assert.strictEqual(sent.url, "https://api.deepseek.com/chat/completions");
  assert.strictEqual(sent.auth, "Bearer sk-test");
  assert.strictEqual(sent.body.messages[0].role, "system", "prompt is set on the server");

  assert.strictEqual(sent.body.reasoning_effort, "low", "extension default");

  assert.strictEqual((await call("POST", good, "secret", true)).status, 200, "base64 body");
  assert.strictEqual((await call("POST", good, "secret")).status, 429, "daily limit");

  // Translate task and reasoning option (fresh instance: the daily counter above is used up)
  delete require.cache[require.resolve("../proxy/index.js")];
  delete require.cache[require.resolve("../proxy/handler.js")];
  process.env.DAILY_LIMIT = "10";
  const h2 = require("../proxy/index.js").handler;
  const call2 = async (body) => { const r = await h2(ev("POST", JSON.stringify(body), "secret")); return { status: r.statusCode, ...JSON.parse(r.body) }; };
  await call2({ payload: { author: {} }, reasoning: "medium" });
  assert.strictEqual(sent.body.reasoning_effort, "medium");
  await call2({ payload: { author: {} }, reasoning: "high" });
  assert.strictEqual(sent.body.reasoning_effort, "low", "high is not offered");
  const tr = await call2({ task: "translate", ai: { type: "普通用户", why: "测试", signals: ["a"] } });
  assert.strictEqual(tr.status, 200);
  assert.ok(sent.body.messages[0].content.startsWith("把知乎"), "fixed translation prompt");
  assert.ok("why_en" in tr.result && Array.isArray(tr.result.signals_en));
  assert.strictEqual((await call2({ task: "translate", ai: { why: "x".repeat(500), signals: [] } })).status, 400, "long text refused");
  assert.strictEqual((await call2({ task: "translate", ai: { why: "x", signals: "no" } })).status, 400);
  console.log("proxy tests passed");
})().catch((e) => { console.error(e); process.exit(1); });

// Same checks against the Cloudflare Worker bundle (proxy/dist/worker.js, built by proxy/build-worker.sh).
(async () => {
  await new Promise((r) => setTimeout(r, 50)); // let the FC tests above finish first
  const { execSync } = require("node:child_process");
  const path = require("node:path");
  const { pathToFileURL } = require("node:url");
  const fs = require("node:fs");
  execSync(path.join(__dirname, "../proxy/build-worker.sh"));
  const built = path.join(__dirname, "../proxy/dist/worker.js");
  const tmp = built.replace(/\.js$/, ".test.mjs");
  fs.copyFileSync(built, tmp);
  const worker = (await import(pathToFileURL(tmp).href)).default;
  fs.unlinkSync(tmp);
  const env = { DEEPSEEK_KEY: "sk-test", KTA_TOKEN: "secret", DAILY_LIMIT: "5" };
  const req = (method, body, token) => new Request("https://kta.example.workers.dev/", {
    method, body, headers: token ? { "X-KTA-Token": token, "Content-Type": "application/json" } : {}
  });
  const call = async (...a) => { const r = await worker.fetch(req(...a), env); return { status: r.status, ...(await r.json()) }; };
  assert.strictEqual((await call("GET")).status, 200);
  assert.strictEqual((await call("POST", good)).status, 401);
  assert.strictEqual((await call("POST", good, "secre7")).status, 401);
  const r = await call("POST", good, "secret");
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.result.type, "商家或品牌");
  assert.strictEqual(sent.auth, "Bearer sk-test");
  console.log("worker tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
