// Turns a raw live-collection export (collected in the browser from 直答 sources) into the input of
// eval-live.js: [{ id, token, label, topic, reason, payload }], where payload is built by the same
// KTA.buildPayload the extension uses (profile, 20 answers, articles, the answer 直答 cited).
//
//   node demo/tools/live-to-payloads.js <raw-export.json> <out.json> [--keep-disputed]
//
// Both files hold real Zhihu tokens and names: keep them OUTSIDE the repo.
// Labels in the export were written from hard facts before any AI verdict.
// Authors labelled "спорный" (disputed) are left out of the score unless --keep-disputed.
const fs = require("fs");
const KTA = require("../../lib.js");

const [inFile, outFile] = process.argv.slice(2);
if (!inFile || !outFile) {
  console.error("Usage: node demo/tools/live-to-payloads.js <raw-export.json> <out.json> [--keep-disputed]");
  process.exit(1);
}
const keepDisputed = process.argv.includes("--keep-disputed");
const raw = JSON.parse(fs.readFileSync(inFile, "utf8"));
const LABELS = ["普通用户", "专业人士", "商家或品牌", "疑似机构"];

// The answer 直答 cited, in the same shape content.js builds from the page.
function currentFrom(a, cur, profile) {
  let html = null, id = null, kind = "回答", question = "";
  const src = a.src || "";
  const ans = src.match(/\/answer\/(\d+)/);
  const art = src.match(/zhuanlan\.zhihu\.com\/p\/(\d+)/);
  if (ans && cur && cur.content) {
    html = cur.content; id = ans[1]; question = (cur.question && cur.question.title) || "";
  } else if (art) {
    // /api/v4/articles/{id} is signed (403); use the copy from the author's article list if it is there
    const hit = ((a.articles && a.articles.data) || []).find((x) => String(x.id) === art[1]);
    if (!hit) return null;
    html = hit.content || hit.excerpt || ""; id = `p${art[1]}`; kind = "文章"; question = hit.title || "";
  } else {
    return null;
  }
  const text = KTA.htmlToText(html);
  const scan = KTA.scanHtml(html);
  const contacts = KTA.findContacts(text);
  const headline = (profile && profile.headline) || "";
  const sign = KTA.findProfileContacts(headline);
  return {
    kind,
    answer_id: id,
    question: KTA.short(question, 100),
    text: KTA.short(text, 1500),
    author: {
      url_token: a.t,
      name: (profile && profile.name) || "",
      headline: KTA.short(headline, 100),
      verification: KTA.short((profile && profile.badge_v2 && profile.badge_v2.title) || "", 100)
    },
    product_cards: scan.cards ? [`${scan.cards} 张`] : [],
    external_links: scan.domains.slice(0, 5),
    contacts: { keywords: contacts.keywords, phones: contacts.phones, emails: contacts.emails, snippets: contacts.snippets },
    contacts_in_signature: sign.found ? sign.snippets : [],
    card_count: scan.cards,
    cited_by_zhida: true
  };
}

const out = [];
let disputed = 0, noCurrent = 0;
for (const a of raw.authors) {
  if (!LABELS.includes(a.label)) {
    disputed++;
    if (!keepDisputed) continue;
  }
  const current = currentFrom(a, a.current, a.profile);
  if (!current) noCurrent++;
  const payload = KTA.buildPayload({ token: a.t, profile: a.profile, history: a.answers, articles: a.articles, current });
  out.push({ id: a.id, token: a.t, label: a.label, topic: raw.questions[a.q] || String(a.q), reason: a.reason, payload });
}
fs.writeFileSync(outFile, JSON.stringify(out));
console.log(`${out.length} authors written (${disputed} disputed ${keepDisputed ? "kept" : "left out"}, ${noCurrent} without the cited answer)`);
const by = {};
for (const x of out) by[x.label] = (by[x.label] || 0) + 1;
console.log(by);
