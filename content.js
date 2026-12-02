// Content script for www.zhihu.com: buttons under answers and facts from the page.
// Queue, analysis and card live in core.js.
/* global KTA, createKtaCore */

(() => {
  const core = createKtaCore(async (url) => {
    const res = await fetch(url, { credentials: "include" });
    return { status: res.status, contentType: res.headers.get("content-type") || "", body: await res.text() };
  });
  const { h, getCached, analyzeAuthor, renderLoading, renderResult, renderError } = core;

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
