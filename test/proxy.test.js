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
  // Summarize task (question bar): limits checked before any DeepSeek call
  const item = (type, text = "回答") => ({ id: "1", type, text });
  assert.strictEqual((await call2({ task: "summarize", items: [] })).status, 400, "no items");
  assert.strictEqual((await call2({ task: "summarize", items: Array(51).fill(item("普通用户")) })).status, 400, "over 50");
  assert.strictEqual((await call2({ task: "summarize", items: [item("普通用户", "x".repeat(601))] })).status, 400, "long text");
  assert.strictEqual((await call2({ task: "summarize", items: [item("普通用户")], question: "x".repeat(201) })).status, 400, "long question");
  assert.strictEqual((await call2({ task: "summarize", items: [{ type: "普通用户" }] })).status, 400, "no text");
  if (typeof require("../deepseek.js").summarize === "function") { // KTA_DS.summarize (Ilya's branch)
    const sum = await call2({ task: "summarize", question: "问题", items: [item("普通用户"), { id: "2", type: "商家或品牌", text: "买我的" }] });
    assert.strictEqual(sum.status, 200);
    assert.ok(sent.body.messages[0].content.startsWith("你是知乎问题页"), "fixed summary prompt");
    assert.strictEqual(JSON.parse(sent.body.messages[1].content).answers.length, 2);
    assert.ok(Array.isArray(sum.result.independent) && Array.isArray(sum.result.interested));
  }
  console.log("proxy tests passed");
})().catch((e) => { console.error(e); process.exit(1); });

