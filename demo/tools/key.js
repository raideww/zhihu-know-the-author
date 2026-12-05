// How the demo tools reach DeepSeek: through the proxy on Alibaba Cloud FC (like the jury build), or
// directly with a key if one is set. The proxy needs the build from this branch (task "translate",
// "reasoning"); an older deployment answers translate with 400 bad_payload.
//
// Proxy: KTA_PROXY_URL + KTA_PROXY_TOKEN, else proxyUrl + proxyToken in the git-ignored config.local.json.
// Key:   DEEPSEEK_API_KEY, else deepseekKey in config.local.json.
const fs = require("fs");
const path = require("path");
const DS = require("../../deepseek.js");

function config() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "config.local.json"), "utf8")); } catch { return {}; }
}

module.exports = function deepseek() {
  const c = config();
  const proxyUrl = process.env.KTA_PROXY_URL || c.proxyUrl;
  const proxyToken = process.env.KTA_PROXY_TOKEN || c.proxyToken;
  const key = process.env.DEEPSEEK_API_KEY || c.deepseekKey;

  if (proxyUrl && proxyToken) {
    const post = async (body) => {
      const res = await fetch(proxyUrl, {
        method: "POST", headers: { "Content-Type": "application/json", "X-KTA-Token": proxyToken }, body: JSON.stringify(body)
      });
      const data = await res.json().catch(() => null);
      if (!data || !data.ok) throw new Error(`proxy ${res.status} ${(data && data.error) || ""}`);
      return data.result;
    };
    return {
      via: "proxy",
      classify: (payload, reasoning) => post({ payload, reasoning }),
      translate: (ai) => post({ task: "translate", ai: { type: ai.type, why: ai.why, signals: ai.signals } }),
      // needs a proxy build with task "summarize" (not deployed yet)
      summarize: (question, items) => post({ task: "summarize", question, items })
    };
  }
  if (key) {
    return {
      via: "key",
      classify: (payload, reasoning) => DS.ask(payload, key, DS.DEFAULT_MODEL, { reasoningEffort: reasoning }),
      translate: (ai) => DS.translateVerdict(ai, key),
      summarize: (question, items, reasoning) => DS.summarize(question, items, key, DS.DEFAULT_MODEL, { reasoningEffort: reasoning })
    };
  }
  console.error("No DeepSeek access: set KTA_PROXY_URL + KTA_PROXY_TOKEN (or proxyUrl / proxyToken in config.local.json)," +
    " or DEEPSEEK_API_KEY.");
  process.exit(1);
};
