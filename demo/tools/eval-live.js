// Independent check of the deepseek.js prompt on live Zhihu authors the prompt was NOT tuned on
// (validation 04: 12 sellers / agencies from 直答 sources, 6 control authors, + the UNILINK consultant).
// Labels were written on 2026-12-02 from page facts, before any AI verdict.
//
//   node demo/tools/eval-live.js <path-to-live-authors.json> [low|medium] [--out file.json]
//
// The input file holds real Zhihu tokens and names: keep it OUTSIDE the repo (the team-sync hook
// auto-commits everything inside it). Each entry: { token, label, topic, payload }, where payload is
// exactly what the extension sends (KTA.buildPayload with profile, 20 answers, 10 articles, current answer).
// Prints names masked as A01..; if an entry has its own masked `id` (e.g. from live-to-payloads.js), that id is used.
const fs = require("fs");
const DS = require("../../deepseek.js");
const deepseek = require("./key.js");

const file = process.argv[2];
if (!file || !fs.existsSync(file)) {
  console.error("Usage: node demo/tools/eval-live.js <live-authors.json> [low|medium] [--out file.json]");
  process.exit(1);
}
const effort = ["low", "medium"].includes(process.argv[3]) ? process.argv[3] : "low";
const outIdx = process.argv.indexOf("--out");
const out = outIdx > 0 ? process.argv[outIdx + 1] : null;
const bucket = (x) => (x === "商家或品牌" || x === "疑似机构" ? "promo" : x === "无法判断" ? "unsure" : "not");

async function main() {
  const ds = deepseek();
  console.log(`via ${ds.via}, reasoning=${effort}`);
  const authors = JSON.parse(fs.readFileSync(file, "utf8"));
  const rows = [];
  let next = 0;
  async function worker() {
    while (next < authors.length) {
      const i = next++;
      const a = authors[i];
      const t0 = Date.now();
      let ai = null, err = null;
      try { ai = DS.normalize(await ds.classify(a.payload, effort)); } catch (e) { err = String(e.message || e); }
      rows.push({ id: a.id || `A${String(i + 1).padStart(2, "0")}`, topic: a.topic, label: a.label, ai, err, ms: Date.now() - t0 });
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  rows.sort((x, y) => x.id.localeCompare(y.id));

  let ok = 0, promoOk = 0, promoN = 0, notOk = 0, notN = 0;
  const disputed = rows.filter((r) => r.label === "спорный");
  const scored = rows.filter((r) => r.label !== "спорный");
  for (const r of scored) {
    const hit = r.ai && bucket(r.ai.type) === bucket(r.label);
    ok += hit ? 1 : 0;
    if (bucket(r.label) === "promo") { promoN++; promoOk += hit ? 1 : 0; } else { notN++; notOk += hit ? 1 : 0; }
    console.log(`${r.id} ${r.topic.padEnd(10)} human=${r.label} ai=${r.ai ? r.ai.type : "ERR " + r.err} ${(r.ms / 1000).toFixed(1)}s${hit ? "" : "  MISS"}`);
    if (r.ai) console.log(`     why: ${r.ai.why}\n     en:  ${r.ai.why_en || "(no English)"}`);
  }
  console.log(`\n${ok}/${scored.length} agree (promo ${promoOk}/${promoN}, not promo ${notOk}/${notN})`);
  if (disputed.length) {
    console.log(`\nDisputed (not scored):`);
    for (const r of disputed) console.log(`${r.id} ${r.topic} ai=${r.ai ? r.ai.type + " (" + r.ai.confidence + ")" : "ERR " + r.err}\n     why: ${r.ai ? r.ai.why : ""}`);
  }
  const leaks = rows.filter((r) => r.ai && /[a-z]+_[a-z_]+|headline|top词/.test([r.ai.why, ...r.ai.signals].join(" ")));
  console.log(`field names in Chinese why/signals: ${leaks.map((r) => r.id).join(", ") || "none"}`);
  console.log(`missing English: ${rows.filter((r) => r.ai && !r.ai.why_en).map((r) => r.id).join(", ") || "none"}`);
  if (out) fs.writeFileSync(out, JSON.stringify(rows, null, 1));
}

main().catch((e) => { console.error(e); process.exit(1); });
