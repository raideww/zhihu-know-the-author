// DeepSeek call shared by background.js (importScripts) and the Node e2e test (require).

const KTA_DS = (() => {
  const SYSTEM_PROMPT = `你是知乎作者背景核查助手。根据给出的作者资料、当前回答和历史回答统计，判断作者类型并说明理由。只依据给出的数据，不要猜测。

作者类型只能是：普通用户、专业人士、商家或品牌、疑似机构、无法判断。

判断依据：认证信息、个人简介、联系方式（微信、VX、QQ、电话）、商品卡片、外链、在多个回答中反复推荐同一品牌或机构、话题是否高度集中、是否只讲优点不讲缺点。
有专业背景本身不算商业利益。证据不足时选"无法判断"。

以 json 格式输出：
{"type":"作者类型","confidence":"low|medium|high","why":"一句话，不超过40字，引用具体数据","signals":["依据1","依据2"]}`;

  const TYPES = ["普通用户", "专业人士", "商家或品牌", "疑似机构", "无法判断"];
  const CONFIDENCE = ["low", "medium", "high"];
  // As of 2026-12-01 /models lists deepseek-flash and deepseek-v4-pro; deepseek-chat hung for 40 s.
  const DEFAULT_MODEL = "deepseek-flash";
  const TIMEOUT_MS = 25000;

  // One retry: on 2026-12-01 one of 18 calls returned content that was not valid JSON.
  async function ask(payload, apiKey, model = DEFAULT_MODEL) {
    try {
      return await askOnce(payload, apiKey, model);
    } catch (e) {
      if (!(e instanceof SyntaxError)) throw e;
      return askOnce(payload, apiKey, model);
    }
  }

  async function askOnce(payload, apiKey, model) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch("https://api.deepseek.com/chat/completions", {
        method: "POST",
        signal: ctrl.signal,
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          // flash models reason first; reasoning tokens count towards max_tokens
          reasoning_effort: "low",
          max_tokens: 2000,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: JSON.stringify(payload) }
          ]
        })
      });
      if (!res.ok) throw new Error(`DeepSeek ${res.status}`);
      const data = await res.json();
      return JSON.parse(data.choices[0].message.content);
    } finally {
      clearTimeout(timer);
    }
  }

  function normalize(raw) {
    const r = raw && typeof raw === "object" ? raw : {};
    return {
      type: TYPES.includes(r.type) ? r.type : "无法判断",
      confidence: CONFIDENCE.includes(r.confidence) ? r.confidence : "low",
      why: typeof r.why === "string" ? r.why.slice(0, 80) : "",
      signals: Array.isArray(r.signals) ? r.signals.filter((s) => typeof s === "string").slice(0, 4) : []
    };
  }

  return { SYSTEM_PROMPT, TYPES, DEFAULT_MODEL, ask, normalize };
})();

if (typeof module !== "undefined") module.exports = KTA_DS;
