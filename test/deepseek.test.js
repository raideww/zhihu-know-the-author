// Run: node test/deepseek.test.js  (no network: fetch is mocked)
const assert = require("node:assert");
const DS = require("../deepseek.js");

const reply = (content, status = 200) => async () => ({
  ok: status === 200, status, json: async () => ({ choices: [{ message: { content } }] })
});

(async () => {
  // Markdown fence around JSON no longer costs a retry
  global.fetch = reply('```json\n{"type":"普通用户","confidence":"high","why":"x","signals":[],"badge_fit":null}\n```');
  assert.strictEqual(DS.normalize(await DS.ask({}, "k")).type, "普通用户");

  // badge_fit is kept only when valid
  assert.strictEqual(DS.normalize({ type: "专业人士", badge_fit: "跨领域" }).badge_fit, "跨领域");
  assert.strictEqual(DS.normalize({ type: "专业人士", badge_fit: "maybe" }).badge_fit, null);

  // Error codes the card can explain
  for (const [status, code] of [[401, "dskey"], [402, "dskey"], [429, "dsbusy"], [500, "deepseek"]]) {
    global.fetch = reply("", status);
    await assert.rejects(DS.ask({}, "k"), (e) => e.code === code);
  }
  assert.ok(DS.SYSTEM_PROMPT.includes("current_answer"));
  // The model is offered four types; "无法判断" is only normalize()'s marker for a broken reply
  assert.ok(DS.SYSTEM_PROMPT.includes("类型只能是：普通用户、专业人士、商家或品牌、疑似机构。不要选其他类型。"));
  assert.ok(!DS.SYSTEM_PROMPT.split("badge_fit")[0].includes("无法判断"));
  assert.ok(DS.SYSTEM_PROMPT.includes("新用户，回答较少"));
  assert.ok(DS.SYSTEM_PROMPT.includes("confidence 的标准"));
  assert.ok(DS.SYSTEM_PROMPT.includes("数据互相矛盾时"));
  assert.strictEqual(DS.normalize({ type: "不知道" }).type, "无法判断");
  // A licensed professional with paid consulting in their own field is not a seller
  assert.ok(DS.SYSTEM_PROMPT.includes("例外（优先于上面几条）"));
  assert.ok(DS.SYSTEM_PROMPT.includes('why 里必须写"提供付费咨询"'));
  // New users: a credential keeps 专业人士; a clean history counts as one hard fact; no rule talk to readers
  assert.ok(DS.SYSTEM_PROMPT.includes('选"专业人士"，confidence 为 medium'));
  assert.ok(DS.SYSTEM_PROMPT.includes('选"普通用户"，confidence 为 low'));
  assert.ok(DS.SYSTEM_PROMPT.includes('"最近 10 条及以上回答都没有商业信号"也算一个硬性事实'));
  assert.ok(DS.SYSTEM_PROMPT.includes("不要提到本提示里的规则"));
  // 05.12 (validation 06): a self-described job without a certificate is 普通用户
  assert.ok(DS.SYSTEM_PROMPT.includes("自述有……背景，但没有认证"));
  // 05.12: 51 of 125 live authors have the paid-consultation widget, many with 0: it alone does not change the type
  assert.ok(DS.SYSTEM_PROMPT.includes("单独出现时不改变类型"));
  // Plain words for readers, English copy for the demo
  assert.ok(DS.SYSTEM_PROMPT.includes("不要出现数据里的字段名"));
  const en = DS.normalize({ type: "专业人士", why: "中文", signals: ["a"], why_en: "English", signals_en: ["b"] });
  assert.strictEqual(en.why_en, "English");
  assert.deepStrictEqual(en.signals_en, ["b"]);
  assert.strictEqual(DS.normalize({ type: "专业人士" }).why_en, "");
  // summarize(): ≥ 2 sources of the group per point, n counted by code, quote checked, group of one keeps one "唯一一位" point
  {
    const items = [
      { id: "a1", type: "普通用户", text: "我用了半年，续航真的很顶" }, { id: "a2", type: "普通用户", text: "续航很顶，一天一充" },
      { id: "p1", type: "专业人士", text: "z" }, { id: "s1", type: "商家或品牌", text: "w" }, { id: "u", type: "无法判断", text: "v" }
    ];
    const { input, ids, counts } = DS.summaryInput("q", items);
    assert.strictEqual(input.answers.length, 4); // 无法判断 left out
    const s = DS.normalizeSummary({
      independent: [
        { zh: "两位作者都说续航好", src: [1, 2], quote: "续航真的很顶", basis: "亲身使用" },
        { zh: "只有一位说的", src: [2], quote: "一天一充" },
        { zh: "错组", src: [1, 3] },
        { zh: "引文不在原文", src: [1, 2], quote: "电池容量很大很大", basis: "瞎写" }
      ],
      professional: [{ zh: "专业人士都认为C", src: [3] }, { zh: "建议D", src: [3] }],
      interested: [{ zh: "唯一一位推荐E", src: [4] }],
      note: { zh: "不同", en: "differ" }
    }, input.answers, ids, counts);
    assert.deepStrictEqual(s.independent.map((p) => [p.text, p.n, p.quoted, p.basis]),
      [["两位作者都说续航好", 2, true, "亲身使用"], ["引文不在原文", 2, false, null]]);
    assert.deepStrictEqual(s.independent[0].src, ["a1", "a2"]);
    assert.deepStrictEqual(s.professional.map((p) => p.text), ["唯一一位：建议D"]);
    assert.deepStrictEqual(s.interested.map((p) => p.text), ["唯一一位推荐E"]);
    assert.deepStrictEqual(s.counts, { independent: 2, professional: 1, interested: 1 });
    assert.ok(s.note && s.dropped === 3);
  }
  console.log("deepseek tests passed");
})();

