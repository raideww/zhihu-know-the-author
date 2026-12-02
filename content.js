// Content script: buttons under answers, fact collection, author history, card.
/* global KTA */

(() => {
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

  function zhihuFetchJson(url) {
    const run = async () => {
      const { ktaBlockUntil = 0 } = await chrome.storage.local.get("ktaBlockUntil");
      if (Date.now() < ktaBlockUntil) throw new KtaError("blocked");
      const wait = lastAt + ZHIHU_GAP_MS - Date.now();
      if (wait > 0) await sleep(wait);
      lastAt = Date.now();
      const res = await fetch(url, { credentials: "include" });
      if (res.status === 403) {
        await chrome.storage.local.set({ ktaBlockUntil: Date.now() + BLOCK_MS });
        throw new KtaError("blocked");
      }
      if (!res.ok) throw new KtaError("zhihu", res.status);
      const ct = res.headers.get("content-type") || "";
      return ct.includes("json") ? res.json() : res.text();
    };
    const p = chain.then(run, run);
    chain = p.catch(() => {});
    return p;
  }

  // ---------- Step 1: facts from the page ----------
  function zop(el) {
    try { return JSON.parse(el.getAttribute("data-zop") || "{}"); } catch { return {}; }
  }

  function authorToken(el) {
    const meta = el.querySelector('.AuthorInfo meta[itemprop="url"]');
    const href = (meta && meta.content) ||
      (el.querySelector('.AuthorInfo a[href*="/people/"], a.UserLink-link[href*="/people/"]') || {}).href || "";
    const m = href.match(/\/people\/([^/?#]+)/);
    return m ? decodeURIComponent(m[1]) : null;
  }

  // Real product cards only. Do not match RichText-MCNLinkCardContainer or [class*="MCNLinkCard"]:
  // those are empty wrappers and inflated the count (field test T5).
  const CARD_SELECTOR = [
    '[data-draft-type="mcn-link-card"]', '[data-draft-type="ad-link-card"]',
    ".CPSCommonCard", ".GoodsRecommendCard", '[class*="GoodsCard"]'
  ].join(",");

  function collectFacts(el) {
    const z = zop(el);
    const rich = el.querySelector(".RichContent-inner .RichText, .RichText");
    const text = rich ? rich.innerText : "";
    const headline = (el.querySelector(".AuthorInfo-badgeText") || {}).innerText || "";
    const badge = (el.querySelector(".AuthorInfo-badge") || {}).innerText || "";
    const question =
      (document.querySelector(".QuestionHeader-title") || {}).innerText ||
      (el.closest('[itemtype*="Question"]')?.querySelector('meta[itemprop="name"]') || {}).content ||
      z.title || "";

    const cards = rich ? [...rich.querySelectorAll(CARD_SELECTOR)].filter((c) => !c.querySelector(CARD_SELECTOR)) : []; // innermost only, no nested double count
    const cardTitles = [...new Set([...cards].map((c) => KTA.short(c.innerText, 30)).filter(Boolean))].slice(0, 5);
    const domains = new Set();
    if (rich) {
      for (const a of rich.querySelectorAll("a[href]")) {
        if (a.closest(CARD_SELECTOR)) continue;
        const d = KTA.domainOf(a.href);
        if (KTA.isExternalDomain(d)) domains.add(d);
      }
    }
    const contacts = KTA.findContacts(text + "\n" + headline);

    return {
      answer_id: z.itemId || null,
      question: KTA.short(question, 100),
      text: KTA.short(text, 1500),
      author: {
        url_token: authorToken(el),
        name: z.authorName || (el.querySelector('.AuthorInfo meta[itemprop="name"]') || {}).content || "",
        headline: KTA.short(headline, 100),
        verification: KTA.short(badge, 100)
      },
      product_cards: cardTitles.length ? cardTitles : (cards.length ? [`${cards.length} 张`] : []),
      external_links: [...domains].slice(0, 5),
      contacts: { keywords: contacts.keywords, phones: contacts.phones, emails: contacts.emails, snippets: contacts.snippets }
    };
  }

  // ---------- Step 2: profile and history ----------
  const PROFILE_INCLUDE = KTA.PROFILE_INCLUDE;

  async function fetchProfile(token) {
    try {
      return await zhihuFetchJson(`/api/v4/members/${encodeURIComponent(token)}?include=${PROFILE_INCLUDE}`);
    } catch (e) {
      if (e.code === "blocked") throw e;
      // Fallback: profile page initialData
      const html = await zhihuFetchJson(`/people/${encodeURIComponent(token)}`);
      const m = String(html).match(/<script id="js-initialData"[^>]*>([\s\S]*?)<\/script>/);
      const data = m ? JSON.parse(m[1]) : null;
      return (data && data.initialState && data.initialState.entities.users[token]) || null;
    }
  }

  async function fetchHistory(token) {
    return zhihuFetchJson(KTA.historyUrl(token, HISTORY_LIMIT));
  }

  // ---------- Steps 2–4 for one author ----------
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

  // ---------- Step 5: card ----------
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
          h("a", { href: `https://www.zhihu.com/people/${encodeURIComponent(token)}`, target: "_blank", rel: "noopener" }, "作者主页 ›")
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

  async function onClick(answerEl, box, force = false) {
    const current = collectFacts(answerEl);
    const token = current.author.url_token;
    if (!token) return renderError(box, "anon");
    renderLoading(box, "准备中…");
    try {
      const entry = await analyzeAuthor(token, current, { force, onStep: (t) => renderLoading(box, t) });
      renderResult(box, token, entry);
    } catch (e) {
      console.warn("[know-the-author]", e);
      renderError(box, e.code || "zhihu", () => onClick(answerEl, box, true));
    }
  }

  // ---------- Buttons under every answer, including lazy-loaded ones ----------
  function isTargetPage() {
    return location.pathname.startsWith("/question/");
  }

  function attach(answerEl) {
    // Zhihu re-renders the first answer after scrolling and drops our node, so check for it, not for a mark.
    if (answerEl.querySelector(".kta-wrap")) return;
    const wrap = h("div", { class: "kta-wrap" });
    const box = h("div", { class: "kta-box" });
    const btn = h("button", { class: "kta-btn", type: "button" }, "查看作者背景");
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (box.childElementCount && !box.querySelector(".kta-error")) {
        box.hidden = !box.hidden; // toggle an already-loaded card
        return;
      }
      box.hidden = false;
      onClick(answerEl, box);
    });
    wrap.append(btn, box);
    const anchor = answerEl.querySelector(".ContentItem-actions");
    if (anchor) anchor.after(wrap);
    else answerEl.append(wrap);
  }

  function scan() {
    if (!isTargetPage()) return;
    document.querySelectorAll(".AnswerItem").forEach(attach);
  }

  let scheduled = false;
  new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => { scheduled = false; scan(); });
  }).observe(document.body, { childList: true, subtree: true });
  scan();

  // ---------- Demo prefetch ----------
  async function runPrefetch() {
    const { ktaPrefetch = [], deepseekKey } = await chrome.storage.local.get(["ktaPrefetch", "deepseekKey"]);
    if (!ktaPrefetch.length || !deepseekKey) return;
    for (const token of ktaPrefetch) {
      try {
        if (!(await getCached(token))) await analyzeAuthor(token, null);
        const { ktaPrefetch: rest = [] } = await chrome.storage.local.get("ktaPrefetch");
        await chrome.storage.local.set({ ktaPrefetch: rest.filter((t) => t !== token) });
        console.info("[know-the-author] prefetched", token);
      } catch (e) {
        console.warn("[know-the-author] prefetch failed", token, e);
        if (e.code === "blocked") return;
      }
    }
  }
  runPrefetch();
})();
