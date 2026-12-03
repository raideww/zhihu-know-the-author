// Raw Zhihu answer (from the collector) -> the same "current" facts content.js reads from the page.
const KTA = require("../../lib.js");

module.exports = function currentFacts(c) {
  const text = KTA.htmlToText(c.content);
  const scan = KTA.scanHtml(c.content);
  const a = c.author || {};
  const v2 = a.badge_v2 || {};
  const badge = (v2.detail_badges || []).map((b) => b.description || b.title).filter(Boolean).join(" ");
  // Same split as content.js: contacts in the answer text, seller words / IDs in the signature
  const ct = KTA.findContacts(text);
  const sign = KTA.findProfileContacts(a.headline || "");
  return {
    kind: "回答",
    answer_id: String(c.answer_id),
    question: KTA.short(c.question_title, 100),
    text: KTA.short(text, 1500),
    author: { url_token: a.url_token, name: a.name || "", headline: KTA.short(a.headline || "", 100), verification: KTA.short(badge, 100) },
    product_cards: scan.cards ? [`${scan.cards} 张`] : [],
    external_links: scan.domains.slice(0, 5),
    contacts: { keywords: ct.keywords, phones: ct.phones, emails: ct.emails, snippets: ct.snippets },
    contacts_in_signature: sign.found ? sign.snippets : [],
    card_count: scan.cards
  };
};
