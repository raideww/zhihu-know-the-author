// Shared by content.js (www.zhihu.com) and zhida.js (zhida.zhihu.com):
// Zhihu request queue, author analysis with cache, and the result card.
/* global KTA */

// fetchRaw(url) -> Promise<{ status, contentType, body }>, url is absolute https://www.zhihu.com/...
// lang: "zh" (extension) or "en" (demo site toggle); only the card's own words change, Zhihu data stays as is.
// Where the research runs:
//   remote: true    content scripts: analyzeAuthor asks the service worker (background.js), which runs one
//                   engine for all tabs: one Zhihu rate limit, one in-flight map, results streamed back.
//   remote: false   the engine itself (service worker; demo site on recorded data).
// analyzeRaw(payload) -> {ok, result} | {ok: false, error}: the DeepSeek call (default: ask the service worker).
// preflight(): throws a KtaError before any Zhihu request when the analysis cannot run (no key).
function createKtaCore(fetchRaw, { lang: initialLang = "zh", gapMs, remote = false, analyzeRaw, preflight, aiConcurrency = 4 } = {}) {
  let lang = initialLang;
  const EN = {
    "读取作者资料…": "Reading the author's profile…",
    "读取最近回答…": "Reading recent answers…",
    "读取最近文章…": "Reading recent articles…",
    "AI 分析中…": "AI is analysing…",
    "普通用户": "Ordinary user", "专业人士": "Professional", "商家或品牌": "Seller or brand",
    "疑似机构": "Likely an agency", "无法判断": "Can't tell",
    "依据": "Evidence", "较少": "thin", "一般": "some", "充分": "strong",
    "真实使用体验，未发现卖货或导流": "First-hand experience, no selling found",
    "专业视角，有相关职业背景": "Expert view, relevant professional background",
    "卖家视角，推荐可能偏向自家商品": "Seller's view, may favour their own products",
    "机构视角，可能在为某家机构引流": "Agency view, may steer readers to one organisation",
    "缓存": "cached", "作者主页 ›": "Author profile ›", "认证与问题": "Credential vs question",
    "对口": "matches", "跨领域": "different field",
    "未翻译": "AI explanation in Chinese only (recorded before English output)"
  };
  const L = (zh) => (lang === "en" && EN[zh]) || zh;

  const ZHIHU = "https://www.zhihu.com";
  const CACHE_TTL = 24 * 3600 * 1000;
  // The demo site replays recorded data and uses a shorter gap. setZhihuGap: live speed test only
  // (validation 06: the gap is ~3 s of the ~4.6 s per author; a smaller one is unverified and risks a 403).
  let ZHIHU_GAP_MS = gapMs ?? 1500;
  const BLOCK_MS = 15 * 60 * 1000;
  const HISTORY_LIMIT = 20;

  const MSG = {
    blocked: "知乎暂时限制了请求，请稍后再试",
    deepseek: "分析失败，请重试",
    zhihu: "读取作者资料失败，请重试",
    history: "作者历史没有加载出来，请重试",
    nokey: "还没有设置 DeepSeek API Key",
    anon: "匿名回答，无法查看作者背景",
    unsupported: "知乎不允许插件读取这类数据",
    dskey: "DeepSeek Key 无效或余额不足",
    dsbusy: "DeepSeek 繁忙，请稍后重试",
    dstimeout: "DeepSeek 超时，请重试"
  };

  class KtaError extends Error {
    constructor(code, detail) { super(code); this.code = code; this.detail = detail; }
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------- Zhihu request queue: 1 request / 1.5 s, stop 15 min after 403 ----------
  // A priority queue, so an author the user clicked goes ahead of a batch ("全部分析") or a prefetch.
  // The gap is waited first and the job picked after it, so a click that arrives during the gap wins.
  // After a 403 every queued request fails at once instead of each waiting its turn.
  const PRIORITY = { prefetch: -1, batch: 0, click: 1 };
  const queue = []; // { prio, seq, token, run, resolve, reject }
  let queueSeq = 0;
  let pumping = false;
  let lastAt = 0;

  async function blockedNow() {
    const { ktaBlockUntil = 0 } = await chrome.storage.local.get("ktaBlockUntil");
    return Date.now() < ktaBlockUntil;
  }

  async function pump() {
    if (pumping) return;
    pumping = true;
    try {
      while (queue.length) {
        if (await blockedNow()) {
          for (const job of queue.splice(0)) job.reject(new KtaError("blocked"));
          break;
        }
        const wait = lastAt + ZHIHU_GAP_MS - Date.now();
        if (wait > 0) await sleep(wait);
        if (!queue.length) break;
        let best = 0;
        for (let i = 1; i < queue.length; i++) {
          const a = queue[i], b = queue[best];
          if (a.prio > b.prio || (a.prio === b.prio && a.seq < b.seq)) best = i;
        }
        const job = queue.splice(best, 1)[0];
        lastAt = Date.now();
        try { job.resolve(await job.run()); } catch (e) { job.reject(e); }
      }
    } finally {
      pumping = false;
    }
  }

  // A click on an author whose requests already wait at batch priority moves them up.
  function bump(token, prio) {
    for (const job of queue) if (job.token === token && job.prio < prio) job.prio = prio;
  }

  // optional: a 403 means "not available" for this call only and never blocks other requests
  function zhihuFetchJson(path, { optional = false, token = null, prio = PRIORITY.click } = {}) {
    const run = async () => {
      const res = await fetchRaw(ZHIHU + path);
      if (res.status === 403) {
        // 10003 "请升级客户端" = a signed endpoint (e.g. /api/v4/articles/{id}), not a rate limit:
        // do not stop all requests for 15 minutes.
        if (optional || /"code"\s*:\s*10003/.test(String(res.body || ""))) throw new KtaError("unsupported", path);
        await chrome.storage.local.set({ ktaBlockUntil: Date.now() + BLOCK_MS });
        throw new KtaError("blocked");
      }
      if (!(res.status >= 200 && res.status < 300)) throw new KtaError("zhihu", res.status);
      return (res.contentType || "").includes("json") ? JSON.parse(res.body) : res.body;
    };
    return new Promise((resolve, reject) => {
      queue.push({ prio, seq: queueSeq++, token, run, resolve, reject });
      pump();
    });
  }

  // ---------- DeepSeek pool: up to aiConcurrency calls at once ----------
  // Zhihu is one request at a time; the model is the slow step, so it runs while the next author loads.
  let aiActive = 0;
  const aiWaiting = [];
  async function withAiSlot(fn) {
    while (aiActive >= aiConcurrency) await new Promise((r) => aiWaiting.push(r));
    aiActive++;
    try { return await fn(); } finally {
      aiActive--;
      const next = aiWaiting.shift();
      if (next) next();
    }
  }
  const askModel = analyzeRaw || ((payload) => chrome.runtime.sendMessage({ type: "kta:analyze", payload }));

  // ---------- Profile, answers, articles ----------
  async function fetchProfile(token, q) {
    try {
      return await zhihuFetchJson(KTA.profileUrl(token), q);
    } catch (e) {
      if (e.code === "blocked") throw e;
      // Fallback: profile page initialData
      const html = await zhihuFetchJson(`/people/${encodeURIComponent(token)}`, q);
      const m = String(html).match(/<script id="js-initialData"[^>]*>([\s\S]*?)<\/script>/);
      const data = m ? JSON.parse(m[1]) : null;
      return (data && data.initialState && data.initialState.entities.users[token]) || null;
    }
  }

  // A failed load must not look like an author with no answers (the prompt calls that a new user)
  async function fetchHistory(token, q) {
    try {
      const history = await zhihuFetchJson(KTA.historyUrl(token, HISTORY_LIMIT), q);
      if (history && Array.isArray(history.data)) return history;
    } catch (e) {
      if (e.code === "blocked" || e.code === "unsupported") throw e;
    }
    throw new KtaError("history");
  }

  // Articles are optional: any failure gives { articles: null, failed: true }, never the 15-minute block
  // (unless an earlier request already set it).
  async function fetchArticles(token, q) {
    try {
      return { articles: await zhihuFetchJson(KTA.articlesUrl(token, 10), { ...q, optional: true }), failed: false };
    } catch (e) {
      if (e.code === "blocked") throw e;
      return { articles: null, failed: true };
    }
  }

  // ---------- Analysis for one author ----------
  // Caches, 24 h:
  //   kta:data:{token}          author data (profile + answers + articles), shared by all pages
  //   kta:v:{token}:{context}   AI verdict for one answer / article ("profile" without page context)
  //   kta:last:{token}          the latest verdict, for showing a known author at once (Zhida panel)
  // A verdict made without page context is reused only when the current answer has no seller signals.
  // Data whose articles request failed is not stored: it is kept in memory for a few minutes so a
  // DeepSeek retry does not refetch Zhihu, and a forced retry fetches it again.
  const PARTIAL_TTL = 10 * 60 * 1000;
  const partialData = new Map(); // token -> { ts, base }
  const inFlight = new Map();    // verdict key -> promise: re-renders and double clicks share one request

  // "无法判断" = the model's reply was broken (normalize), not a verdict: never shown or reused
  const FAILED_TYPE = "无法判断";

  async function getStored(key) {
    const v = (await chrome.storage.local.get(key))[key];
    return v && Date.now() - v.ts < CACHE_TTL && !(v.result && v.result.type === FAILED_TYPE) ? v : null;
  }

  const getCached = (token) => getStored(`kta:last:${token}`);

  function hasSignals(c) {
    return !!c && ((c.card_count || 0) > 0 || (c.product_cards || []).length > 0 ||
      (c.external_links || []).length > 0 || ((c.contacts && c.contacts.keywords) || []).length > 0 ||
      (c.contacts_in_signature || []).length > 0);
  }

  // One Zhihu load per author at a time: two answers by the same author in one batch (verdicts are
  // per answer) share it. A second caller gets no step messages for the Zhihu part.
  const dataInFlight = new Map(); // token -> promise of base
  function authorData(token, onStep, force, prio) {
    const running = dataInFlight.get(token);
    if (running) {
      bump(token, prio);
      return running;
    }
    const p = loadAuthorData(token, onStep, force, prio);
    const done = () => { if (dataInFlight.get(token) === p) dataInFlight.delete(token); };
    p.then(done, done);
    dataInFlight.set(token, p);
    return p;
  }

  async function loadAuthorData(token, onStep, force, prio) {
    const stored = await getStored(`kta:data:${token}`);
    if (stored) return stored.base;
    const partial = partialData.get(token);
    if (partial && !force && Date.now() - partial.ts < PARTIAL_TTL) return partial.base;
    // All three requests join the queue at once; the queue spaces them out. Errors are read in order.
    const q = { token, prio };
    onStep && onStep(L("读取作者资料…"));
    const pProfile = fetchProfile(token, q);
    const pHistory = fetchHistory(token, q);
    const pArticles = fetchArticles(token, q);
    pHistory.catch(() => {});
    pArticles.catch(() => {});
    const profile = await pProfile;
    onStep && onStep(L("读取最近回答…"));
    const history = await pHistory;
    onStep && onStep(L("读取最近文章…"));
    const { articles, failed } = await pArticles;
    const base = KTA.buildPayload({ token, profile, history, articles, current: null });
    if (failed) {
      partialData.set(token, { ts: Date.now(), base });
    } else {
      partialData.delete(token);
      await chrome.storage.local.set({ [`kta:data:${token}`]: { ts: Date.now(), base } });
    }
    return base;
  }

  // Short stable id for page context without an answer / article id (e.g. some Zhida citations)
  function contextId(c) {
    const s = `${c.question || ""}\n${c.text || ""}`;
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
    return `h${(h >>> 0).toString(36)}`;
  }

  // priority: "click" (default), "batch" or "prefetch"
  async function analyzeAuthor(token, current, { onStep, force, priority = "click" } = {}) {
    const prio = PRIORITY[priority] ?? PRIORITY.click;
    const key = `kta:v:${token}:${current ? (current.answer_id || contextId(current)) : "profile"}`;
    if (!force) {
      const hit = (await getStored(key)) || (!hasSignals(current) && (await getStored(`kta:v:${token}:profile`)));
      if (hit) return { ...hit, cached: true };
      if (inFlight.has(key)) {
        bump(token, prio);
        return inFlight.get(key);
      }
    }
    const p = (async () => {
      if (preflight) await preflight();
      const t0 = Date.now();
      const base = await authorData(token, onStep, force, prio);
      const tData = Date.now();
      const payload = { ...base, current_answer: current || null };
      onStep && onStep(`${L("AI 分析中…")} ${statsLine(payload.history_stats)}`);
      const resp = await withAiSlot(() => askModel(payload));
      // Service worker console: the numbers validation 06 asks for, measured in the extension itself
      if (!remote) console.info(`[know-the-author] timing ${token}: zhihu ${tData - t0} ms, ai ${Date.now() - tData} ms (gap ${ZHIHU_GAP_MS} ms)`);
      if (!resp || !resp.ok) throw new KtaError((resp && resp.error) || "deepseek", resp && resp.detail);
      // Shown as "分析失败，请重试" with a retry button, and not cached
      if (resp.result.type === FAILED_TYPE) throw new KtaError("deepseek", "no type in reply");
      const entry = {
        ts: Date.now(), result: resp.result, stats: payload.history_stats, name: payload.author.name,
        verification: payload.author.verification, path: payload.author.is_org ? "org" : "people"
      };
      await chrome.storage.local.set({ [key]: entry, [`kta:last:${token}`]: entry });
      return entry;
    })();
    inFlight.set(key, p);
    try { return await p; } finally { if (inFlight.get(key) === p) inFlight.delete(key); }
  }

  // ---------- Remote mode: the research runs in the service worker ----------
  // One port per request: {step} messages while it runs, then {ok, entry} or {ok: false, code, detail}.
  // If the page goes away the service worker still finishes and caches the result.
  function remoteAnalyze(token, current, { onStep, force, priority = "click" } = {}) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const port = chrome.runtime.connect({ name: "kta:research" });
      port.onMessage.addListener((m) => {
        if (m && m.step != null) { if (onStep) onStep(m.step); return; }
        settled = true;
        if (m && m.ok) resolve(m.entry);
        else reject(new KtaError((m && m.code) || "deepseek", m && m.detail));
      });
      port.onDisconnect.addListener(() => {
        if (!settled) reject(new KtaError("deepseek", "service worker disconnected"));
      });
      port.postMessage({ token, current: current || null, force: !!force, priority });
    });
  }

  // ---------- Card ----------
  const TYPE_CLASS = {
    "普通用户": "kta-t-normal",
    "专业人士": "kta-t-pro",
    "商家或品牌": "kta-t-biz",
    "疑似机构": "kta-t-org",
    "无法判断": "kta-t-unknown"
  };
  const CONF = { low: "较少", medium: "一般", high: "充分" };
  // What this voice gives the reader: the card's lead line, so a reader picks whose answers to read.
  const VOICE = {
    "普通用户": "真实使用体验，未发现卖货或导流",
    "专业人士": "专业视角，有相关职业背景",
    "商家或品牌": "卖家视角，推荐可能偏向自家商品",
    "疑似机构": "机构视角，可能在为某家机构引流"
  };

  function h(tag, attrs = {}, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "class") el.className = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v);
    }
    for (const c of children.flat()) if (c != null) el.append(c);
    return el;
  }

  function renderLoading(box, text) {
    box.replaceChildren(h("div", { class: "kta-card kta-loading" }, h("span", { class: "kta-spinner" }), text));
  }

  // Model-free numbers, shown while DeepSeek is thinking and under the result.
  function statsLine(s) {
    if (!s || s.total == null) return "";
    const top = s.repeated_names && s.repeated_names[0];
    if (lang === "en") {
      const meta = [s.articles_in_sample ? `last ${s.total} answers and articles (${s.articles_in_sample} articles)` : `last ${s.total} answers`];
      if (s.with_product_cards) meta.push(`${s.with_product_cards} with product cards`);
      if (s.with_contacts) meta.push(`${s.with_contacts} with contacts`);
      if (s.with_external_links) meta.push(`${s.with_external_links} with outside links`);
      if (top) meta.push(`"${top.name}" in ${top.count}`);
      return meta.join(" · ");
    }
    const meta = [s.articles_in_sample ? `最近 ${s.total} 条回答和文章（文章 ${s.articles_in_sample} 篇）` : `最近 ${s.total} 条回答`];
    if (s.with_product_cards) meta.push(`${s.with_product_cards} 条带商品卡片`);
    if (s.with_contacts) meta.push(`${s.with_contacts} 条留联系方式`);
    if (s.with_external_links) meta.push(`${s.with_external_links} 条带外链`);
    if (top) meta.push(`「${top.name}」出现在 ${top.count} 条中`);
    return meta.join(" · ");
  }

  function renderResult(box, token, entry) {
    const r = entry.result;
    const meta = statsLine(entry.stats);
    // English card: the model's own English copy (why_en / signals_en); older verdicts only have Chinese
    const en = lang === "en" && r.why_en;
    const why = en ? r.why_en : r.why;
    const signals = en && r.signals_en && r.signals_en.length ? r.signals_en : r.signals;
    box.replaceChildren(
      h("div", { class: "kta-card" },
        h("div", { class: "kta-head" },
          h("span", { class: `kta-type ${TYPE_CLASS[r.type] || "kta-t-unknown"}` }, L(r.type)),
          h("span", { class: "kta-conf", "data-level": CONF[r.confidence] ? r.confidence : "low" },
            `${L("依据")}${lang === "en" ? ": " : "："}${L(CONF[r.confidence] || "较少")}`, h("i", { class: "kta-bar" })),
          entry.cached ? h("span", { class: "kta-cached" }, L("缓存")) : null,
          // Only when the author has a verification. AI judgement, to be validated on test 02 cases.
          r.badge_fit && entry.verification && entry.verification.length
            ? h("span", { class: `kta-fit ${r.badge_fit === "跨领域" ? "kta-fit-off" : ""}`, title: entry.verification.join("；") },
              `${L("认证与问题")}${lang === "en" ? ": " : "："}${L(r.badge_fit)}`)
            : null
        ),
        VOICE[r.type] ? h("div", { class: "kta-voice" }, L(VOICE[r.type])) : null,
        why ? h("div", { class: "kta-why" }, why) : null,
        signals.length ? h("ul", { class: "kta-signals" }, signals.map((x) => h("li", {}, x))) : null,
        lang === "en" && !en && r.why ? h("div", { class: "kta-note" }, L("未翻译")) : null,
        h("div", { class: "kta-foot" },
          meta ? h("span", {}, meta) : null,
          h("a", { href: `${ZHIHU}/${entry.path || "people"}/${encodeURIComponent(token)}`, target: "_blank", rel: "noopener" }, L("作者主页 ›"))
        )
      )
    );
  }

  function renderError(box, code, retry) {
    const msg = MSG[code] || MSG.deepseek;
    const actions = [];
    if (code === "nokey") {
      actions.push(h("button", { class: "kta-link", type: "button", onclick: () => chrome.runtime.sendMessage({ type: "kta:openOptions" }) }, "去设置"));
    } else if (code !== "blocked" && code !== "anon" && retry) {
      actions.push(h("button", { class: "kta-link", type: "button", onclick: retry }, "重试"));
    }
    box.replaceChildren(h("div", { class: "kta-card kta-error" }, msg, ...actions));
  }

  return {
    setLang: (l) => { lang = l === "en" ? "en" : "zh"; },
    setZhihuGap: (ms) => { ZHIHU_GAP_MS = Math.min(5000, Math.max(300, Number(ms) || 1500)); },
    MSG, KtaError, TYPE_CLASS, h, getCached, statsLine,
    analyzeAuthor: remote ? remoteAnalyze : analyzeAuthor,
    renderLoading, renderResult, renderError
  };
}
