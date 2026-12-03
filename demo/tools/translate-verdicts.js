// Adds why_en / signals_en to recorded verdicts in site/cases.json that do not have them, with a
// separate translation-only DeepSeek request. The verdict itself (type, confidence, why) is not changed.
//
//   node demo/tools/translate-verdicts.js [--all]     --all re-translates verdicts that already have English
//
// build-cases.js keeps these fields: it reuses the old verdict object when the answer is unchanged.
const fs = require("fs");
const path = require("path");
const deepseek = require("./key.js");

const FILE = path.join(__dirname, "..", "site", "cases.json");
const all = process.argv.includes("--all");

async function main() {
  const ds = deepseek();
  const cases = JSON.parse(fs.readFileSync(FILE, "utf8"));
  const todo = cases.filter((c) => c.ai && (all || !c.ai.why_en));
  let next = 0, done = 0;
  async function worker() {
    while (next < todo.length) {
      const c = todo[next++];
      try {
        const r = await ds.translate(c.ai);
        const t = { why_en: String(r.why_en || ""), signals_en: (r.signals_en || []).filter((x) => typeof x === "string") };
        if (!t.why_en || t.signals_en.length !== c.ai.signals.length) throw new Error("incomplete translation");
        Object.assign(c.ai, t);
        done++;
        console.log(c.id, t.why_en);
      } catch (e) {
        console.error(c.id, "failed:", e.message);
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  fs.writeFileSync(FILE, JSON.stringify(cases));
  console.log(`\n${done}/${todo.length} verdicts translated. Bump ?v= in index.html, play.html and play.js.`);
}

main().catch((e) => { console.error(e); process.exit(1); });
