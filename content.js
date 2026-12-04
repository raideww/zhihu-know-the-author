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

  function scan() {
    if (!isTargetPage()) return;
    document.querySelectorAll(".AnswerItem").forEach(attach);
    if (isArticlePage()) document.querySelectorAll(".Post-Main").forEach(attach);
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
