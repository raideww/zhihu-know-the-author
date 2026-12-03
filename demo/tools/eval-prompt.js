// Scores the current deepseek.js prompt on the 26 demo cases, using the same payload the demo sandbox
// builds (site/api/cXX.json + the recorded page facts). Writes nothing to the site.
//
//   node demo/tools/eval-prompt.js [low|medium] [--out file.json]
//
// Through the proxy, this scores the prompt DEPLOYED on the Worker, not the local deepseek.js.
//
// Agreement = same bucket as the human label (seller and agency are one "promotional" bucket).
const fs = require("fs");
const path = require("path");
const KTA = require("../../lib.js");
const DS = require("../../deepseek.js");
const deepseek = require("./key.js");

const SITE = path.join(__dirname, "..", "site");
const effort = ["low", "medium"].includes(process.argv[2]) ? process.argv[2] : "low";
const outIdx = process.argv.indexOf("--out");
const out = outIdx > 0 ? process.argv[outIdx + 1] : null;
const bucket = (x) => (x === "商家或品牌" || x === "疑似机构" ? "promo" : x);

async function main() {
  const ds = deepseek();
  console.log(`via ${ds.via}, reasoning=${effort}`);
  const cases = JSON.parse(fs.readFileSync(path.join(SITE, "cases.json"), "utf8"));
  const rows = [];
  // A few at a time: 26 sequential calls take minutes
  const POOL = 4;
  let next = 0;
  async function worker() {
    while (next < cases.length) {
      const c = cases[next++];
      const { profile, history } = JSON.parse(fs.readFileSync(path.join(SITE, "api", c.id + ".json"), "utf8"));
      const payload = KTA.buildPayload({ token: c.id, profile, history, articles: null, current: c.current });
      const t0 = Date.now();
      let ai = null, err = null;
      try { ai = DS.normalize(await ds.classify(payload, effort)); } catch (e) { err = String(e.message || e); }
      rows.push({ id: c.id, label: c.label, recorded: c.ai && c.ai.type, ai, err, ms: Date.now() - t0 });
    }
  }
  await Promise.all(Array.from({ length: POOL }, worker));
  rows.sort((a, b) => a.id.localeCompare(b.id));

  let ok = 0, okBefore = 0;
  for (const r of rows) {
    const hit = r.ai && bucket(r.ai.type) === bucket(r.label);
    const before = r.recorded && bucket(r.recorded) === bucket(r.label);
    ok += hit ? 1 : 0; okBefore += before ? 1 : 0;
    const change = !!hit === !!before ? "" : hit ? "  FIXED" : "  BROKE";
    console.log(`${r.id} human=${r.label} recorded=${r.recorded || "-"} now=${r.ai ? r.ai.type : "ERR " + r.err} ${(r.ms / 1000).toFixed(1)}s${change}`);
    if (r.ai && !hit) console.log(`     why: ${r.ai.why}`);
  }
  const ms = rows.map((r) => r.ms).sort((a, b) => a - b);
  console.log(`\nreasoning=${effort}: ${ok}/${rows.length} agree (recorded verdicts: ${okBefore}/${rows.length}), median ${(ms[ms.length >> 1] / 1000).toFixed(1)}s`);
  const leaks = rows.filter((r) => r.ai && /[a-z]+_[a-z_]+/.test([r.ai.why, ...r.ai.signals].join(" ")));
  console.log(`field names in why/signals: ${leaks.map((r) => r.id).join(", ") || "none"}`);
  if (out) fs.writeFileSync(out, JSON.stringify(rows, null, 1));
}

main().catch((e) => { console.error(e); process.exit(1); });
