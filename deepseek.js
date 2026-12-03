// DeepSeek call shared by background.js (importScripts) and the Node e2e test (require).

const KTA_DS = (() => {
  const SYSTEM_PROMPT = `你是知乎作者背景核查助手。根据给出的作者资料、当前回答和历史回答统计，判断作者类型并说明理由。只依据给出的数据，不要猜测。

作者类型只能是：普通用户、专业人士、商家或品牌、疑似机构、无法判断。

判断依据：认证信息、个人简介、联系方式（微信、VX、QQ、电话、"咨询""合作""带货"）、商品卡片、外链、在多个回答或文章中反复推荐同一品牌或机构、话题是否高度集中。
当前回答（current_answer）优先：如果当前回答里有商品卡片、多个购物外链，或引导加微信、关注公众号，即使历史记录里没有这些，也要作为直接的商业信号写进理由。
有专业背景本身不算商业利益。证据不足时选"无法判断"。

badge_fit：只有当 author.verification 里有职业认证（如医师、律师、注册会计师）时才填写，判断该认证领域与 current_answer.question 是否一致："对口"、"跨领域"或"无法判断"；没有认证或没有当前问题时填 null。

why 和 signals 是给普通读者看的：用通俗的中文，不要出现数据里的字段名或英文代码（如 with_product_cards、contacts_in_profile、history_stats、headline、top词），而要写成"最近 20 条回答里有 8 条带商品卡片""签名里留了微信"这样的话。
why_en 和 signals_en 是 why 和 signals 的英文翻译，内容一一对应，同样不用字段名。

以 json 格式输出：
{"type":"作者类型","confidence":"low|medium|high","why":"一句话，不超过40字，引用具体数据","signals":["依据1","依据2"],"why_en":"the same sentence in English","signals_en":["evidence 1","evidence 2"],"badge_fit":null}`;

  const TYPES = ["普通用户", "专业人士", "商家或品牌", "疑似机构", "无法判断"];
  const CONFIDENCE = ["low", "medium", "high"];
  const BADGE_FIT = ["对口", "跨领域", "无法判断"];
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
      if (!res.ok) {
        const e = new Error(`DeepSeek ${res.status}`);
        // 401 bad key, 402 no balance, 429 rate limit
        e.code = res.status === 401 || res.status === 402 ? "dskey" : res.status === 429 ? "dsbusy" : "deepseek";
        throw e;
      }
      const data = await res.json();
      const text = String(data.choices[0].message.content || "").trim()
        .replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
      return JSON.parse(text);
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
      signals: Array.isArray(r.signals) ? r.signals.filter((s) => typeof s === "string").slice(0, 4) : [],
      // English for the demo site and EN UI; older recorded verdicts do not have it
      why_en: typeof r.why_en === "string" ? r.why_en.slice(0, 200) : "",
      signals_en: Array.isArray(r.signals_en) ? r.signals_en.filter((s) => typeof s === "string").slice(0, 4) : [],
      badge_fit: BADGE_FIT.includes(r.badge_fit) ? r.badge_fit : null
    };
  }

  return { SYSTEM_PROMPT, TYPES, DEFAULT_MODEL, ask, normalize };
})();

if (typeof module !== "undefined") module.exports = KTA_DS;
