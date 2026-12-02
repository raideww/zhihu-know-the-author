// End-to-end check of payload building + DeepSeek on real Zhihu data.
// 1. python3 test/bridge.py <dir>   (receives raw API data from a logged-in tab)
// 2. In a logged-in zhihu.com tab paste test/collect.js into the DevTools console
// 3. DEEPSEEK_API_KEY=... node test/e2e.js <dir> [expected.json]
//
// <dir>/<token>.raw.json = { token, profile, history } (raw Zhihu API responses)
// expected.json = { "<token>": "commercial" | "normal" }

const fs = require("fs");
const path = require("path");
const KTA = require("../lib.js");
const DS = require("../deepseek.js");

const COMMERCIAL = new Set(["商家或品牌", "疑似机构"]);

async function main() {
  const dir = process.argv[2];
  const expected = process.argv[3] ? JSON.parse(fs.readFileSync(process.argv[3], "utf8")) : {};
  const key = process.env.DEEPSEEK_API_KEY;
  if (!dir || !key) throw new Error("usage: DEEPSEEK_API_KEY=... node e2e.js <dir> [expected.json]");

  const rows = [];
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".raw.json"))) {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
    const payload = KTA.buildPayload({ token: raw.token, profile: raw.profile, history: raw.history, articles: raw.articles || null, current: null });
    const t0 = Date.now();
    let result, err;
    try { result = DS.normalize(await DS.ask(payload, key)); } catch (e) { err = String(e.message || e); }
    const ms = Date.now() - t0;
    const exp = expected[raw.token];
    const ok = !exp || !result ? null : exp === "commercial" ? result.type !== "普通用户" : !COMMERCIAL.has(result.type);
    rows.push({ token: raw.token, name: payload.author.name, expected: exp || "-", ok, ms, err, result, stats: payload.history_stats });
    console.log(`\n## ${payload.author.name} (${raw.token}) expected=${exp || "-"} ${ok === null ? "" : ok ? "PASS" : "FAIL"} ${ms}ms`);
    const s = payload.history_stats;
    console.log(`stats: ${s.total} answers, cards ${s.with_product_cards}, contacts ${s.with_contacts}, links ${s.with_external_links}, repeated ${JSON.stringify(s.repeated_names.map((n) => `${n.name}×${n.count}`))}`);
    console.log(err ? `ERROR ${err}` : `${result.type} [${result.confidence}] ${result.why}\n  - ${result.signals.join("\n  - ")}`);
  }
  fs.writeFileSync(path.join(dir, "e2e-results.json"), JSON.stringify(rows, null, 1));
  const judged = rows.filter((r) => r.ok !== null);
  console.log(`\n${judged.filter((r) => r.ok).length}/${judged.length} as expected; max latency ${Math.max(...rows.map((r) => r.ms))}ms`);
}

main().catch((e) => { console.error(e); process.exit(1); });
