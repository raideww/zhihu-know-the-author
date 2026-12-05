// demo/tools/live-to-payloads.js: the full payload and the --light one (#105) from the same raw export.
// --light must read the profile and the articles exactly when core.js loadLight would (both call KTA.lightPlan).
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const TOOL = path.join(__dirname, "..", "demo", "tools", "live-to-payloads.js");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kta-light-"));

const answers = (n, html = (i) => `<p>普通回答 ${i}</p>`) => ({
  data: Array.from({ length: n }, (_, i) => ({ question: { id: i + 1, title: `问题 ${i}` }, content: html(i), created_time: 100 - i })),
  paging: { totals: n }
});
const card = '<a data-draft-type="mcn-link-card" data-mcn-id="1">商品</a>';
const author = (id, extra) => ({
  id, t: `tok-${id}`, q: 1, label: "普通用户", reason: "",
  src: `https://www.zhihu.com/question/1/answer/9${id.length}`,
  current: { content: "<p>当前回答</p>", question: { title: "q" } },
  answers: answers(20), articles: { data: [] }, ...extra,
  profile: { name: id, headline: "", description: "", badge: [], badge_v2: {}, ...(extra && extra.profile) }
});
const raw = {
  questions: { 1: "topic" },
  authors: [
    author("clean"),
    author("seller", { label: "商家或品牌", answers: answers(20, (i) => (i < 5 ? `<p>好物</p>${card}` : "<p>x</p>")) }),
    author("lawyer", { label: "专业人士", profile: { headline: "执业律师", widgets: [{ widget_type: "paid_consult", description: "149 次咨询", score: 4.86 }] } }),
    author("newbie", { answers: answers(2), articles: { data: [{ id: 7, title: "文章", content: "<p>文章正文</p>", created: 50 }] } }),
    // A34: the WeChat ID is only in the profile description, which the light check never reads
    author("a34", { label: "商家或品牌", profile: { description: "合作加微信 abc12345" } })
  ]
};
const inFile = path.join(dir, "raw.json");
fs.writeFileSync(inFile, JSON.stringify(raw));
const run = (...flags) => {
  const outFile = path.join(dir, `out${flags.join("")}.json`);
  const log = execFileSync("node", [TOOL, inFile, outFile, ...flags], { encoding: "utf8" });
  return { log, rows: Object.fromEntries(JSON.parse(fs.readFileSync(outFile, "utf8")).map((r) => [r.id, r])) };
};

const full = run();
const light = run("--light");
assert.ok(light.log.includes("light: profile read for 2, articles for 1, answers only for 2"), light.log);

// What was read, per author
assert.deepStrictEqual(Object.fromEntries(Object.entries(light.rows).map(([id, r]) => [id, r.light])), {
  clean: { profile: false, articles: false },
  seller: { profile: true, articles: false },
  lawyer: { profile: true, articles: false },
  newbie: { profile: false, articles: true },
  a34: { profile: false, articles: false }
});
for (const r of Object.values(light.rows)) assert.ok(!("_light" in r.payload));
assert.ok(!("light" in full.rows.clean));

// The profile-only facts reach the payload only when the profile is read
assert.deepStrictEqual(light.rows.lawyer.payload.author.paid_consult, { consultations: 149, score: 4.86 });
assert.strictEqual(light.rows.clean.payload.author.paid_consult, null);
assert.ok(full.rows.a34.payload.author.contacts_in_profile.length > 0, "full: the profile's WeChat ID is seen");
assert.deepStrictEqual(light.rows.a34.payload.author.contacts_in_profile, []); // the gap #105 asks to measure
assert.strictEqual(light.rows.newbie.payload.history_stats.articles_in_sample, 1, "few answers: articles come along");
assert.strictEqual(light.rows.clean.payload.history_stats.articles_in_sample, 0);

// The cited answer is the same in both
for (const id of Object.keys(full.rows)) assert.deepStrictEqual(light.rows[id].payload.current_answer, full.rows[id].payload.current_answer);

fs.rmSync(dir, { recursive: true, force: true });
console.log("live-to-payloads tests passed");
