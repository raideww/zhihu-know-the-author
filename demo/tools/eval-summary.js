// Checks KTA_DS.summarize (what each group of authors says under one question) on live data:
// the 直答 questions collected for validation 06, one call per question.
//
//   node demo/tools/eval-summary.js <live-authors.json> [--types <eval-live result.json>] [--out report.md] [low|medium]
//
// <live-authors.json> is the output of live-to-payloads.js (keep it OUTSIDE the repo). The answer text is the
// answer 直答 cited (payload.current_answer.text). Groups come from the AI verdicts in --types (as in the
// extension); without it, from the human labels.
// Checks by code, per point: sources valid for the group (else dropped), Latin words / model numbers / prices
// present in a cited answer, a point from one answer says "一位". The report also lists the cited text for
// reading by hand. The report holds answer text: keep it outside the repo too.
const fs = require("fs");
const DS = require("../../deepseek.js");
const deepseek = require("./key.js");

const args = process.argv.slice(2);
const file = args[0];
const opt = (k) => (args.indexOf(k) > 0 ? args[args.indexOf(k) + 1] : null);
const effort = ["low", "medium"].includes(args[args.length - 1]) ? args[args.length - 1] : "low";
if (!file || !fs.existsSync(file)) {
  console.error("Usage: node demo/tools/eval-summary.js <live-authors.json> [--types result.json] [--out report.md] [low|medium]");
  process.exit(1);
}

const authors = JSON.parse(fs.readFileSync(file, "utf8"));
const aiType = new Map();
if (opt("--types")) for (const r of JSON.parse(fs.readFileSync(opt("--types"), "utf8"))) if (r.ai) aiType.set(r.id, r.ai.type);

// question -> items
const byTopic = new Map();
for (const a of authors) {
  const cur = a.payload && a.payload.current_answer;
  if (!cur || !cur.text) continue;
  const type = aiType.get(a.id) || a.label;
  if (!byTopic.has(a.topic)) byTopic.set(a.topic, { question: cur.question || a.topic, items: [] });
  const t = byTopic.get(a.topic);
  t.items.push({ id: a.id, type, text: cur.text });
}

const ANCHOR_RE = /[A-Za-z0-9][A-Za-z0-9.+-]*[A-Za-z0-9]|\d/g;
function check(point, items) {
  const texts = point.src.map((id) => (items.find((i) => i.id === id) || {}).text || "").map((t) => t.slice(0, 500).toLowerCase().replace(/\s+/g, ""));
  const missing = (point.text.match(ANCHOR_RE) || []).filter((w) => !/^\d$/.test(w) && !texts.some((t) => t.includes(w.toLowerCase().replace(/\s+/g, ""))));
  // concrete = names a model / price / number (Latin letters or digits); conditions in Chinese are read by hand
  const concrete = /[A-Za-z0-9０-９]|元|块|万/.test(point.text);
  return { missing, concrete };
}

async function main() {
  const ds = deepseek();
  if (!ds.summarize) { console.error("This key.js has no summarize"); process.exit(1); }
  console.log(`via ${ds.via}, reasoning=${effort}, groups from ${opt("--types") ? "AI verdicts" : "human labels"}`);
  const topics = [...byTopic.entries()];
  const res = [];
  let next = 0;
  async function worker() {
    while (next < topics.length) {
      const [topic, t] = topics[next++];
      const t0 = Date.now();
      let s = null, err = null;
      try { s = await ds.summarize(t.question, t.items, effort); } catch (e) { err = String(e.message || e); }
      res.push({ topic, t, s, err, ms: Date.now() - t0 });
    }
  }
  await Promise.all(Array.from({ length: 3 }, worker));
  res.sort((x, y) => x.topic.localeCompare(y.topic));

  let points = 0, withMissing = 0, quoted = 0, concrete = 0, dropped = 0, errors = 0;
  const basis = {};
  const lens = [];
  const md = ["# Summary check (validation 06 data)", ""];
  for (const { topic, t, s, err, ms } of res) {
    console.log(`\n${topic} — ${t.items.length} answers, ${(ms / 1000).toFixed(1)}s${err ? "  ERROR " + err : ""}`);
    md.push(`## ${topic} — ${t.question}`, `${t.items.length} answers, ${(ms / 1000).toFixed(1)} s${err ? ", ERROR " + err : ""}`, "");
    if (!s) { errors++; continue; }
    dropped += s.dropped;
    for (const g of ["independent", "professional", "interested"]) {
      console.log(`  ${g} (${s.counts[g]})`);
      md.push(`**${g}** (${s.counts[g]} authors)`, "");
      for (const p of s[g]) {
        points++;
        lens.push(p.text.length);
        const c = check(p, t.items);
        if (c.missing.length) withMissing++;
        if (p.quoted) quoted++;
        if (c.concrete) concrete++;
        basis[p.basis || "null"] = (basis[p.basis || "null"] || 0) + 1;
        const flags = [c.missing.length ? `NOT IN SOURCE: ${c.missing.join(", ")}` : "", p.quoted ? "" : "quote not found"].filter(Boolean).join("; ");
        console.log(`    - ${p.text} · ${p.n} · ${p.basis || "-"} [${p.src.join(",")}]${flags ? "  !! " + flags : ""}`);
        md.push(`- ${p.text} · **${p.n} 位** · ${p.basis || "-"} — *${p.en}* [${p.src.join(", ")}]${flags ? ` **!! ${flags}**` : ""}`);
        for (const id of p.src) {
          const it = t.items.find((i) => i.id === id);
          md.push(`  - ${it.id}: ${it.text.slice(0, 160).replace(/\s+/g, " ")}…`);
        }
      }
      md.push("");
    }
    if (s.note) { console.log(`  note: ${s.note.text}`); md.push(`**note:** ${s.note.text} — *${s.note.en}*`, ""); }
  }
  const pct = (k) => (points ? Math.round((100 * k) / points) : 0);
  const line = `\n${res.length} questions, ${errors} errors, ${points} points (${dropped} dropped by code)\n` +
    `quote found in a cited answer: ${quoted}/${points} = ${pct(quoted)}% (target ≥ 90%)\n` +
    `names a model / price / number: ${concrete}/${points} = ${pct(concrete)}% (target ≥ 60%, conditions in Chinese not counted)\n` +
    `Latin words / numbers not in the cited answers: ${withMissing}\nbasis: ${JSON.stringify(basis)}`;
  const len = lens.length ? `\npoint length (chars): avg ${(lens.reduce((a, b) => a + b, 0) / lens.length).toFixed(1)}, max ${Math.max(...lens)}, over 24: ${lens.filter((n) => n > 24).length}` : "";
  console.log(line + len);
  md.push("---", line.trim() + len);
  if (opt("--out")) fs.writeFileSync(opt("--out"), md.join("\n"));
}

main().catch((e) => { console.error(e); process.exit(1); });
