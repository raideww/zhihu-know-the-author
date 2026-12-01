// Run: node know-the-author/test/lib.test.js
const assert = require("node:assert");
const KTA = require("../lib.js");

const promo = (i) => ({
  questionId: 100 + i,
  title: `英国留学申请中介怎么选？第${i}问`,
  html: `<p>我当时找的 UNILINK 留学，老师很负责。</p><p>有问题加我VX: abc123</p>` +
    `<a href="https://link.zhihu.com/?target=https%3A//www.unilink-edu.com/x" class="external">官网</a>` +
    (i % 2 ? `<a data-draft-type="mcn-link-card" data-mcn-id="9"></a>` : "")
});
const plain = (i) => ({
  questionId: 200 + i,
  title: `周末去哪里爬山比较好？${i}`,
  html: `<p>我一般去香山，人少的时候风景很好。</p>`
});

const items = [...Array(14)].map((_, i) => promo(i)).concat([...Array(6)].map((_, i) => plain(i)));
const { stats, answers } = KTA.summarizeHistory(items);

assert.strictEqual(stats.total, 20);
assert.strictEqual(stats.with_contacts, 14);
assert.strictEqual(stats.with_product_cards, 7);
assert.strictEqual(stats.with_external_links, 14);
assert.strictEqual(stats.distinct_questions, 20);
assert.ok(stats.repeated_names.some((n) => n.name === "UNILINK" && n.count === 14), JSON.stringify(stats.repeated_names));
assert.ok(stats.repeated_names.some((n) => n.name === "unilink-edu.com"));
assert.ok(stats.top_title_terms.some((t) => t.term === "留学"));
assert.ok(answers.every((a) => a.q.length + a.text.length <= 300 + 2));

const c = KTA.findContacts("联系电话 13812345678，邮箱 a@b.cn，加我微信");
assert.ok(c.found && c.phones === 1 && c.emails === 1 && c.keywords.includes("微信"));
assert.ok(!KTA.findContacts("今天天气不错").found);
assert.strictEqual(KTA.isExternalDomain(KTA.domainOf("https://zhuanlan.zhihu.com/p/1")), false);

console.log("lib tests passed");
console.log(JSON.stringify(stats, null, 1));
