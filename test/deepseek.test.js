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
  console.log("deepseek tests passed");
})();
