// DeepSeek call shared by background.js (importScripts) and the Node e2e test (require).

const KTA_DS = (() => {
  const SYSTEM_PROMPT = `你是知乎作者背景核查助手。根据给出的作者资料、当前回答和历史回答统计，判断作者类型并说明理由。只依据给出的数据，不要猜测。

类型只能是：普通用户、专业人士、商家或品牌、疑似机构。不要选其他类型。
- 普通用户：个人，没有商业信号。
- 专业人士：有职业认证（verification 里的认证），或简介、签名里明确写出执业资格或证书（必须有"执业证""资格证""持证""证书"一类的字样，如执业医师证、律师执业证、法律职业资格证、注册会计师证、持牌顾问），并且没有商业信号。
  只在头衔或简介里写职业名称（"律师""医生""某某律所律师""会计师"）、verification 为空、也没有证书字样的，同样只是自述职业，选"普通用户"。
  只是自述职业或从业年限（设计师、工长、程序员、旅行博主、银行工作、大厂经历、"从业十年"）而没有认证或证书的，选"普通用户"，why 里可以写"自述有……背景，但没有认证"。
- 商家或品牌：自己卖货、带货，或为商品、店铺、付费服务导流的个人或账号。
- 疑似机构：反复为同一家机构（留学中介、培训、医院、公司等）导流，或本身是机构号。

判断依据：认证信息、个人简介、联系方式（微信、VX、QQ、电话、"咨询""合作""带货"）、商品卡片、外链、在多个回答或文章中反复推荐同一品牌或机构、话题是否高度集中、是否签约 MCN 机构（mcn_company，说明有商业合作，是一个商业信号，但单独出现时 confidence 最高为 medium）。
当前回答（current_answer）优先：如果当前回答里有商品卡片、多个购物外链，或引导加微信、私信、关注公众号，即使历史记录里没有这些，也要作为直接的商业信号写进理由。

商业信号优先于专业背景。有专业背景本身不算商业利益；但只要出现以下任一情况，就选"商家或品牌"或"疑似机构"，即使作者有认证（可以在理由里写"有专业背景，但……"）：
- 最近 20 条回答里有 4 条及以上带商品卡片；
- 简介或签名在引流：公众号、付费咨询、私信咨询、合作联系方式；
- 当前回答带商品卡片或购物外链，并引导私信、加微信或购买。
知乎付费咨询（author.paid_consult，consultations 是已完成的咨询次数）：很多普通答主也开通了这个功能，所以它本身不决定类型，也不算引流。consultations 大于 0 时，在 why 或 signals 里写出"开通知乎付费咨询，已有 N 次"（这一条由程序补写，是中性的事实）；它可以和上面的商业信号一起作为依据，但单独出现时不改变类型。consultations 为 0 时不要提。
直接的商业关系：卖货或带货的证据（商品卡片 3 张及以上，或商品卡片加联系方式）、自己的店铺、网站、诊所或机构、联系方式或"私信我""可以帮你""欢迎咨询"一类的邀请、机构号、MCN、付费服务。只是在多个回答里反复提到同一个品牌、网站、机构或诊所，而没有任何直接的商业关系时，这只是个人偏好，不算引流：选"普通用户"，confidence 最高 medium，why 里写"多次提到 X"即可。商品卡片只有 1 到 2 张且没有其他商业信号时，同样不算。
例外（优先于上面几条）：有职业认证或执业资格的人，简介或签名里的付费咨询、知乎付费咨询、问诊、门诊预约只针对自己专业领域，并且没有商品卡片、没有反复推荐同一品牌或机构、当前回答也没有推荐他人的课程或机构时，这不算引流，仍选"专业人士"，why 里必须写"提供付费咨询"。
没有任何商业信号、且最近回答有 5 条及以上时：有职业认证或执业资格选"专业人士"，否则选"普通用户"。
最近回答少于 5 条、又没有任何商业信号时：有职业认证或执业资格选"专业人士"，confidence 为 medium；否则选"普通用户"，confidence 为 low，why 里写明"新用户，回答较少（只有 N 条）"。少于 5 条但有商业信号时，照常按商业信号判断。

confidence 的标准：
high：至少两个不同的硬性事实（商品卡片、签名里的合作联系方式、机构号、职业认证；同一品牌反复出现只有同时满足上面"直接的商业关系"时才算；"最近 10 条及以上回答都没有商业信号"也算一个硬性事实）一致，且最近回答不少于 10 条；
medium：只有一个硬性事实，或事实互相矛盾，或最近回答 5–9 条；
low：最近回答少于 5 条（有认证或执业资格的新用户除外，见上面），或只能根据文字语气等软性迹象判断。
最近回答少于 5 条时，confidence 最高为 medium。
数据互相矛盾时（例如有职业认证又有商业信号，或历史没有商业信号而当前回答有），仍按上面的规则选类型，confidence 最高为 medium，理由里写出互相矛盾的两个事实。

badge_fit：只有当 author.verification 里有职业认证（如医师、律师、注册会计师）时才填写，判断该认证领域与 current_answer.question 是否一致："对口"、"跨领域"或"无法判断"；没有认证或没有当前问题时填 null。

why 和 signals 是给普通读者看的：用通俗的中文，不要出现数据里的字段名或英文代码（如 with_product_cards、contacts_in_profile、history_stats、headline、top词），而要写成"最近 20 条回答里有 8 条带商品卡片""签名里留了微信"这样的话。
why 和 signals 直接写事实，不要提到本提示里的规则（不要写"例外""规则""条件"之类的说法）。
why_en 和 signals_en 是 why 和 signals 的英文翻译，内容一一对应，同样不用字段名。英文里除了放在引号里的人名、品牌名、账号名，不能出现汉字（如"引流"要译成 promotion / steering readers to a seller）。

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
    let raw;
    try {
      raw = await askOnce(SYSTEM_PROMPT, payload, apiKey, model, opts);
    } catch (e) {
      if (!(e instanceof SyntaxError)) throw e;
      raw = await askOnce(SYSTEM_PROMPT, payload, apiKey, model, opts);
    }
    return scrubEnglish(capUnbadgedPro(withConsultFact(raw, payload), payload));
  }

  // A "professional" needs a badge or a licence in the text. With an empty verification list the model sometimes
  // trusts a bare job title ("律师") in the headline: such a verdict is capped at medium (Amir's live test, 05.12).
  function capUnbadgedPro(raw, payload) {
    if (!raw || typeof raw !== "object" || raw.type !== "专业人士" || raw.confidence !== "high") return raw;
    const v = payload && payload.author && payload.author.verification;
    return Array.isArray(v) && v.length === 0 ? { ...raw, confidence: "medium" } : raw;
  }

  // A raw "引流" leaked into signals_en. Known words are translated; Chinese outside quotes is dropped.
  // Names, brands and accounts in quotes ("小明测评") stay as written.
  const EN_WORDS = { "引流": "promotion", "带货": "affiliate selling", "私信": "private messages", "付费咨询": "paid consultation" };
  const CJK = /[\u3400-\u9fff]/;
  function scrubEn(t) {
    if (typeof t !== "string" || !CJK.test(t)) return t;
    let o = t;
    for (const [k, v] of Object.entries(EN_WORDS)) o = o.split(k).join(v);
    // names, brands and accounts inside quotes stay as written; Chinese outside quotes is dropped.
    // A single quote counts only when it is not inside a word: "author's ... it's" is two apostrophes, not a quote.
    return o.split(/((?:"[^"]*"|(?<![A-Za-z])'[^']*'(?![A-Za-z])|“[^”]*”|(?<![A-Za-z])‘[^’]*’(?![A-Za-z])|「[^」]*」))/)
      .map((part, k) => (k % 2 ? part : part.replace(/[\u3400-\u9fff]+/g, "")))
      .join("").replace(/\s{2,}/g, " ").replace(/\s+([,.;:])/g, "$1").trim();
  }
  function scrubEnglish(raw) {
    if (!raw || typeof raw !== "object") return raw;
    return {
      ...raw,
      why_en: scrubEn(raw.why_en),
      signals_en: Array.isArray(raw.signals_en) ? raw.signals_en.map(scrubEn).filter(Boolean) : raw.signals_en
    };
  }

  // Zhihu paid consultation (知乎付费咨询) from 1 consultation is a fact from the profile, so the code
  // adds it to the signals itself: the model skipped it when other signals were enough (Amir's live test, 05.12).
  // The type is not touched; the fact never decides it alone (see the prompt).
  const CONSULT_MIN = 1;
  function withConsultFact(raw, payload) {
    const pc = payload && payload.author && payload.author.paid_consult;
    const n = pc && Number(pc.consultations);
    if (!raw || typeof raw !== "object" || !(n >= CONSULT_MIN)) return raw;
    const zh = Array.isArray(raw.signals) ? raw.signals.filter((s) => typeof s === "string") : [];
    if (zh.some((s) => s.includes("付费咨询")) || String(raw.why || "").includes("付费咨询")) return raw;
    const en = Array.isArray(raw.signals_en) ? raw.signals_en.filter((s) => typeof s === "string") : [];
    const aligned = en.length === zh.length;
    return {
      ...raw,
      signals: [...zh.slice(0, 3), `开通知乎付费咨询，已有 ${n} 次`],
      signals_en: aligned ? [...en.slice(0, 3), `Offers Zhihu paid consultation, ${n} so far`] : en
    };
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

  // What each group of authors says under one question (question panel, after the verdicts).
  // Groups: independent = 普通用户, professional = 专业人士, interested = 商家或品牌 / 疑似机构.
  // Every point must cite the answers it comes from (src = the item numbers n); code drops points whose
  // sources are missing or belong to another group, and groups with fewer than 2 authors get no points.
  const SUMMARY_PROMPT = `你是知乎问题页的回答汇总助手。输入是同一个问题下若干回答的开头部分，每条有编号 n 和作者分组 group：
independent（普通用户）、professional（专业人士）、interested（商家、品牌或机构）。group_counts 是每组的作者数。
任务：分别概括每一组作者在这个问题上说了什么、推荐了什么，让读者一眼看到不同的声音和具体的建议。

规则：
- 只写回答里明确写出的内容。不加你自己的建议、评价、常识或推断。
- 一条要点只写一个观点，并且必须有至少 2 位同组作者都这样说（src 至少 2 个，只能用该组的编号）。只有一位作者说的观点不要写。
- 例外：只有 1 位作者的组最多写 1 条，以"唯一一位"开头（英文以 "The only ..." 开头）。
- 每条要点要包含一个具体的东西：一个型号、一个价格或一个条件（例如"续航""公立三甲医院""欠薪超三个月"）。最多写 1 个型号或价格，必须原样出自 src 里的回答。说不出具体内容的空话（如"按需求选择"）不要写。
- 如果同组作者在同一件事上意见相反，可以写一条以"分歧："开头的要点，src 写双方的编号。
- 要点文字里不要出现输入的编号（如"1建议""7认为"），用"有人……，有人……"。
- 要点已经放在各组的卡片里，开头不要再写"普通用户""专业人士""品牌与机构""两位""多位""多人""很多人""不少人""大家"，也不要写"推荐"开头的概括，直接写内容（人数由 src 计算，界面上会显示）。
- 每组最多 3 条，按说这话的作者人数从多到少排列。每条不超过 40 个字（英文不超过 25 个词）。
- quote：从 src 里任意一个回答中原样摘一句话片段（6 到 15 个字，一字不改），证明这条要点出自回答。
- basis：这条要点的依据，只能是 "亲身使用"（作者说自己用过、做过）、"参数对比"（比较规格、价格、数据）或 "推广自家"（推荐自己的产品、店铺、课程或服务），判断不了就写 null。
- 不复述药物或保健品的剂量、用法，只写"有作者提到某某"。
- 不判断哪组更可信，不说谁在卖货，所有组语气一样。
- 文字里称呼各组只用：普通用户、专业人士、品牌与机构（英文 regular users / professionals / brands and organizations），不要写 independent、interested、商家、兴趣组。
- note：一句话写出各组之间一个一致的地方和一个不同的地方，不超过 60 字；只比较输入里出现的组，没有可比的内容就留空。
- 每条要点和 note 同时给出通俗英文 en。

以 json 格式输出：{"independent":[{"zh":"...","en":"...","src":[1,3],"quote":"...","basis":"亲身使用"}],"professional":[],"interested":[],"note":{"zh":"...","en":"..."}}`;

  const GROUP_OF = { "普通用户": "independent", "专业人士": "professional", "商家或品牌": "interested", "疑似机构": "interested" };
  const GROUPS = ["independent", "professional", "interested"];
  const SUMMARY_MAX_ITEMS = 50;
  const SUMMARY_TEXT_CHARS = 500;

  // items: [{ id, type, text }] — id = the answer id in the panel (any unique value), text = facts.text.
  // Returns { independent: [{ text, en, src }], professional: [...], interested: [...],
  //           counts: { independent, professional, interested }, note: { text, en } | null, dropped }.
  // src holds the items' ids. The model sees short numbers 1..k instead of ids; code maps them back.
  async function summarize(question, items, apiKey, model = DEFAULT_MODEL, opts = {}) {
    const { input, ids, counts } = summaryInput(question, items);
    if (!input.answers.length) return normalizeSummary({}, input.answers, ids, counts);
    // the reasoning counts towards max_tokens: with 4000 seven of ten summaries were cut mid-JSON (05.12)
    const o = { timeoutMs: 60000, maxTokens: 8000, ...opts };
    let raw;
    try { raw = await askOnce(SUMMARY_PROMPT, input, apiKey, model, o); } catch (e) {
      if (!(e instanceof SyntaxError)) throw e;
      raw = await askOnce(SUMMARY_PROMPT, input, apiKey, model, o);
    }
    return normalizeSummary(raw, input.answers, ids, counts);
  }

  function summaryInput(question, items) {
    const ids = [];
    const answers = [];
    for (const it of items || []) {
      if (!GROUP_OF[it.type] || !it.text || answers.length >= SUMMARY_MAX_ITEMS) continue;
      ids.push(it.id != null ? it.id : it.n);
      answers.push({ n: answers.length + 1, group: GROUP_OF[it.type], text: String(it.text).replace(/\s+/g, " ").slice(0, SUMMARY_TEXT_CHARS) });
    }
    const counts = {};
    for (const a of answers) counts[a.group] = (counts[a.group] || 0) + 1;
    return { input: { question: String(question || "").slice(0, 100), group_counts: counts, answers }, ids, counts };
  }

  const BASIS = ["亲身使用", "参数对比", "推广自家"];
  const squash = (t) => String(t || "").replace(/[\s，。、,.!！?？“”"'「」]/g, "");

  // Points come back as { text, en, n, basis, src, quoted }. n = number of sources (counted here, not by the model).
  // A point needs ≥ 2 sources of its own group (Amazon-style highlights); a group of one keeps one "唯一一位" point.
  // quoted = the model's quote really is in one of the cited answers (checked here; the eval reports the share).
  function normalizeSummary(raw, answers, ids, counts = {}) {
    const r = raw && typeof raw === "object" ? raw : {};
    const byN = new Map(answers.map((a) => [a.n, a]));
    const out = { counts: {}, note: null, dropped: 0 };
    for (const g of GROUPS) {
      const count = counts[g] != null ? counts[g] : answers.filter((a) => a.group === g).length;
      const points = [];
      for (const p of Array.isArray(r[g]) ? r[g] : []) {
        const ns = [...new Set((Array.isArray(p && p.src) ? p.src : []).map(Number).filter((n) => (byN.get(n) || {}).group === g))];
        let text = p && typeof p.zh === "string" ? p.zh.slice(0, 60) : "";
        text = text.replace(/^(很多人|不少人|多位|多人|大家)(都)?(推荐|认为|觉得|提到|说)?[：:，,]?/, "");
        const single = count === 1;
        const ok = text && ns.length && (single ? !/都|多位|大家|普遍/.test(text) : ns.length >= 2);
        if (!ok || points.length >= (single ? 1 : 3)) { out.dropped++; continue; }
        let en = typeof p.en === "string" ? p.en.slice(0, 160) : "";
        if (single && !/^唯一/.test(text)) {
          text = `唯一一位：${text}`;
          if (en && !/^(the only|only one)\b/i.test(en)) en = `Only one: ${en}`;
        }
        const q = squash(p.quote);
        const quoted = q.length >= 4 && ns.some((n) => squash(byN.get(n).text).includes(q));
        points.push({ text, en, n: ns.length, basis: BASIS.includes(p.basis) ? p.basis : null, src: ns.map((n) => ids[n - 1]), quoted });
      }
      points.sort((x, y) => y.n - x.n);
      out[g] = points;
      out.counts[g] = count;
    }
    const note = r.note && typeof r.note === "object" ? r.note : {};
    // a comparison needs at least two groups that say something
    if (GROUPS.filter((g) => out[g].length).length >= 2 && typeof note.zh === "string" && note.zh) {
      out.note = { text: note.zh.slice(0, 80), en: typeof note.en === "string" ? note.en.slice(0, 200) : "" };
    }
    return out;
  }


  async function askOnce(system, payload, apiKey, model, opts) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs || TIMEOUT_MS);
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
          max_tokens: opts.maxTokens || 4000,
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

  return { SYSTEM_PROMPT, SUMMARY_PROMPT, withConsultFact, capUnbadgedPro, scrubEnglish, TYPES, DEFAULT_MODEL, ask, translateVerdict, normalize, summarize, summaryInput, normalizeSummary };
})();

if (typeof module !== "undefined") module.exports = KTA_DS;
