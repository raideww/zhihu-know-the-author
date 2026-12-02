// Shared by content.js (www.zhihu.com) and zhida.js (zhida.zhihu.com):
// Zhihu request queue, author analysis with cache, and the result card.
/* global KTA */

// fetchRaw(url) -> Promise<{ status, contentType, body }>, url is absolute https://www.zhihu.com/...
function createKtaCore(fetchRaw) {
  const ZHIHU = "https://www.zhihu.com";
  const CACHE_TTL = 24 * 3600 * 1000;
  const ZHIHU_GAP_MS = 1500;
  const BLOCK_MS = 15 * 60 * 1000;
  const HISTORY_LIMIT = 20;

  const MSG = {
    blocked: "知乎暂时限制了请求，请稍后再试",
    deepseek: "分析失败，请重试",
    zhihu: "读取作者资料失败，请重试",
    nokey: "还没有设置 DeepSeek API Key",
    anon: "匿名回答，无法查看作者背景"
  };

  class KtaError extends Error {
    constructor(code, detail) { super(code); this.code = code; this.detail = detail; }
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------- Zhihu request queue: 1 request / 1.5 s, stop 15 min after 403 ----------
  let chain = Promise.resolve();
  let lastAt = 0;

  function zhihuFetchJson(path) {
    const run = async () => {
      const { ktaBlockUntil = 0 } = await chrome.storage.local.get("ktaBlockUntil");
      if (Date.now() < ktaBlockUntil) throw new KtaError("blocked");
      const wait = lastAt + ZHIHU_GAP_MS - Date.now();
      if (wait > 0) await sleep(wait);
      lastAt = Date.now();
      const res = await fetchRaw(ZHIHU + path);
      if (res.status === 403) {
        await chrome.storage.local.set({ ktaBlockUntil: Date.now() + BLOCK_MS });
        throw new KtaError("blocked");
      }
      if (!(res.status >= 200 && res.status < 300)) throw new KtaError("zhihu", res.status);
      return (res.contentType || "").includes("json") ? JSON.parse(res.body) : res.body;
    };
    const p = chain.then(run, run);
    chain = p.catch(() => {});
    return p;
  }

  // ---------- Profile and history ----------
  async function fetchProfile(token) {
    try {
      return await zhihuFetchJson(`/api/v4/members/${encodeURIComponent(token)}?include=${KTA.PROFILE_INCLUDE}`);
    } catch (e) {
      if (e.code === "blocked") throw e;
      // Fallback: profile page initialData
      const html = await zhihuFetchJson(`/people/${encodeURIComponent(token)}`);
      const m = String(html).match(/<script id="js-initialData"[^>]*>([\s\S]*?)<\/script>/);
      const data = m ? JSON.parse(m[1]) : null;
      return (data && data.initialState && data.initialState.entities.users[token]) || null;
    }
  }

  function fetchHistory(token) {
    return zhihuFetchJson(KTA.historyUrl(token, HISTORY_LIMIT));
  }

  // ---------- Analysis for one author ----------
  const pendingPayload = new Map(); // token -> payload, so DeepSeek retry does not refetch Zhihu

  async function getCached(token) {
    const key = `kta:author:${token}`;
    const v = (await chrome.storage.local.get(key))[key];
    return v && Date.now() - v.ts < CACHE_TTL ? v : null;
  }

  async function buildPayload(token, current, onStep) {
    if (pendingPayload.has(token)) return pendingPayload.get(token);
    onStep && onStep("读取作者资料…");
    const profile = await fetchProfile(token);
    onStep && onStep("读取最近回答…");
    const history = await fetchHistory(token);
    const payload = KTA.buildPayload({ token, profile, history, current });
    pendingPayload.set(token, payload);
    return payload;
  }

  async function analyzeAuthor(token, current, { onStep, force } = {}) {
    if (!force) {
      const hit = await getCached(token);
      if (hit) return { ...hit, cached: true };
    }
    const payload = await buildPayload(token, current, onStep);
    onStep && onStep(`AI 分析中… ${statsLine(payload.history_stats)}`);
    const resp = await chrome.runtime.sendMessage({ type: "kta:analyze", payload });
    if (!resp || !resp.ok) throw new KtaError((resp && resp.error) || "deepseek", resp && resp.detail);
    const entry = { ts: Date.now(), result: resp.result, stats: payload.history_stats, name: payload.author.name };
    await chrome.storage.local.set({ [`kta:author:${token}`]: entry });
    pendingPayload.delete(token);
    return entry;
  }

  // ---------- Card ----------
  const TYPE_CLASS = {
    "普通用户": "kta-t-normal",
    "专业人士": "kta-t-pro",
    "商家或品牌": "kta-t-biz",
    "疑似机构": "kta-t-org",
    "无法判断": "kta-t-unknown"
  };
  const CONF = { low: "低", medium: "中", high: "高" };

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
    const meta = [`最近 ${s.total} 条回答`];
    if (s.with_product_cards) meta.push(`${s.with_product_cards} 条带商品卡片`);
    if (s.with_contacts) meta.push(`${s.with_contacts} 条留联系方式`);
    if (s.with_external_links) meta.push(`${s.with_external_links} 条带外链`);
    if (s.repeated_names && s.repeated_names[0]) meta.push(`「${s.repeated_names[0].name}」出现在 ${s.repeated_names[0].count} 条中`);
    return meta.join(" · ");
  }

  function renderResult(box, token, entry) {
    const r = entry.result;
    const meta = statsLine(entry.stats);
    box.replaceChildren(
      h("div", { class: "kta-card" },
        h("div", { class: "kta-head" },
          h("span", { class: `kta-type ${TYPE_CLASS[r.type] || "kta-t-unknown"}` }, r.type),
          h("span", { class: "kta-conf" }, `判断把握：${CONF[r.confidence] || "低"}`),
          entry.cached ? h("span", { class: "kta-cached" }, "缓存") : null
        ),
        r.why ? h("div", { class: "kta-why" }, r.why) : null,
        r.signals.length ? h("ul", { class: "kta-signals" }, r.signals.map((x) => h("li", {}, x))) : null,
        h("div", { class: "kta-foot" },
          meta ? h("span", {}, meta) : null,
          h("a", { href: `${ZHIHU}/people/${encodeURIComponent(token)}`, target: "_blank", rel: "noopener" }, "作者主页 ›")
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
    MSG, KtaError, TYPE_CLASS, h, getCached, analyzeAuthor, statsLine,
    renderLoading, renderResult, renderError
  };
}
