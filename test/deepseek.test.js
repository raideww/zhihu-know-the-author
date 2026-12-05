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
  assert.ok(DS.SYSTEM_PROMPT.includes("例外（优先于上面三条）"));
  assert.ok(DS.SYSTEM_PROMPT.includes('why 里必须写"提供付费咨询"'));
  // New users: a credential keeps 专业人士; a clean history counts as one hard fact; no rule talk to readers
  assert.ok(DS.SYSTEM_PROMPT.includes('选"专业人士"，confidence 为 medium'));
  assert.ok(DS.SYSTEM_PROMPT.includes('选"普通用户"，confidence 为 low'));
  assert.ok(DS.SYSTEM_PROMPT.includes('"最近 10 条及以上回答都没有商业信号"也算一个硬性事实'));
  assert.ok(DS.SYSTEM_PROMPT.includes("不要提到本提示里的规则"));
  // 05.12 (validation 06): a self-described job without a certificate is 普通用户
  assert.ok(DS.SYSTEM_PROMPT.includes("自述有……背景，但没有认证"));
  // Plain words for readers, English copy for the demo
  assert.ok(DS.SYSTEM_PROMPT.includes("不要出现数据里的字段名"));
  const en = DS.normalize({ type: "专业人士", why: "中文", signals: ["a"], why_en: "English", signals_en: ["b"] });
  assert.strictEqual(en.why_en, "English");
  assert.deepStrictEqual(en.signals_en, ["b"]);
  assert.strictEqual(DS.normalize({ type: "专业人士" }).why_en, "");
  console.log("deepseek tests passed");
})();
