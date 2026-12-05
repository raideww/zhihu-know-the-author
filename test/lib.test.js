// Run: node test/lib.test.js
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
// Validation 06 (A42, A06): 微信 / QQ / 公众号 as ordinary words are not contacts in answer text
for (const t of ["给 HR 发微信要工资，他不回", "用微信支付更方便", "我在微信公众号上看到过这个说法", "QQ音乐会员", "老板在微信群里通知放假"])
  assert.ok(!KTA.findContacts(t).found, t);
// ...but an invitation or an ID still is
for (const t of ["有问题加我VX: abc123", "可以加微信咨询", "微信号 kta2024x", "关注公众号「留学指南」", "QQ：123456789", "私信我领取资料"])
  assert.ok(KTA.findContacts(t).found, t);
// Signatures stay loose: a bare 微信 there is an invitation
assert.ok(KTA.findProfileContacts("留学规划｜微信同名").found);
assert.strictEqual(KTA.isExternalDomain(KTA.domainOf("https://zhuanlan.zhihu.com/p/1")), false);

// ---- 2026-12-02: cases from the live test on Ilya's topics ----

// Signatures that the old contact regex missed (real headlines, IDs shortened)
for (const sig of ["转载回答、文章请私信，购机&咨询联系：moyu6860", "一个喜欢捣鼓家电数码的科研人，合作看简介 alxybz130191",
  "一个小县城的实体店！朋友→_→sss1042015598", "文章下购机咨询", "新势力优选带货", "商务合作请私信"]) {
  assert.ok(KTA.findProfileContacts(sig).found, sig);
}
// Ordinary signatures from the control authors stay clean
for (const sig of ["假烧友，华科在读本科生，偏爱古典类文学，喜欢啃书。", "以不好好说话的方式表明不是硅基",
  "抬杠比打幡挣的多 只怼，拒绝商业互捧", "一个会OLG模型的农业经济学博士生", "3D打印机研发专家 知乎的故事，你可以相信标点符号。",
  "如果回答对你有帮助的话，戳戳你的小手指点个赞哦",
  // Professions and fields that contain seller words, and plain words / dates after a colon
  "国家二级心理咨询师", "专利代理师", "商务英语专业在读", "律师，专注合作协议审查", "心理咨询 | 情感",
  "坐标：Shanghai", "格言：Believe yourself", "更新于：20231201", "擅长领域：Python"]) {
  assert.ok(!KTA.findProfileContacts(sig).found, sig);
}

// Spec words are not brands; product names still are
const names = KTA.extractNames("联想 ThinkBook 14+ 搭载 RTX4060，Ultra5 处理器，Pro 版 32G RAM，1T SSD，HDMI 接口，漫步者 W800NB");
for (const bad of ["Pro", "RTX4060", "Ultra5", "RAM", "SSD", "HDMI"]) assert.ok(!names.has(bad), bad);
for (const good of ["ThinkBook", "W800NB"]) assert.ok(names.has(good), good);

// Professional licences in detail_badges survive the slice
const prof = KTA.normalizeProfile({
  name: "医生",
  badge: [{ description: "优秀答主" }, { description: "盐选作者" }, { description: "知名健康博主" }],
  badge_v2: { detail_badges: [{ description: "医师执业证持证人（消化内科）" }] }
}, "doc");
assert.strictEqual(prof.verification[0], "医师执业证持证人（消化内科）");

// Answers and articles are merged by date; articles are counted
const payload = KTA.buildPayload({
  token: "agent",
  profile: { name: "顾问", headline: "国内的找Kevin（微信：93245678）" },
  history: { paging: { totals: 2 }, data: [
    { content: "<p>答1</p>", question: { id: 1, title: "英国留学中介" }, created_time: 100 },
    { content: "<p>答2</p>", question: { id: 2, title: "英国硕士" }, created_time: 300 }] },
  articles: { paging: { totals: 1 }, data: [{ id: 9, title: "英国留学中介选哪家", content: "<p>UNILINK</p>", created: 200 }] },
  current: null
});
assert.deepStrictEqual(payload.recent_answers.map((a) => a.kind), ["回答", "文章", "回答"]);
assert.strictEqual(payload.history_stats.articles_in_sample, 1);

// #75: articles never push answers out of the sample; at least 5 articles still come along
const mk = (n, t0, card) => Array.from({ length: n }, (_, i) => ({
  content: card && i >= n - 4 ? '<p>好物</p><a data-draft-type="mcn-link-card" href="https://xg.zhihu.com/x">卡</a>' : `<p>答${i}</p>`,
  question: { id: 1000 + i, title: `问题${i}` }, created_time: t0 - i
}));
const arts8 = { paging: { totals: 8 }, data: Array.from({ length: 8 }, (_, i) => ({ id: 50 + i, title: `文章${i}`, content: "<p>文</p>", created: 999 - i })) };
const full = KTA.buildPayload({ token: "s", profile: { name: "卖家" }, history: { data: mk(20, 500, true) }, articles: arts8, current: null });
assert.strictEqual(full.history_stats.answers_in_sample, 20);
assert.strictEqual(full.history_stats.articles_in_sample, 5);
assert.strictEqual(full.recent_answers.filter((a) => a.kind === "回答").length, 20);
assert.strictEqual(full.history_stats.with_product_cards, 4, "all 4 carded answers stay in the sample");
const few = KTA.buildPayload({ token: "a", profile: { name: "写手" }, history: { data: mk(2, 500, false) }, articles: arts8, current: null });
assert.strictEqual(few.history_stats.answers_in_sample, 2);
assert.strictEqual(few.history_stats.articles_in_sample, 8);
assert.strictEqual(payload.history_stats.articles_total_on_profile, 1);
assert.ok(payload.author.contacts_in_profile.length > 0);

// One mcn-link-card in API HTML counts once (checked against a live answer: API 3 = page 3)
assert.strictEqual(KTA.scanHtml('<a data-draft-node="block" data-draft-type="mcn-link-card" data-mcn-id="1"></a>').cards, 1);

console.log("live-case tests passed");
console.log("lib tests passed");
console.log(JSON.stringify(stats, null, 1));
