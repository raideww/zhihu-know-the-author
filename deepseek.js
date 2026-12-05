// DeepSeek call shared by background.js (importScripts) and the Node e2e test (require).

const KTA_DS = (() => {
  const SYSTEM_PROMPT = `你是知乎作者背景核查助手。根据给出的作者资料、当前回答和历史回答统计，判断作者类型并说明理由。只依据给出的数据，不要猜测。

类型只能是：普通用户、专业人士、商家或品牌、疑似机构。不要选其他类型。
- 普通用户：个人，没有商业信号。
- 专业人士：有职业认证（verification 里的认证），或简介、签名里明确写出执业资格或证书（如执业医师、律师、法律职业资格、注册会计师、持牌顾问），并且没有商业信号。
  只是自述职业或从业年限（设计师、工长、程序员、旅行博主、银行工作、大厂经历、"从业十年"）而没有认证或证书的，选"普通用户"，why 里可以写"自述有……背景，但没有认证"。
- 商家或品牌：自己卖货、带货，或为商品、店铺、付费服务导流的个人或账号。
- 疑似机构：反复为同一家机构（留学中介、培训、医院、公司等）导流，或本身是机构号。

判断依据：认证信息、个人简介、联系方式（微信、VX、QQ、电话、"咨询""合作""带货"）、商品卡片、外链、在多个回答或文章中反复推荐同一品牌或机构、话题是否高度集中、是否签约 MCN 机构（mcn_company，说明有商业合作，是一个商业信号，但单独出现时 confidence 最高为 medium）。
当前回答（current_answer）优先：如果当前回答里有商品卡片、多个购物外链，或引导加微信、私信、关注公众号，即使历史记录里没有这些，也要作为直接的商业信号写进理由。

商业信号优先于专业背景。有专业背景本身不算商业利益；但只要出现以下任一情况，就选"商家或品牌"或"疑似机构"，即使作者有认证（可以在理由里写"有专业背景，但……"）：
- 最近 20 条回答里有 4 条及以上带商品卡片；
- 简介或签名在引流：公众号、付费咨询、私信咨询、合作联系方式；
- 当前回答带商品卡片或购物外链，并引导私信、加微信或购买。
例外（优先于上面三条）：有职业认证或执业资格的人，简介或签名里的付费咨询、问诊、门诊预约只针对自己专业领域，并且没有商品卡片、没有反复推荐同一品牌或机构、当前回答也没有推荐他人的课程或机构时，这不算引流，仍选"专业人士"，why 里必须写"提供付费咨询"。
没有任何商业信号、且最近回答有 5 条及以上时：有职业认证或执业资格选"专业人士"，否则选"普通用户"。
最近回答少于 5 条、又没有任何商业信号时：有职业认证或执业资格选"专业人士"，confidence 为 medium；否则选"普通用户"，confidence 为 low，why 里写明"新用户，回答较少（只有 N 条）"。少于 5 条但有商业信号时，照常按商业信号判断。

confidence 的标准：
high：至少两个不同的硬性事实（商品卡片、签名里的合作联系方式、机构号、同一品牌反复出现、职业认证；"最近 10 条及以上回答都没有商业信号"也算一个硬性事实）一致，且最近回答不少于 10 条；
medium：只有一个硬性事实，或事实互相矛盾，或最近回答 5–9 条；
low：最近回答少于 5 条（有认证或执业资格的新用户除外，见上面），或只能根据文字语气等软性迹象判断。
最近回答少于 5 条时，confidence 最高为 medium。
数据互相矛盾时（例如有职业认证又有商业信号，或历史没有商业信号而当前回答有），仍按上面的规则选类型，confidence 最高为 medium，理由里写出互相矛盾的两个事实。

badge_fit：只有当 author.verification 里有职业认证（如医师、律师、注册会计师）时才填写，判断该认证领域与 current_answer.question 是否一致："对口"、"跨领域"或"无法判断"；没有认证或没有当前问题时填 null。

why 和 signals 是给普通读者看的：用通俗的中文，不要出现数据里的字段名或英文代码（如 with_product_cards、contacts_in_profile、history_stats、headline、top词），而要写成"最近 20 条回答里有 8 条带商品卡片""签名里留了微信"这样的话。
why 和 signals 直接写事实，不要提到本提示里的规则（不要写"例外""规则""条件"之类的说法）。
why_en 和 signals_en 是 why 和 signals 的英文翻译，内容一一对应，同样不用字段名。

以 json 格式输出：
{"type":"作者类型","confidence":"low|medium|high","why":"一句话，不超过40字，引用具体数据","signals":["依据1","依据2"],"why_en":"the same sentence in English","signals_en":["evidence 1","evidence 2"],"badge_fit":null}`;

  // "无法判断" is not offered to the model: it marks a broken reply, and the card shows it as an error
  const TYPES = ["普通用户", "专业人士", "商家或品牌", "疑似机构", "无法判断"];
  const CONFIDENCE = ["low", "medium", "high"];
  const BADGE_FIT = ["对口", "跨领域", "无法判断"];
  // As of 2026-12-01 /models lists deepseek-flash and deepseek-v4-pro; deepseek-chat hung for 40 s.
  const DEFAULT_MODEL = "deepseek-flash";
  const TIMEOUT_MS = 25000;

  // One retry: on 2026-12-01 one of 18 calls returned content that was not valid JSON.
  // opts.reasoningEffort: "low" (default, the extension) or "medium" / "high" for prompt evaluation
  async function ask(payload, apiKey, model = DEFAULT_MODEL, opts = {}) {
    try {
      return await askOnce(SYSTEM_PROMPT, payload, apiKey, model, opts);
    } catch (e) {
      if (!(e instanceof SyntaxError)) throw e;
      return askOnce(SYSTEM_PROMPT, payload, apiKey, model, opts);
    }
  }

  // Separate request that only translates a recorded verdict's text, for verdicts made before the
  // prompt asked for why_en / signals_en (demo site). The type and confidence are not touched.
  const TRANSLATE_PROMPT = `把知乎作者核查结果翻译成通俗的英文，给不懂中文的读者看。只翻译，不增删内容，不改变判断。
数据里的字段名或英文代码（如 repeated_names、verification、product_cards、contacts、external_links、with_product_cards）要改写成普通说法，例如 "no brand is named repeatedly"、"no verification badge"、"product cards"。
以 json 格式输出：{"why_en":"...","signals_en":["...", "..."]}，signals_en 与输入的 signals 一一对应。`;

  async function translateVerdict(ai, apiKey, model = DEFAULT_MODEL) {
    const input = { type: ai.type, why: ai.why, signals: ai.signals };
    const r = await askOnce(TRANSLATE_PROMPT, input, apiKey, model, {});
    return {
      why_en: typeof r.why_en === "string" ? r.why_en.slice(0, 200) : "",
      signals_en: Array.isArray(r.signals_en) ? r.signals_en.filter((x) => typeof x === "string").slice(0, 4) : []
    };
  }

  async function askOnce(system, payload, apiKey, model, opts) {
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
          // flash models reason first; reasoning tokens count towards max_tokens. With 2000 the reasoning
          // sometimes used it all and the content came back empty (3 of 26 cases on 2026-12-03).
          reasoning_effort: opts.reasoningEffort || "low",
          max_tokens: 4000,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: system },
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

  return { SYSTEM_PROMPT, TYPES, DEFAULT_MODEL, ask, translateVerdict, normalize };
})();

if (typeof module !== "undefined") module.exports = KTA_DS;
