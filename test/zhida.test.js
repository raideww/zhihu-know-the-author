// Run: node test/zhida.test.js
// Fixture has the shape of GET zhida.zhihu.com/ai_ingress/session/{id}/list as seen on 2026-12-02.
const assert = require("node:assert");
const KTA = require("../lib.js");

const author = (token, name, extra = {}) => ({
  type: "author",
  data: {
    id: "hash-" + token, url_token: token, name, headline: "35+程序员，独立开发",
    is_anonymous: false, user_type: "Normal", author_metrics: "424 关注 · 7379 赞同",
    badge_info: { detail_badges: [{ description: "某领域优秀答主" }] }, ...extra
  }
});

const answerMsg = {
  message_id: "2",
  data: [
    { event: "Init", data: {} },
    { event: "Cards", data: [
      { title: "程序员 35 岁之后有什么出路？", url: "https://www.zhihu.com/answer/111", content_abstract: "去年我 38 岁，加我VX聊", labels: [author("alex", "Alex Xu")] },
      { title: "外部报告", url: "https://example.com/r", content_abstract: "报告", labels: [] },
      { title: "匿名回答", url: "https://www.zhihu.com/answer/333", labels: [author("anon", "匿名用户", { is_anonymous: true })] }
    ] },
    { event: "Answer", data: {
      summary: "门槛存在<cite data-id='5000007'>5000007</cite>。报告<cite data-id='12'>12</cite>，匿名<cite data-id='9'>9</cite>，再次<cite data-id='5000008'>x</cite>",
      cite_dict: {
        "5000007": { card_idx: 0, snippet: "...<highlight>被裁后一半能找到工作</highlight>..." },
        "12": { card_idx: 1, snippet: "" },
        "9": { card_idx: 2, snippet: "" },
        "5000008": { card_idx: 0, snippet: "" }
      }
    } },
    { event: "End", data: {} }
  ]
};
const list = {
  items: [
    { message_type: "ai_tab_summary", send_time: 20, messages: [answerMsg] },
    { message_type: "user_input", send_time: 10, messages: [{ message_id: "1", data: [{ event: "Init", data: {} }] }] }
  ],
  next: "", is_end: true
};

const msgs = KTA.zhidaAnswerMessages(list);
assert.strictEqual(msgs.length, 1);
const cits = KTA.zhidaCitations(msgs[0]);
assert.deepStrictEqual(cits.map((c) => c.cite_id), ["5000007", "12", "9", "5000008"]);
assert.strictEqual(cits[0].author.token, "alex");
assert.strictEqual(cits[0].author.name, "Alex Xu");
assert.deepStrictEqual(cits[0].author.verification, ["某领域优秀答主"]);
assert.strictEqual(cits[0].source.snippet, "...被裁后一半能找到工作...");
assert.strictEqual(cits[1].author, null, "non-Zhihu source has no author");
assert.strictEqual(cits[2].author, null, "anonymous author is skipped");
assert.strictEqual(cits[3].author.token, "alex");

const facts = KTA.zhidaFacts(cits[0]);
assert.strictEqual(facts.answer_id, "111");
assert.strictEqual(facts.author.url_token, "alex");
assert.ok(facts.contacts.keywords.includes("VX"));
assert.ok(facts.cited_by_zhida);

assert.deepStrictEqual(KTA.zhidaCitations(null), []);
console.log("zhida tests passed");
