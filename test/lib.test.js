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
assert.strictEqual(KTA.isExternalDomain(KTA.domainOf("https://zhuanlan.zhihu.com/p/1")), false);
// 2026-12-05 (validation 06): 微信 / QQ / 公众号 in an ordinary sentence is not a contact
for (const txt of ["你给公司的领导群发一条微信，叙说自己的遭遇", "我还是微信双开，大家都知道微信是占内存的怪物",
  "工资的微信转账记录也都算数", "飞书群、微信、私聊、会议纪要", "进了微信群也没人说话"]) {
  assert.ok(!KTA.findContacts(txt).found, txt);
}
for (const txt of ["有问题加微信 abc12345", "微信：niujin123", "关注公众号【牛津学长】", "微信搜 乐鼠基地", "公众号:CC的安全岛",
  "VX: drxg999", "欢迎私信我", "QQ 123456789", "扫码关注公众号", "公众号/小红书/抖音/微博/头条 同名"]) {
  assert.ok(KTA.findContacts(txt).found, txt);
}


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
const names = KTA.extractNames("联想 ThinkBook 14+ 搭载 RTX4060，Ultra5 处理器，Pro 版 32G RAM，1T SSD，HDMI 接口，漫步者 W800NB；Some people say");
for (const bad of ["Pro", "RTX4060", "Ultra5", "RAM", "SSD", "HDMI", "Some"]) assert.ok(!names.has(bad), bad);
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

// 2026-12-05: Zhihu paid consultation widget reaches the payload
{
  const a = KTA.normalizeProfile({ name: "x", widgets: [{ widgetType: "paid_consult", title: "付费咨询", description: "46 次咨询", score: 5 }] }, "t");
  assert.deepStrictEqual(a.paid_consult, { consultations: 46, score: 5 });
  assert.strictEqual(KTA.normalizeProfile({ name: "y", widgets: [] }, "t").paid_consult, null);
  assert.ok(KTA.PROFILE_INCLUDE.includes("widgets"));
}
