// demo/cases-raw + demo/labels.json -> demo/site/cases.json (what the sandbox replays).
// With KTA_PROXY_URL + KTA_PROXY_TOKEN (Amir's proxy) or DEEPSEEK_API_KEY set, records a fresh verdict per case
// and (proxy only) ships the jury zip; without them, keeps the old verdicts.
// Run: KTA_PROXY_URL=... KTA_PROXY_TOKEN=... node demo/tools/build-cases.js
const fs = require("fs");
const path = require("path");
const KTA = require("../../lib.js");
const DS = require("../../deepseek.js");
const currentFacts = require("./current.js");

const DEMO = path.join(__dirname, "..");
const OUT = path.join(DEMO, "site", "cases.json");
const labels = JSON.parse(fs.readFileSync(path.join(DEMO, "labels.json"), "utf8"));
const old = fs.existsSync(OUT) ? Object.fromEntries(JSON.parse(fs.readFileSync(OUT, "utf8")).map((c) => [c.id, c])) : {};
const key = process.env.DEEPSEEK_API_KEY;
const proxyUrl = process.env.KTA_PROXY_URL, proxyToken = process.env.KTA_PROXY_TOKEN;
// Verdicts recorded elsewhere (demo/for-amir/record.js), so the token never has to reach this machine.
const verdicts = process.env.KTA_VERDICTS ? JSON.parse(fs.readFileSync(process.env.KTA_VERDICTS, "utf8")) : null;
const payloads = {};
// English translation of each post for judges (display only; the AI always gets the Chinese original).
const TR = path.join(__dirname, "..", "translations.json");
const translations = fs.existsSync(TR) ? JSON.parse(fs.readFileSync(TR, "utf8")) : {};

// Same request the jury extension sends (background.js analyzeViaProxy).
async function viaProxy(payload) {
  const res = await fetch(proxyUrl, { method: "POST", headers: { "Content-Type": "application/json", "X-KTA-Token": proxyToken }, body: JSON.stringify({ payload }) });
  const data = await res.json().catch(() => null);
  if (!data || !data.ok) throw new Error(`proxy ${res.status} ${(data && data.error) || ""}`);
  return data.result;
}
const COMMERCIAL = new Set(["商家或品牌", "疑似机构"]);
// Same scoring as the site (play.js bucket): "无法判断" is not a "not promoting" answer, so it counts as a miss.
const agrees = (ai, label) => ai !== "无法判断" && COMMERCIAL.has(ai) === COMMERCIAL.has(label);

// ponytail: blunt mask for contact IDs (WeChat/QQ/handles) in bios, keeps the signal visible.
// Images and layout attributes are dead weight for the sandbox; cards survive via data-draft-type.
const slim = (html) => String(html || "")
  .replace(/<(figure|noscript)[\s\S]*?<\/\1>|<img[^>]*>/g, "")
  .replace(/\s(class|style|width|height|data-(?!draft-type)[\w-]+)="[^"]*"/g, "");
const maskIds = (s) => String(s || "").replace(/[A-Za-z0-9_-]{6,}/g, (m) => m.slice(0, 3) + "***");

