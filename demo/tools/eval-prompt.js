// Scores the current deepseek.js prompt on the 26 demo cases, using the same payload the demo sandbox
// builds (site/api/cXX.json + the recorded page facts). Writes nothing to the site.
//
//   node demo/tools/eval-prompt.js [low|medium] [--out file.json] [--write [--force]]
//
// --write saves the new verdicts into site/cases.json (the ones the demo shows) and bumps the
// cases.json?v= cache key in play.js. Refused if any case failed, or if fewer cases agree with the
// human labels than the recorded verdicts did, unless --force.
//
// Through the proxy, this scores the prompt DEPLOYED on the proxy (Alibaba Cloud FC), not the local deepseek.js.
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
const write = process.argv.includes("--write");
const force = process.argv.includes("--force");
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
  if (write) writeVerdicts(cases, rows, ok, okBefore);
}

function writeVerdicts(cases, rows, ok, okBefore) {
  const failed = rows.filter((r) => !r.ai).map((r) => r.id);
  if (failed.length) {
    console.error(`\n--write refused: no verdict for ${failed.join(", ")} (a demo with mixed old and new verdicts would mislead). Run again.`);
    process.exitCode = 1;
    return;
  }
  if (ok < okBefore && !force) {
    console.error(`\n--write refused: ${ok}/${rows.length} agree, recorded verdicts had ${okBefore}. Add --force to write anyway.`);
    process.exitCode = 1;
    return;
  }
  const byId = new Map(rows.map((r) => [r.id, r.ai]));
  for (const c of cases) c.ai = byId.get(c.id);
  fs.writeFileSync(path.join(SITE, "cases.json"), JSON.stringify(cases));

  // Only the cases.json cache key in play.js: play.html / index.html belong to the UI side (NOTES.md).
  const playPath = path.join(SITE, "play.js");
  const play = fs.readFileSync(playPath, "utf8");
  const m = play.match(/cases\.json\?v=(\d+)/);
  if (m) fs.writeFileSync(playPath, play.replace(m[0], `cases.json?v=${Number(m[1]) + 1}`));

  const noEn = rows.filter((r) => !r.ai.why_en || r.ai.signals_en.length !== r.ai.signals.length).map((r) => r.id);
  console.log(`\nWrote ${rows.length} verdicts to demo/site/cases.json` + (m ? `, play.js now fetches cases.json?v=${Number(m[1]) + 1}.` : "."));
  if (noEn.length) console.log(`Missing English text in ${noEn.length} verdicts: run node demo/tools/translate-verdicts.js --all`);
}

main().catch((e) => { console.error(e); process.exit(1); });