// Paid consultation (知乎付费咨询) from 10 consultations is added to the signals by code, the type stays
{
  const payload = (n) => ({ author: { paid_consult: n == null ? null : { consultations: n, score: 4.9 } } });
  const raw = { type: "商家或品牌", why: "11 张商品卡片", signals: ["a", "b"], signals_en: ["A", "B"] };
  const r = DS.withConsultFact(raw, payload(149));
  assert.deepStrictEqual(r.signals, ["a", "b", "开通知乎付费咨询，已有 149 次"]);
  assert.deepStrictEqual(r.signals_en, ["A", "B", "Offers Zhihu paid consultation, 149 so far"]);
  assert.strictEqual(r.type, "商家或品牌");
  assert.strictEqual(DS.withConsultFact(raw, payload(0)), raw);
  assert.deepStrictEqual(DS.withConsultFact(raw, payload(3)).signals, ["a", "b", "开通知乎付费咨询，已有 3 次"]);
  assert.strictEqual(DS.withConsultFact(raw, payload(null)), raw);
  const said = { ...raw, signals: ["开通知乎付费咨询，已有 149 次"] };
  assert.strictEqual(DS.withConsultFact(said, payload(149)), said);
  const full = DS.withConsultFact({ ...raw, signals: ["1", "2", "3", "4"], signals_en: ["1", "2", "3", "4"] }, payload(20));
  assert.strictEqual(full.signals.length, 4);
  assert.ok(full.signals[3].includes("20"));
}

// A summary point never starts with "多人推荐…": the author count is shown next to it
{
  const answers = [1, 2, 3].map((n) => ({ n, group: "independent", text: "耳机续航很好" }));
  const r = DS.normalizeSummary({ independent: [{ zh: "多人推荐续航长的耳机", en: "x", src: [1, 2], quote: "耳机续航很好", basis: null }] }, answers, ["a", "b", "c"], { independent: 3 });
  assert.strictEqual(r.independent[0].text, "续航长的耳机");
}
console.log("ok consult fact + point start");

// Rule B (team decision, #105): a repeated brand alone is not a commercial relationship
assert.ok(DS.SYSTEM_PROMPT.includes("直接的商业关系"));
assert.ok(DS.SYSTEM_PROMPT.includes("商品卡片只有 1 到 2 张"));
console.log("ok rule B in prompt");

// bare job title without a badge: high is capped at medium; English fields get no Chinese
{
  const pl = (v) => ({ author: { verification: v } });
  const hi = { type: "专业人士", confidence: "high" };
  assert.strictEqual(DS.capUnbadgedPro(hi, pl([])).confidence, "medium");
  assert.strictEqual(DS.capUnbadgedPro(hi, pl(["律师执业证"])), hi);
  assert.strictEqual(DS.capUnbadgedPro({ type: "普通用户", confidence: "high" }, pl([])).confidence, "high");
  const s = DS.scrubEnglish({ why_en: "Seller (引流)", signals_en: ["Steers readers via 引流 posts", "Mentions 西圣 twice", "plain"] });
  assert.ok(![s.why_en, ...s.signals_en].some((t) => /[㐀-鿿]/.test(t)));
  assert.ok(s.signals_en[0].includes("promotion"));
  assert.strictEqual(s.signals_en[2], "plain");
}
assert.ok(DS.SYSTEM_PROMPT.includes("英文里除了放在引号里的人名"));
console.log("ok cap unbadged pro + scrub english");

// an English signal that was all Chinese disappears instead of leaving an empty item
assert.deepStrictEqual(DS.scrubEnglish({ why_en: "x", signals_en: ["只有中文", "ok"] }).signals_en, ["ok"]);
console.log("ok empty scrubbed signal dropped");

// names in quotes stay (Amir's A16 / A09 examples)
{
  const s = DS.scrubEnglish({ why_en: "x", signals_en: ["recommends the '星河' headphone brand", "lists the public account \"小明测评\" for traffic 引流", "全是中文"] });
  assert.strictEqual(s.signals_en[0], "recommends the '星河' headphone brand");
  // apostrophes are not quote marks: the Chinese between "author's" and "it's" is still removed (#114 review)
  const ap = DS.scrubEnglish({ why_en: "the author's bio has 微信号 so it's promotion", signals_en: ["the author’s 主页 says it’s a shop"] });
  assert.ok(!/[\u3400-\u9fff]/.test(ap.why_en), ap.why_en);
  assert.ok(!/[\u3400-\u9fff]/.test(ap.signals_en[0]), ap.signals_en[0]);
  assert.strictEqual(DS.scrubEnglish({ why_en: "sells 'Galaxy' and the author's '星河' brand", signals_en: [] }).why_en, "sells 'Galaxy' and the author's '星河' brand");
  assert.strictEqual(s.signals_en[1], "lists the public account \"小明测评\" for traffic promotion");
  assert.strictEqual(s.signals_en.length, 2);
}
console.log("ok quoted names stay");
