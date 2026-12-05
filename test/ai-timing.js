// AI step timing on real author data: per-author verdicts (sequential, then all in parallel)
// and one "what the voices say" summary call. Usage: DEEPSEEK_API_KEY=... node test/ai-timing.js <raw_dir with collect.js *.raw.json>
const fs = require("fs");
const path = require("path");
const REPO = path.join(__dirname, "..");
const KTA = require(path.join(REPO, "lib.js"));
const DS = require(path.join(REPO, "deepseek.js"));

const dir = process.argv[2];
const key = process.env.DEEPSEEK_API_KEY;
if (!dir || !key) throw new Error("usage: DEEPSEEK_API_KEY=... node test/ai-timing.js <raw_dir with collect.js *.raw.json>");

const SUMMARY_PROMPT = `你会收到一个知乎问题下多个回答者的核查结果（作者类型、理由）以及他们回答的摘要。
把回答分成两组：独立用户和利益相关者（商家、品牌、机构）。每组用 2-4 条要点概括他们的建议，不要给出你自己的建议。
以 json 格式输出：{"independent":["..."],"interested":["..."],"note":"..."}`;

const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

async function main() {
  const raws = fs.readdirSync(dir).filter((f) => f.endsWith(".raw.json"))
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
  const payloads = raws.map((raw) => KTA.buildPayload({ token: raw.token, profile: raw.profile, history: raw.history, articles: raw.articles || null, current: null }));
  console.log(`${payloads.length} authors, payload size median ${med(payloads.map((p) => JSON.stringify(p).length))} chars`);

  const seq = [];
  const verdicts = [];
  for (const p of payloads) {
    const t = Date.now();
    try { verdicts.push({ type: DS.normalize(await DS.ask(p, key)).type, text: (p.recent_answers && p.recent_answers[0] && p.recent_answers[0].text) || "" }); seq.push(Date.now() - t); }
    catch (e) { seq.push(Date.now() - t); console.log("error", String(e.message || e)); }
  }
  console.log(`sequential per author: median ${med(seq)} ms, max ${Math.max(...seq)} ms, all ${seq.join("/")}`);

  const t0 = Date.now();
  const par = await Promise.all(payloads.map(async (p) => {
    const t = Date.now();
    try { await DS.ask(p, key); return Date.now() - t; } catch (e) { return -(Date.now() - t); }
  }));
  console.log(`parallel x${payloads.length}: wall ${Date.now() - t0} ms, per call ${par.join("/")} (negative = error)`);

  const sumIn = verdicts.map((v, i) => ({ author: `A${i + 1}`, type: v.type, answer: String(v.text).slice(0, 500) }));
  const s0 = Date.now();
  let sumErr = null;
  try {
    const res = await fetch("https://api.deepseek.com/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: DS.DEFAULT_MODEL, temperature: 0.2, reasoning_effort: "low", max_tokens: 4000,
        response_format: { type: "json_object" },
        messages: [{ role: "system", content: SUMMARY_PROMPT }, { role: "user", content: JSON.stringify(sumIn) }] })
    });
    if (!res.ok) sumErr = `HTTP ${res.status}`; else JSON.parse((await res.json()).choices[0].message.content);
  } catch (e) { sumErr = String(e.message || e); }
  console.log(`summary call: ${Date.now() - s0} ms${sumErr ? " ERROR " + sumErr : ""}`);

  fs.writeFileSync(path.join(dir, "..", "ai-timing.json"), JSON.stringify({ seq, par, summaryMs: Date.now() - s0 }, null, 1));
}
main();