async function main() {
  const tokens = Object.keys(labels).filter((t) => !t.startsWith("_"));
  const cases = [];
  const raws = tokens.map((t) => JSON.parse(fs.readFileSync(path.join(DEMO, "cases-raw", t + ".raw.json"), "utf8")));
  const isBrandAt = (i) => labels[tokens[i]].label !== "普通用户" && labels[tokens[i]].label !== "专业人士" && /公司|品牌|生物|英语$/.test(raws[i].profile.name || "");
  const nameAt = (i) => isBrandAt(i) ? raws[i].profile.name : `作者${String.fromCharCode(65 + (i % 26))}`;
  // Authors link and @-mention each other: scrub every case's token and real name from every case's text.
  const swaps = tokens.flatMap((t, i) => [[t, "c" + String(i + 1).padStart(2, "0")]]
    .concat(!isBrandAt(i) && raws[i].profile.name ? [[raws[i].profile.name, nameAt(i)]] : []))
    .sort((a, b) => b[0].length - a[0].length);
  const esc = (x) => JSON.stringify(x).slice(1, -1); // swaps run on JSON text
  const scrubStr = (s) => swaps.reduce((acc, [from, to]) => acc.split(esc(from)).join(esc(to)), s);
  for (const [i, token] of tokens.entries()) {
    const raw = JSON.parse(scrubStr(JSON.stringify(raws[i])));
    const isBrand = isBrandAt(i);
    const name = nameAt(i);
    const profile = { ...raw.profile, name, headline: maskIds(raw.profile.headline), avatar_url: "", avatar_url_template: "" };
    const cur = currentFacts(raw.current_raw);
    cur.author = { ...cur.author, name, headline: maskIds(cur.author.headline) };
    // Public site: real url_token and real name never leave this machine.
    const id = "c" + String(i + 1).padStart(2, "0");
    const history = { ...raw.history, data: raw.history.data.map((a) => ({ ...a, content: slim(a.content) })) };
    const payload = KTA.buildPayload({ token: id, profile, history, current: cur });
    // Same item shape the extension builds (lib.js buildPayload).
    const asItems = (data) => data.slice(0, 20).map((a) => ({ questionId: a.question && a.question.id, title: (a.question && a.question.title) || "", html: a.content || a.excerpt || "" }));
    const full = KTA.summarizeHistory(asItems(raw.history.data)).stats;
    if (JSON.stringify(full) !== JSON.stringify(KTA.summarizeHistory(asItems(history.data)).stats)) throw new Error(`${token}: slimming changed stats`);

    payloads[id] = payload;
    // ids are positional: only reuse an old verdict if it still belongs to the same answer.
    let ai = old[id] && old[id].answer.question === raw.current_raw.question_title ? old[id].ai : null;
    if (verdicts) {
      if (verdicts[id]) ai = DS.normalize(verdicts[id]); else console.error(id, "no verdict in", process.env.KTA_VERDICTS);
    } else if (proxyUrl && proxyToken) {
      try { ai = DS.normalize(await viaProxy(payload)); } catch (e) { console.error(id, "proxy failed:", e.message); }
    } else if (key) {
      try { ai = DS.normalize(await DS.ask(payload, key)); } catch (e) { console.error(id, "DeepSeek failed:", e.message); }
    }
    const lab = labels[token];
    const aiOk = ai ? agrees(ai.type, lab.label) : null;
    console.log(`${lab.level.padEnd(6)} ${token.padEnd(28)} human=${lab.label} ai=${ai ? ai.type : "-"} ${aiOk === null ? "" : aiOk ? "OK" : "MISS"}`);

    fs.mkdirSync(path.join(path.dirname(OUT), "api"), { recursive: true });
    fs.writeFileSync(path.join(path.dirname(OUT), "api", id + ".json"), JSON.stringify({ profile, history }));
    cases.push({
      id,
      topic: raw.topic,
      level: lab.level,
      label: lab.label,
      why: { zh: lab.zh, en: lab.en },
      answer: {
        question: raw.current_raw.question_title,
        text: KTA.htmlToText(raw.current_raw.content),
        cards: KTA.scanHtml(raw.current_raw.content).cards,
        voteup: raw.current_raw.voteup_count,
        created: raw.current_raw.created_time
      },
      author: { name, headline: cur.author.headline, badge: cur.author.verification },
      current: cur,
      en: translations[id] || null,
      ai
    });
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(cases));
  // Same scrubbed data the public site already serves; Amir records verdicts from it.
  fs.mkdirSync(path.join(DEMO, "for-amir"), { recursive: true });
  fs.writeFileSync(path.join(DEMO, "for-amir", "payloads.json"), JSON.stringify(payloads));
  // The sandbox runs the extension's own code: copy it next to the page.
  fs.mkdirSync(path.join(DEMO, "site", "ext"), { recursive: true });
  for (const f of ["lib.js", "core.js", "content.css"]) fs.copyFileSync(path.join(DEMO, "..", f), path.join(DEMO, "site", "ext", f));
  // Jury zip (proxy URL + token, no DeepSeek key) for judges, served from the same site. Gitignored: holds the token.
  if (proxyUrl && proxyToken) {
    const root = path.join(DEMO, "..");
    require("child_process").execFileSync("sh", [path.join(root, "proxy", "package-jury.sh"), proxyUrl, proxyToken], { stdio: "inherit" });
    const zip = path.join(DEMO, "site", "know-the-author.zip");
    fs.copyFileSync(path.join(root, "proxy", "dist", "know-the-author-jury.zip"), zip);
    console.log(`zip: ${(fs.statSync(zip).size / 1024).toFixed(0)} KB`);
  }
  const judged = cases.filter((c) => c.ai);
  const ok = judged.filter((c) => agrees(c.ai.type, c.label)).length;
  console.log(`\n${cases.length} cases, ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB; AI agrees with human (commercial vs not) on ${ok}/${judged.length}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
