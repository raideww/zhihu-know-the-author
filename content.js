// Content script for www.zhihu.com: buttons under answers and facts from the page.
// The card lives in core.js; the research itself runs in the service worker (core.js remote mode).
/* global KTA, createKtaCore */

(() => {
  const core = createKtaCore(null, { remote: true });
  const { h, analyzeAuthor, renderLoading, renderResult, renderError } = core;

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
  // The author as the page shows it, for the light check (1 Zhihu request instead of 2–3): name, signature,
  // badge text, /org/ link. The engine then reads the profile only if something looks commercial.
  function pageHint(el, f) {
    const org = !!el.querySelector('.AuthorInfo a[href*="/org/"], a.UserLink-link[href*="/org/"]') ||
      /\/org\//.test((el.querySelector('.AuthorInfo meta[itemprop="url"]') || {}).content || "");
    return {
      name: f.author.name, headline: f.author.headline, is_org: org,
      badge: f.author.verification ? [{ description: f.author.verification }] : []
    };
  }

  async function onClick(answerEl, box, force = false, priority = "click") {
    const current = collectFacts(answerEl);
    const token = current.author.url_token;
    if (!token) {
      renderError(box, "anon");
      return { token: null, code: "anon" };
    }
    renderLoading(box, "准备中…");
    try {
      const hint = pageHint(answerEl, current);
      const entry = await analyzeAuthor(token, current, { force, priority, hint, onStep: (t) => renderLoading(box, t) });
      renderResult(box, token, entry);
      // A single click on a question page counts in the bar's result line too
      if (qs && qs.qid === questionId() && answerEl.closest && answerEl.closest(".AnswerItem")) {
        markDone(qs, factsOf(answerEl.closest(".AnswerItem")).answer_id, token, entry);
        paintBar();
      }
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
    const f = answerEl.classList.contains("AnswerItem") ? factsOf(answerEl) : collectFacts(answerEl);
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

  // ---------- Question bar: page facts at once, then 全部分析 for the question's top answers ----------
  // Zhihu puts only ~5 answers on the page and loads more on scroll, so the bar does not stop at what is
  // loaded: 全部分析 reads the question's whole answer list through the service worker (20 per request,
  // ~1.5 s each: 155 answers = 8 requests), then analyzes every author. Up to MAX_PER_CLICK answers per click,
  // so a question with thousands of answers does not run for hours; the next click goes on from there.
  // Answers off the page get their card as soon as Zhihu loads them (same cache key), and the result line
  // covers all of them.
  // If Zhihu refuses the list (anti-crawl 403), the bar says so and works on the loaded answers only.
  // Line 1 (no requests, no AI until the click): product cards and contacts in signatures.
  const PAGE = 20;            // answers per list request
  const MAX_PER_CLICK = 300;  // answers read from the list per click (1 request per 20, cheap)
  // Authors deep-checked per click (~70 Zhihu requests, ~2.5 min with the queue's burst-then-slow pace).
  // A live run of ~100 authors in a row was blocked by Zhihu (04.12); the next click does the next 50.
  const AUTHORS_PER_CLICK = 50;
  const POOL = 6; // authors checked at once; the shared queue paces Zhihu requests anyway
  const TYPE_ORDER = ["商家或品牌", "疑似机构", "专业人士", "普通用户"];
  const FLAGGED = new Set(["商家或品牌", "疑似机构"]);
  const questionId = () => (location.pathname.match(/^\/question\/(\d+)/) || [])[1] || null;

  // One state per question. items: answer id -> { facts, state: "new" | "running" | "done" | "failed" | "anon" | "nohist", entry }
  // "nohist": the author's answer history could not be read (closed profile, or a failed load). Not pending, so the
  // bar's button does not offer it again and again; the answer's own card keeps its 重试.
  // Insertion order = page answers first, then the API's ranking.
  let qs = null;
  function questionState(qid) {
    if (!qs || qs.qid !== qid) {
      qs = { qid, items: new Map(), verdicts: new Map(), running: false, ran: false, stop: null,
        next: null, end: false, total: null, noApi: false, listRead: false, listNote: "", phase: "", runTotal: 0, runDone: 0,
        summary: null, summaryBusy: false, summaryAgain: false, summaryFailed: false }; // summary: {at: item ids it was made from, data}
    }
    return qs;
  }

  function answerList() {
    return [...document.querySelectorAll(".AnswerItem")].filter((el) => el.querySelector(".kta-box"));
  }

  // Page facts per answer element, read once (innerText forces layout; scan runs on every DOM change)
  const factsCache = new WeakMap();
  let elSeq = 0;
  function factsOf(el) {
    if (!factsCache.has(el)) {
      const f = collectFacts(el);
      if (!f.answer_id) f.answer_id = `el${++elSeq}`; // no id on the element: still one item per element
      factsCache.set(el, f);
    }
    return factsCache.get(el);
  }

  function boxOf(id) {
    const el = answerList().find((a) => factsOf(a).answer_id === id);
    return el ? el.querySelector(".kta-box") : null;
  }

  // Writing the same text again would still be a DOM change and wake the MutationObserver: an endless loop
  function setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
  }

  // "共 312 个回答" from the page, before the API has said it
  function pageTotal() {
    const meta = document.querySelector('meta[itemprop="answerCount"]');
    const raw = (meta && meta.content) || (document.querySelector(".List-headerText") || {}).textContent || "";
    const m = String(raw).replace(/,/g, "").match(/(\d+)/);
    return m ? Number(m[1]) : null;
  }

  function markDone(s, id, token, entry) {
    const it = s.items.get(id) || { facts: null };
    s.items.set(id, { ...it, state: "done", entry });
    s.verdicts.set(token, entry.result.type);
  }

  // Register loaded answers; an answer analyzed while off the page gets its card when Zhihu loads it
  function syncPage(s) {
    for (const el of answerList()) {
      const f = factsOf(el);
      const it = s.items.get(f.answer_id);
      if (!it) { s.items.set(f.answer_id, { facts: f, state: "new" }); continue; }
      const box = el.querySelector(".kta-box");
      if (box.childElementCount) continue;
      if (it.state === "done") { box.hidden = false; renderResult(box, f.author.url_token, it.entry); }
      else if (it.state === "running") { box.hidden = false; renderLoading(box, "分析中…"); }
    }
  }

  const pendingItems = (s) => [...s.items].filter(([, it]) => it.state === "new" || it.state === "failed");
  const pendingAuthors = (s) => new Set(pendingItems(s).map(([, it]) => it.facts.author.url_token).filter(Boolean)).size;

  // Instant layer: what the answer list itself shows, before any author check or AI. Positive signs only
  // (no sign is not "clean"). Product cards = mcn-link-card / ad-link-card only (KTA.scanHtml), never the
  // plain link-card, which is a preview of the author's own answer, column or blog.
  function preSignals(it) {
    const f = it.facts || {}, hint = it.hint || {};
    const out = [];
    if (hint.is_advertiser) out.push("知乎标注广告主");
    if (hint.is_org) out.push("机构号");
    if (f.card_count) out.push(`${f.card_count} 张商品卡片`);
    if (f.contacts_in_signature && f.contacts_in_signature.length) out.push("签名含联系方式");
    return out;
  }

  function factsLine(s) {
    let cards = 0, signs = 0, orgs = 0;
    for (const it of s.items.values()) {
      const f = it.facts;
      if (!f) continue;
      if (f.card_count) cards++;
      if (f.contacts_in_signature.length) signs++;
      if (it.hint && (it.hint.is_org || it.hint.is_advertiser)) orgs++;
    }
    const total = s.total ?? pageTotal();
    const parts = [s.listRead
      ? `已读取 ${s.items.size} 个回答${total > s.items.size ? `（共 ${total} 个）` : ""}`
      : `本页已加载 ${s.items.size} 个回答${total > s.items.size ? `（共 ${total} 个）` : ""}`];
    if (cards && !s.verdicts.size) parts.push(`${cards} 个带商品卡片`);
    if (signs && !s.verdicts.size) parts.push(`${signs} 个作者签名含联系方式`);
    if (orgs && !s.verdicts.size) parts.push(`${orgs} 个机构号或广告主`);
    return parts.join(" · ");
  }

  // "已查看 52 位作者。多数是普通用户（61%）。" One plain sentence; "多数是" only above 50%.
  function headline(s, n, types) {
    const total = s.verdicts.size;
    const top = types.reduce((a, t) => (n.get(t) > n.get(a) ? t : a), types[0]);
    const pc = Math.round((n.get(top) / total) * 100);
    const lead = types.length === 1 ? "全部是" : n.get(top) / total > 0.5 ? "多数是" : "最多的是";
    return [`已查看 `, h("b", {}, String(total)), ` 位作者${s.running ? "，还在继续" : ""}。${lead}`, h("b", {}, top), `（${pc}%）。`];
  }

  // Who the checked authors are: a one-sentence headline, a proportion bar and a legend, all types equal;
  // then the AI summary of what each group says.
  function paintSummary(s, el) {
    el.hidden = !s.verdicts.size;
    if (!s.verdicts.size) return;
    const n = new Map();
    for (const t of s.verdicts.values()) n.set(t, (n.get(t) || 0) + 1);
    // the AI summary and the run state are part of the key, or the repaint would skip them when they change
    const key = `${s.verdicts.size}:${[...n].join()}:${s.running ? "run" : ""}:${s.summaryBusy ? "busy" : s.summary ? s.summary.at : "-"}:${s.summaryFailed ? "fail" : ""}`;
    if (el.dataset.key === key) return; // rebuild only on change (MutationObserver loop)
    el.dataset.key = key;
    const types = ["普通用户", "专业人士", "商家或品牌", "疑似机构", "无法判断"].filter((t) => n.get(t));
    const cls = (t) => core.TYPE_CLASS[t] || "kta-t-unknown";
    const segs = types.map((t) => { const i = h("i", { class: cls(t), title: `${t} ${n.get(t)}` }); i.style.flex = String(n.get(t)); return i; });
    el.replaceChildren(
      h("div", { class: "kta-q-big" }, h("span", { class: "kta-q-bigt" }, ...headline(s, n, types))),
      h("div", { class: "kta-q-split" }, ...segs),
      h("div", { class: "kta-q-legend" }, ...types.map((t) => h("span", {}, h("i", { class: `kta-dot ${cls(t)}` }), h("b", {}, String(n.get(t))), ` ${t}`))),
      ...aiSummary(s));
  }

  // ---------- AI summary: what each group of checked authors says on this question ----------
  // One DeepSeek call after the last verdict of a 全部分析 run (KTA_DS.summarize, Ilya). Kept in memory
  // only (s.summary), like the verdicts. A failed call shows nothing: the panel stays as it was.
  const SUMMARY_GROUPS = [
    ["independent", "普通用户", "kta-t-normal", ["普通用户"]],
    ["professional", "专业人士", "kta-t-pro", ["专业人士"]],
    ["interested", "品牌与机构", "kta-t-biz", ["商家或品牌", "疑似机构"]]
  ];
  const SUMMARY_MAX = 50;      // answers per call (the prompt's limit)
  const SUMMARY_CHARS = 500;   // start of each answer

  // One answer per checked author, taken round-robin across the groups so a small group is not crowded
  // out when more than SUMMARY_MAX authors were checked (second click). Page order, then Zhihu's ranking.
  function summaryItems(s) {
    const byGroup = new Map(SUMMARY_GROUPS.map(([g]) => [g, []]));
    const seen = new Set();
    for (const [id, it] of s.items) {
      if (it.state !== "done" || !it.facts || !it.facts.text) continue;
      const token = it.facts.author.url_token;
      if (!token || seen.has(token)) continue;
      const g = SUMMARY_GROUPS.find(([, , , types]) => types.includes(it.entry.result.type));
      if (!g) continue;
      seen.add(token);
      byGroup.get(g[0]).push({ id, type: it.entry.result.type, text: it.facts.text.slice(0, SUMMARY_CHARS) });
    }
    const out = [];
    const lists = [...byGroup.values()];
    for (let i = 0; out.length < SUMMARY_MAX && lists.some((l) => i < l.length); i++) {
      for (const l of lists) if (i < l.length && out.length < SUMMARY_MAX) out.push(l[i]);
    }
    return out;
  }

  async function runSummary(s) {
    const items = summaryItems(s);
    const at = items.map((it) => it.id).join();
    if (!items.length || (s.summary && s.summary.at === at)) return; // nothing new since the last summary
    if (s.summaryBusy) { s.summaryAgain = true; return; } // the mid-run call is still out: redo when it ends
    s.summaryBusy = true;
    paintBar();
    const title = (document.querySelector(".QuestionHeader-title") || {}).innerText || "";
    try {
      const data = await core.summarize(title, items);
      const any = data && SUMMARY_GROUPS.some(([g]) => Array.isArray(data[g]) && data[g].length);
      if (any) s.summary = { at, n: items.length, data }; // n: authors the AI read for this summary
      s.summaryFailed = false;
    } catch (e) {
      s.summaryFailed = true;
      console.warn("[know-the-author] summary", e.code, e.detail, e); // keep the earlier summary, if any; else nothing is shown
    }
    s.summaryBusy = false;
    if (qs === s) paintBar();
    if (s.summaryAgain) { s.summaryAgain = false; runSummary(s); }
  }

  const SUMMARY_BULLETS = 3;   // points shown per group card (the prompt asks for up to 3)
  const SUMMARY_SRC = 3;       // source buttons per point, then "+N"
  const SUMMARY_MID = 10;      // a first summary once this many authors are checked, the final one at the end

  // A source button: "回答 3" = the answer's position in this question (page answers, then Zhihu's ranking).
  // Click scrolls to the answer when it is on the page, else opens it in a new tab.
  function srcButton(s, id, pos) {
    const b = h("button", { class: "kta-src", type: "button", title: "看原回答" }, `回答 ${pos}`);
    b.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const box = boxOf(id);
      const el = box && box.closest(".AnswerItem");
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      else window.open(`https://www.zhihu.com/question/${s.qid}/answer/${encodeURIComponent(id)}`, "_blank", "noopener");
    });
    return b;
  }

  // Three groups; a group with fewer than 2 checked authors gets no card, only a mention in the kta-q-thin line.
  function aiSummary(s) {
    const d = s.summary && s.summary.data;
    if (!d) {
      const hint = s.summaryBusy ? "正在概括各类作者的说法…"
        : s.summaryFailed && !s.running ? "各类作者的观点总结生成失败，可再点一次分析重试。"
        : s.running && s.verdicts.size < SUMMARY_MID ? "再查几位作者后，这里会出现各类作者的观点总结。" : "";
      return hint ? [h("div", { class: "kta-q-hint" }, hint)] : [];
    }
    const pos = new Map([...s.items.keys()].map((id, i) => [id, i + 1]));
    const all = (types) => [...s.verdicts.values()].filter((t) => types.includes(t)).length;
    const cards = [], thin = [], split = [];
    for (const [g, label, cls, types] of SUMMARY_GROUPS) {
      const total = all(types);
      if (!total) continue;
      const pts = Array.isArray(d[g]) ? d[g].filter((p) => p && p.text) : [];
      if (total < 2) { thin.push(`${label} ${total} 位`); continue; }
      // "32 / 72 位作者" when the AI read only part of the group (more than SUMMARY_MAX authors checked)
      const read = (d.counts && d.counts[g]) || 0;
      if (!pts.length) {
        // The AI read 2+ authors of this group and no point had 2 of them behind it (#99): say so instead of
        // dropping the group. read = 0: a mid-run summary made before this group had answers, nothing to say yet.
        if (read >= 2) split.push(`${label} ${total} 位`);
        continue;
      }
      // Coverage: the points are the most common views, not all of them. Say how many authors stand behind the
      // shown points (sum of p.n, capped at the authors read; points can share authors, hence 约), unless they
      // already cover most of the group.
      const shown = pts.slice(0, SUMMARY_BULLETS);
      const base = read || total;
      const behind = Math.min(base, shown.reduce((a, p) => a + (p.n > 0 ? p.n : (p.src || []).length), 0));
      const cov = pts.length > SUMMARY_BULLETS || behind < 0.8 * base
        ? h("div", { class: "kta-q-cov" }, `以上为最集中的说法（约 ${behind} / ${base} 位作者），其余观点较分散`) : null;
      cards.push(h("div", { class: `kta-q-grp kta-q-g-${g}` },
        h("h6", {}, h("span", {}, h("i", { class: `kta-dot ${cls}` }), label),
          h("span", { title: read && read < total ? `AI 读了其中 ${read} 位作者的回答` : "" }, `${read && read < total ? `${read} / ${total}` : total} 位作者`)),
        h("ul", {}, ...shown.map((p) => {
          const src = (p.src || []).filter((id) => pos.has(id));
          // "5 位作者 · 亲身使用" (#99: n = authors behind the point, basis = what they rest on; "作者" so it is not
          // read as a mismatch with the group's "45 位作者"). "1 位作者" says nothing
          // next to "唯一一位", so the count shows from 2. The " ·" before 来源 comes from the CSS (.qm::after).
          const meta = [p.n >= 2 ? `${p.n} 位作者` : null, p.basis || null].filter(Boolean).join(" · ");
          return h("li", { title: p.en || "" }, p.text, src.length || meta ? h("span", { class: "qs" },
            meta ? h("span", { class: src.length ? "qm" : "" }, meta) : null, // no dangling " ·" without sources
            src.length ? "来源 " : null,
            ...src.slice(0, SUMMARY_SRC).map((id) => srcButton(s, id, pos.get(id))),
            src.length > SUMMARY_SRC ? h("span", {}, `+${src.length - SUMMARY_SRC}`) : null) : null);
        })), cov));
    }
    if (!cards.length && !split.length) return [];
    // The final summary failed and the mid-run one is still shown: say it covers only the first authors,
    // so "3 / 72" does not read as the result for all of them.
    const stale = s.summaryFailed && !s.summaryBusy && s.summary.n
      ? h("div", { class: "kta-q-hint" }, `总结更新失败，仅基于前 ${s.summary.n} 位作者`) : null;
    return [h("div", { class: "kta-q-gsum" },
      h("div", { class: "kta-q-ghead" }, h("span", {}, "各类作者怎么说"), h("span", { class: "kta-q-ai" }, "AI 总结 · 仅供参考，点编号看原回答")),
      stale,
      cards.length ? h("div", { class: "kta-q-groups" }, ...cards) : null,
      split.length ? h("div", { class: "kta-q-thin" }, `说法各不相同，没有两位以上一致的观点：${split.join("、")}`) : null,
      thin.length ? h("div", { class: "kta-q-thin" }, `人数太少，不单独总结：${thin.join("、")}`) : null,
      d.note && d.note.text ? h("div", { class: "kta-q-agree" }, `共同点：${d.note.text.replace(/^一致[:：]\s*/, "")}`) : null)];
  }

  // Answers the next click would check: those of the next AUTHORS_PER_CLICK authors, in list order
  function nextClickAnswers(s) {
    const authors = new Set();
    let n = 0;
    for (const [, it] of pendingItems(s)) {
      const t = it.facts.author.url_token;
      if (t && !authors.has(t)) { if (authors.size >= AUTHORS_PER_CLICK) continue; authors.add(t); }
      n++;
    }
    return n;
  }

  // " · 约 2 分钟" from the pace so far; nothing until 3 authors are done (too noisy before)
  function timeLeft(s) {
    if (s.runDone < 3 || s.runDone >= s.runTotal) return "";
    const ms = (s.runTotal - s.runDone) * (Date.now() - s.runStart) / s.runDone;
    return ms < 60000 ? " · 不到 1 分钟" : ` · 约 ${Math.round(ms / 60000)} 分钟`;
  }

  // Progress row, shown once 全部分析 has been clicked: spinner + bar + step while running (the button reads
  // "分析中…"), then the next-click button or "已全部分析" with the coverage line.
  function paintProgress(s, el, btn, total, pending, more) {
    el.hidden = !s.ran;
    if (!s.ran) return;
    const checked = [...s.items.values()].filter((it) => it.state === "done").length;
    const step = s.phase === "list" && !s.runTotal
      ? `正在读取回答列表 · ${s.items.size}${total ? `/${total}` : ""}`
      : `正在查看作者主页 · ${s.runDone}/${s.runTotal}${timeLeft(s)}`;
    // never backwards: the total grows while the list loads, which would pull the bar back
    const pc = s.pcShown = Math.max(s.pcShown || 0, s.runTotal ? Math.round((s.runDone / s.runTotal) * 100) : 0);
    // when the list has ended, what Zhihu actually listed (its count can be higher; the result line says why)
    const of = s.end ? s.items.size : Math.max(total ?? 0, s.items.size);
    const nohist = [...s.items.values()].filter((it) => it.state === "nohist").length;
    // anonymous answers have no author to check: count them, so checked + nohist + anon + left = all
    const anon = [...s.items.values()].filter((it) => it.state === "anon").length;
    const cover = `已查 ${checked} / ${of} 个回答${nohist ? ` · ${nohist} 个回答的作者历史读不到，可在该回答下重试` : ""}`
      + (anon ? ` · ${anon} 个匿名回答已跳过` : "");
    btn.hidden = s.running; // the stop button stands in for it while running
    const key = s.running ? "run" : `done:${btn.textContent}:${cover}`;
    if (el.dataset.key !== key || btn.parentNode !== el) { // rebuild only on change (MutationObserver loop)
      el.dataset.key = key;
      if (s.running) {
        const stop = h("button", { class: "kta-q-stop", type: "button", title: "已开始的作者会查完，其余留到下次" }, "停止");
        stop.addEventListener("click", (ev) => { ev.stopPropagation(); s.cancel = true; paintBar(); });
        el.replaceChildren(h("span", { class: "kta-spinner" }),
          h("div", { class: "kta-q-pbar" }, h("div", {}, h("i", {})), h("span", {})), stop, btn);
      } else {
        el.replaceChildren(btn, h("span", { class: "kta-q-thin" }, cover));
      }
    }
    if (!s.running) return;
    // Same bar, new width: it glides over about one author's time, so it creeps instead of jumping.
    const bar = el.querySelector(".kta-q-pbar i");
    if (bar.style.width !== `${pc}%`) {
      const avg = s.runDone ? (Date.now() - s.runStart) / s.runDone : 1500;
      bar.style.transitionDuration = `${Math.round(Math.min(6000, Math.max(400, avg)))}ms`;
      bar.style.width = `${pc}%`;
    }
    setText(el.querySelector(".kta-q-pbar span"), s.cancel ? "正在停止，已开始的作者查完就停" : step);
    const stop = el.querySelector(".kta-q-stop");
    stop.disabled = !!s.cancel;
    setText(stop, s.cancel ? "停止中…" : "停止");
  }

  // Answers not on the page yet, with a link to each: sellers and agencies by the AI, and before the AI has
  // looked, the ones the answer list already shows signs for ("预判", replaced by the verdict when it comes)
  function paintMore(s, el) {
    const onPage = new Set(answerList().map((a) => factsOf(a).answer_id));
    const flagged = [], pre = [];
    for (const [id, it] of s.items) {
      if (onPage.has(id)) continue;
      if (it.state === "done") { if (FLAGGED.has(it.entry.result.type)) flagged.push([id, it]); }
      else if (it.state !== "anon" && preSignals(it).length) pre.push([id, it]);
    }
    const off = flagged.concat(pre);
    const key = off.map(([id, it]) => `${id}:${it.state}`).join(",");
    if (el.dataset.key === key) return; // rebuild only on change (MutationObserver loop)
    el.dataset.key = key;
    el.hidden = !off.length;
    const extra = off.length > 10 ? [h("span", {}, `等 ${off.length} 个`)] : [];
    el.replaceChildren(...(off.length ? [h("span", {}, "不在本页的回答："), ...off.slice(0, 10).map(([id, it]) =>
      h("a", { class: "kta-q-link", href: `https://www.zhihu.com/question/${s.qid}/answer/${encodeURIComponent(id)}`, target: "_blank", rel: "noopener" },
        it.state === "done"
          ? h("span", { class: `kta-type ${core.TYPE_CLASS[it.entry.result.type] || "kta-t-unknown"}` }, it.entry.result.type)
          : h("span", { class: "kta-chip", title: "来自知乎回答列表，未经 AI 判断" }, `预判 · ${preSignals(it)[0]}`),
        (it.entry && it.entry.name) || (it.facts && it.facts.author.name) || "")), ...extra] : []));
  }

  function paintBar() {
    const bar = document.querySelector(".kta-q-bar");
    if (!bar || !qs) return;
    const s = qs;
    syncPage(s);
    const pending = pendingItems(s).length;
    const total = s.total ?? pageTotal();
    const more = !s.noApi && !s.end && !(total != null && s.items.size >= total);
    paintSummary(s, bar.querySelector(".kta-q-sum"));
    setText(bar.querySelector(".kta-q-facts"), factsLine(s));
    const btn = bar.querySelector(".kta-btn");
    btn.disabled = s.running || (!pending && !more);
    setText(btn, s.running ? "分析中…"
      : !s.ran ? ((more ? total ?? 0 : pendingAuthors(s)) > AUTHORS_PER_CLICK ? `全部分析（先查 ${AUTHORS_PER_CLICK} 位作者）`
        : !more ? `全部分析（${pending}）` : total == null ? "全部分析" : `全部分析（${total} 个回答）`)
      : pending ? `继续查下 ${nextClickAnswers(s)} 个回答`
      : more ? "继续读取更多回答"
      : "已全部分析");
    paintProgress(s, bar.querySelector(".kta-q-prog"), btn, total, pending, more);
    const res = bar.querySelector(".kta-q-result");
    const note = s.listNote;
    setText(res, [s.stop && core.MSG[s.stop], note].filter(Boolean).join(" · "));
    res.hidden = !res.textContent;
    paintMore(s, bar.querySelector(".kta-q-more"));
  }

  // Page after page until the list ends or MAX_PER_CLICK new answers, at "list" priority (ahead of the
  // author checks). onPage() starts answers on screen at once; the rest wait for the whole list.
  async function loadList(s, onPage) {
    const title = (document.querySelector(".QuestionHeader-title") || {}).innerText || "";
    const start = s.items.size;
    let read = 0;
    while (!s.end && !s.cancel && s.items.size - start < MAX_PER_CLICK) {
      try {
        const r = await core.questionAnswers(s.qid, { next: s.next, limit: PAGE, title, priority: "list" });
        read += r.answers.length;
        s.listRead = true;
        for (const f of r.answers) {
          const hint = (r.authors || {})[f.author.url_token] || null;
          const it = s.items.get(f.answer_id);
          if (!it) s.items.set(f.answer_id, { facts: f, hint, state: "new" });
          else if (!it.hint) it.hint = hint; // a page answer: its author gets the light check too
        }
        s.next = r.next;
        s.end = r.end || !r.answers.length;
        if (r.total != null) s.total = r.total;
        onPage();
      } catch (e) {
        console.warn("[know-the-author] question answers", e);
        if (e.code === "blocked" || e.code === "nokey") s.stop = e.code;
        else {
          // 403 / no list: what was read so far (or the loaded answers only), no more tries on this page
          s.noApi = true;
          s.listNote = read ? `知乎中途停止了回答列表，已读取 ${s.items.size} 个` : "知乎未允许读取更多回答，只分析了本页已加载的";
        }
        return;
      }
      paintBar();
    }
    // Zhihu's answer count includes answers its list does not return (folded, deleted, hidden): say so, or
    // "已查 21 / 21" next to "共 30 个" looks like 9 answers were skipped
    if (s.end && s.total != null && s.items.size < s.total && !s.listNote) {
      s.listNote = `知乎显示 ${s.total} 个回答，列表只返回了 ${s.items.size} 个（其余可能被折叠或删除）`;
    }
  }

  async function runItem(s, id, it, priority = "batch") {
    const token = it.facts.author.url_token;
    let box = boxOf(id);
    if (box) box.hidden = false;
    if (!token) {
      it.state = "anon";
      if (box) renderError(box, "anon");
      return;
    }
    it.state = "running";
    if (box) renderLoading(box, "准备中…");
    try {
      const entry = await analyzeAuthor(token, it.facts, {
        priority, hint: it.hint || (boxOf(id) ? pageHint(boxOf(id).closest(".AnswerItem"), it.facts) : null), onStep: (t) => { const b = boxOf(id); if (b) renderLoading(b, t); }
      });
      markDone(s, id, token, entry);
      box = boxOf(id);
      if (box) renderResult(box, token, entry);
    } catch (e) {
      console.warn("[know-the-author]", e);
      it.state = e.code === "history" ? "nohist" : "failed"; // "failed": the button sends it again
      if (e.code === "blocked" || e.code === "nokey") s.stop = e.code;
      box = boxOf(id);
      const el = box && box.closest(".AnswerItem");
      if (box) renderError(box, e.code || "zhihu", () => onClick(el, box, true));
    }
  }

  async function runAll() {
    const s = qs;
    if (!s || s.running) return;
    const first = !s.ran;
    s.running = true;
    s.ran = true;
    s.stop = null;
    s.summaryFailed = false;
    syncPage(s);
    paintBar();
    s.runTotal = 0;
    s.runDone = 0;
    s.pcShown = 0;
    s.cancel = false;
    s.runStart = Date.now();
    // Up to AUTHORS_PER_CLICK authors per click, each with the full check; the rest stay for the next click.
    // Which ones: answers on screen, then authors the list shows signs for (cards, contacts in signature,
    // org, advertiser), then the rest of the page, then the list in Zhihu's order. The first two run at
    // "batchFirst" and pass clean authors queued earlier. Another answer by a chosen author is free.
    // While the list loads only answers on screen start; the rest are chosen once the whole list is known.
    // A few authors at a time (enough to keep Zhihu's queue busy), so 停止 can leave the rest for next click.
    const runs = [], todo = [];
    let active = 0;
    const pump = () => {
      while (active < POOL && todo.length && !s.cancel && !s.stop) {
        const [id, it, priority] = todo.shift();
        active++;
        runs.push(runItem(s, id, it, priority).then(() => {
          active--;
          s.runDone++;
          // a first summary once SUMMARY_MID authors are checked, so the panel says something during a long run
          if (!s.summary && !s.summaryBusy && !s.summaryFailed && s.verdicts.size >= SUMMARY_MID && s.runDone < s.runTotal) runSummary(s);
          pump();
          paintBar();
        }));
      }
    };
    const started = new Set();
    const chosen = new Set(); // authors of this click
    const launch = (onScreenOnly = false) => {
      if (s.stop || s.cancel) return;
      const rank = (id) => {
        const box = boxOf(id);
        const r = box && box.closest(".AnswerItem").getBoundingClientRect();
        if (r && r.bottom > 0 && r.top < innerHeight) return 0;
        if (preSignals(s.items.get(id)).length) return 1;
        return box ? 2 : 3;
      };
      const jobs = pendingItems(s).filter(([id]) => !started.has(id))
        .map((j, i) => [j, rank(j[0]), i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]);
      for (const [[id, it], r] of jobs) {
        if (onScreenOnly && r > 0) continue;
        const token = it.facts.author.url_token;
        if (token && !chosen.has(token)) {
          if (chosen.size >= AUTHORS_PER_CLICK) continue;
          chosen.add(token);
        }
        started.add(id);
        s.runTotal++;
        todo.push([id, it, r <= 1 ? "batchFirst" : "batch"]);
      }
      pump();
      paintBar();
    };
    // The list's first page comes first (one request, ~1.7 s): its author objects let page answers get the
    // light check too. Then authors start while the next pages load at a higher priority.
    const total = s.total ?? pageTotal();
    const known = total != null && s.items.size >= total;
    if (!s.noApi && !s.end && !known && (first || !pendingItems(s).length)) {
      s.phase = "list";
      paintBar();
      await loadList(s, () => launch(true));
    }
    s.phase = "ai";
    launch();
    while (runs.length) await Promise.all(runs.splice(0)); // pump() adds more while these finish
    s.running = false;
    s.cancel = false; // the authors not started stay "new": the button offers them next
    s.phase = "";
    // done while the user is on another tab: a quiet ✓ in the tab title until they come back
    if (document.hidden && !document.title.startsWith("✓ ")) {
      document.title = `✓ ${document.title}`;
      document.addEventListener("visibilitychange", () => {
        document.title = document.title.replace(/^✓ /, "");
      }, { once: true });
    }
    paintBar();
    if (s.stop !== "nokey") runSummary(s); // after the last verdict; not awaited (the button is free again)
  }

  function attachBar() {
    const qid = questionId();
    const old = document.querySelector(".kta-q-bar");
    if (old && old.dataset.qid !== qid) old.remove();
    if (!qid) return;
    questionState(qid);
    if (document.querySelector(".kta-q-bar")) return;
    const column = document.querySelector(".Question-mainColumn");
    if (!column) return;
    const btn = h("button", { class: "kta-btn", type: "button" }, "全部分析");
    btn.addEventListener("click", (ev) => { ev.stopPropagation(); runAll(); });
    const bar = h("div", { class: "kta-q-bar", "data-qid": qid },
      h("div", { class: "kta-q-by" }, "Know the Author · 谁在回答这个问题"),
      h("div", { class: "kta-q-sum", hidden: "" }),
      h("div", { class: "kta-q-line" },
        h("span", { class: "kta-q-facts", title: "来自页面和知乎回答列表，未经 AI 判断" }), btn),
      h("div", { class: "kta-q-prog", hidden: "" }),
      h("div", { class: "kta-q-result" }),
      h("div", { class: "kta-q-more", hidden: "" }));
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
})();
