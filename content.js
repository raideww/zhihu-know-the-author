// Content script for www.zhihu.com: buttons under answers and facts from the page.
// The card lives in core.js; the research itself runs in the service worker (core.js remote mode).
/* global KTA, createKtaCore */

(() => {
  const core = createKtaCore(null, { remote: true });
  const { h, getCached, analyzeAuthor, renderLoading, renderResult, renderError } = core;

  // ---------- Step 1: facts from the page ----------
  function zop(el) {
    try { return JSON.parse(el.getAttribute("data-zop") || "{}"); } catch { return {}; }
  }

  function authorToken(el) {
    const meta = el.querySelector('.AuthorInfo meta[itemprop="url"]');
    const href = (meta && meta.content) ||
      (el.querySelector('.AuthorInfo a[href*="/people/"], .AuthorInfo a[href*="/org/"], a.UserLink-link[href*="/people/"], a.UserLink-link[href*="/org/"]') || {}).href || "";
    // Brand and agency accounts live under /org/, not /people/
    const m = href.match(/\/(?:people|org)\/([^/?#]+)/);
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
    const rich = el.querySelector(".RichContent-inner .RichText, .Post-RichText, .RichText");
    const text = rich ? rich.innerText : "";
    const headline = (el.querySelector(".AuthorInfo-badgeText") || {}).innerText || "";
    // .AuthorInfo-badgeText sits inside .AuthorInfo-badge, so the badge text usually repeats the headline
    let badge = (el.querySelector(".AuthorInfo-badge") || {}).innerText || "";
    if (badge.trim() === headline.trim()) badge = "";
    const question =
      (document.querySelector(".QuestionHeader-title, .Post-Title") || {}).innerText ||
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
    const contacts = KTA.findContacts(text);
    const sign = KTA.findProfileContacts(headline);
    const articleId = (location.hostname === "zhuanlan.zhihu.com" && (location.pathname.match(/^\/p\/(\d+)/) || [])[1]) || null;

    return {
      kind: articleId ? "文章" : "回答",
      answer_id: z.itemId || (articleId ? `p${articleId}` : null),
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
      contacts: { keywords: contacts.keywords, phones: contacts.phones, emails: contacts.emails, snippets: contacts.snippets },
      contacts_in_signature: sign.found ? sign.snippets : [],
      card_count: cards.length
    };
  }

  // Returns { token, entry } on success, { token, code } on failure; the card is drawn in box either way.
  async function onClick(answerEl, box, force = false, priority = "click") {
    const current = collectFacts(answerEl);
    const token = current.author.url_token;
    if (!token) {
      renderError(box, "anon");
      return { token: null, code: "anon" };
    }
    renderLoading(box, "准备中…");
    try {
      const entry = await analyzeAuthor(token, current, { force, priority, onStep: (t) => renderLoading(box, t) });
      renderResult(box, token, entry);
      return { token, entry };
    } catch (e) {
      console.warn("[know-the-author]", e);
      renderError(box, e.code || "zhihu", () => onClick(answerEl, box, true));
      return { token, code: e.code || "zhihu" };
    }
  }

  // ---------- Buttons under every answer, including lazy-loaded ones ----------
  const isArticlePage = () => location.hostname === "zhuanlan.zhihu.com" && /^\/p\/\d+/.test(location.pathname);

  function isTargetPage() {
    return location.pathname.startsWith("/question/") || isArticlePage();
  }

  // Facts visible on the page, shown at once with no request and no AI.
  // Only facts that are present: no chip does not mean "clean" (the author may sell in other answers).
  function pageChips(answerEl) {
    const f = collectFacts(answerEl);
    const chips = [];
    if (f.card_count) chips.push(`本${f.kind}有 ${f.card_count} 张商品卡片`);
    if (f.contacts_in_signature.length) chips.push("签名含联系方式或合作信息");
    else if (f.contacts.keywords.length) chips.push(`正文含「${f.contacts.keywords[0]}」`);
    return chips.map((t) => h("span", { class: "kta-chip", title: "来自页面，未经 AI 判断" }, t));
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
    wrap.append(btn, ...pageChips(answerEl), box);
    const anchor = answerEl.querySelector(".ContentItem-actions");
    if (anchor) anchor.after(wrap);
    else answerEl.append(wrap);
  }

  // ---------- Question bar: page facts at once, then 全部分析 for every author on the page ----------
  // Line 1 (no requests, no AI): how many loaded answers carry product cards or contacts in the signature.
  // 全部分析 sends every loaded answer to the service worker at batch priority: Zhihu loads one request at
  // a time, DeepSeek runs for one author while the next loads, a click on one answer goes first.
  // Answers Zhihu loads later (scrolling) are counted and can be added with the same button.
  const questionId = () => (location.pathname.match(/^\/question\/(\d+)/) || [])[1] || null;
  const analyzed = new WeakSet(); // answer elements already sent by 全部分析
  const verdicts = new Map();     // token -> type, for the summary line (one vote per author)
  let batchRunning = false;
  let batchRan = false;           // a WeakSet has no size: remember that 全部分析 ran once
  let batchStop = null;           // error code that stopped the last batch (blocked, nokey)

  const TYPE_ORDER = ["商家或品牌", "疑似机构", "专业人士", "普通用户"];

  function answerList() {
    return [...document.querySelectorAll(".AnswerItem")].filter((el) => el.querySelector(".kta-box"));
  }

  // Page facts per answer element, read once (innerText forces layout; scan runs on every DOM change)
  const factsCache = new WeakMap();
  function factsOf(el) {
    if (!factsCache.has(el)) factsCache.set(el, collectFacts(el));
    return factsCache.get(el);
  }

  // Writing the same text again would still be a DOM change and wake the MutationObserver: an endless loop
  function setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
  }

  function factsLine(answers) {
    let cards = 0, signs = 0;
    for (const el of answers) {
      const f = factsOf(el);
      if (f.card_count) cards++;
      if (f.contacts_in_signature.length) signs++;
    }
    const parts = [`本页已加载 ${answers.length} 个回答`];
    if (cards) parts.push(`${cards} 个带商品卡片`);
    if (signs) parts.push(`${signs} 个作者签名含联系方式`);
    return parts.join(" · ");
  }

  function resultLine() {
    if (!verdicts.size) return "";
    const n = new Map();
    for (const t of verdicts.values()) n.set(t, (n.get(t) || 0) + 1);
    const parts = TYPE_ORDER.filter((t) => n.get(t)).map((t) => `${t} ${n.get(t)}`);
    return `已分析 ${verdicts.size} 位作者：${parts.join(" · ")}`;
  }

  function paintBar() {
    const bar = document.querySelector(".kta-q-bar");
    if (!bar) return;
    const answers = answerList();
    const pending = answers.filter((el) => !analyzed.has(el)).length;
    setText(bar.querySelector(".kta-q-facts"), factsLine(answers));
    const btn = bar.querySelector(".kta-btn");
    btn.disabled = batchRunning || !pending;
    setText(btn, batchRunning ? "分析中…" : !pending ? "已全部分析" : batchRan ? `继续分析 ${pending} 个回答` : `全部分析（${pending}）`);
    const res = bar.querySelector(".kta-q-result");
    const stop = batchStop && core.MSG[batchStop];
    setText(res, [resultLine(), stop].filter(Boolean).join(" · "));
    res.hidden = !res.textContent;
  }

  async function runAll() {
    if (batchRunning) return;
    batchRunning = true;
    batchRan = true;
    batchStop = null;
    const jobs = answerList().filter((el) => !analyzed.has(el));
    jobs.forEach((el) => analyzed.add(el));
    paintBar();
    await Promise.all(jobs.map(async (el) => {
      const box = el.querySelector(".kta-box");
      box.hidden = false;
      const r = await onClick(el, box, false, "batch");
      if (r.entry) verdicts.set(r.token, r.entry.result.type);
      else if (r.code === "blocked" || r.code === "nokey") batchStop = r.code;
      // Failed answers can be sent again with the button
      if (!r.entry && r.code !== "anon") analyzed.delete(el);
      paintBar();
    }));
    batchRunning = false;
    paintBar();
  }

  function attachBar() {
    const qid = questionId();
    const old = document.querySelector(".kta-q-bar");
    if (old && old.dataset.qid !== qid) {
      old.remove();
      verdicts.clear();
      batchStop = null;
      batchRan = false;
    }
    if (!qid || document.querySelector(".kta-q-bar")) return;
    const column = document.querySelector(".Question-mainColumn");
    if (!column) return;
    const btn = h("button", { class: "kta-btn", type: "button" }, "全部分析");
    btn.addEventListener("click", (ev) => { ev.stopPropagation(); runAll(); });
    const bar = h("div", { class: "kta-q-bar", "data-qid": qid },
      h("div", { class: "kta-q-line" },
        h("span", { class: "kta-q-facts", title: "来自页面，未经 AI 判断" }), btn),
      h("div", { class: "kta-q-result" }));
    column.prepend(bar);
  }

  function scan() {
    if (!isTargetPage()) return;
    document.querySelectorAll(".AnswerItem").forEach(attach);
    if (isArticlePage()) document.querySelectorAll(".Post-Main").forEach(attach);
    if (questionId()) {
      attachBar();
      paintBar();
    }
  }

  let scheduled = false;
  new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => { scheduled = false; scan(); });
  }).observe(document.body, { childList: true, subtree: true });
  scan();

  // ---------- Demo prefetch ----------
  // All tokens go to the service worker at once, at the lowest priority: a click on the page goes first.
  async function runPrefetch() {
    const { ktaPrefetch = [], deepseekKey } = await chrome.storage.local.get(["ktaPrefetch", "deepseekKey"]);
    if (!ktaPrefetch.length || !deepseekKey) return;
    const done = new Set();
    await Promise.all(ktaPrefetch.map(async (token) => {
      try {
        if (!(await getCached(token))) await analyzeAuthor(token, null, { priority: "prefetch" });
        done.add(token);
        console.info("[know-the-author] prefetched", token);
      } catch (e) {
        console.warn("[know-the-author] prefetch failed", token, e);
      }
    }));
    // One write at the end: parallel jobs must not overwrite each other's removals
    const { ktaPrefetch: rest = [] } = await chrome.storage.local.get("ktaPrefetch");
    await chrome.storage.local.set({ ktaPrefetch: rest.filter((t) => !done.has(t)) });
  }
  runPrefetch();
})();
