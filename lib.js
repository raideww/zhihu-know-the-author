// Pure helpers: text extraction and model-free counting (step 3 of the spec).
// Loaded before content.js; also runs in Node for tests (test/lib.test.js).

const KTA = (() => {
  const CONTACT_RE = /(微信|威信|薇信|V信|v信|VX|vx|Vx|QQ|qq|扣扣|加我|私信我|公众号)/g;
  const PHONE_RE = /(?<!\d)1[3-9]\d{9}(?!\d)/g;
  const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
  // Author signature / profile only: words like 咨询 or 合作 are too common inside answer text.
  // Live misses on 2026-12-02: "购机&咨询联系：moyu6860", "合作看简介 alxybz130191",
  // "朋友→_→sss1042015598", "文章下购机咨询", "新势力优选带货".
  // Seller words only in a contact context: bare 咨询 / 合作 / 代理 / 商务 also mean jobs and fields
  // (心理咨询师, 专利代理师, 商务英语, 合作协议) and must not flag professionals.
  const PROFILE_WORD_RE = new RegExp("(带货|商务合作|购机咨询|招代理|代理商|联系方式|联系[:：]|" +
    "(?:私信|联系)(?:咨询|合作)|" +
    "(?:合作|咨询)(?=请|看|联系|私信|加|找|洽谈|微|[vV]|Q|q))", "g");
  // A bare account ID after ":" or "→" must mix letters and digits (moyu6860, sss1042015598):
  // plain words and dates ("坐标：Shanghai", "更新于：20231201") are not contacts.
  const ID_AFTER_RE = /(?:[:：]|→)\s*((?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{6,20})(?![A-Za-z0-9])/g;

  // Brand/organisation candidates
  const LATIN_RE = /\b[A-Za-z][A-Za-z0-9&]{2,}\b/g;
  const LATIN_STOP = new Set([
    "the", "and", "for", "you", "app", "pdf", "http", "https", "www", "com", "cn", "html",
    "not", "are", "with", "this", "that", "from", "have", "was", "but", "can", "all", "ok", "some",
    "zhihu", "gpa", "ielts", "toefl", "gre", "gmat", "sat", "act", "phd", "msc", "mba", "ai", "iphone",
    // Technical tokens that topped repeated_names on live laptop / headphone authors (2026-12-02)
    "pro", "max", "air", "mini", "plus", "ultra", "lite", "neo", "res", "hifi", "enc", "anc", "ldac", "aac",
    "ram", "ssd", "cpu", "gpu", "npu", "usb", "hdmi", "oled", "lcd", "hdr", "ips", "led", "wifi", "ios",
    "mac", "type", "dci", "srgb", "rtx", "gtx", "ddr", "ddr5", "rj45", "ipx4", "ipx5", "cad", "fps", "diy", "app"
  ]);
  const ORG_RE = /[一-龥A-Za-z0-9]{2,4}(?:留学|教育|机构|公司|集团|品牌|旗舰店|工作室|中介|学院|咨询|科技|医院|诊所)/g;

  // Frequent function words in question titles, excluded from topic terms
  const TITLE_STOP = new Set([
    "什么", "如何", "怎么", "怎样", "为什么", "是否", "哪些", "哪个", "有没", "没有", "可以", "应该",
    "现在", "一个", "自己", "大家", "知道", "觉得", "看待", "评价", "这个", "那个", "还是", "需要",
    "么样", "样的", "有什", "有哪", "是什", "的人", "怎么", "么办", "推荐", "哪款", "值得"
  ]);

  const ENTITIES = { "&nbsp;": " ", "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };

  function htmlToText(html) {
    return String(html || "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|li|h\d|blockquote|figure)>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&(nbsp|amp|lt|gt|quot|#39);/g, (m) => ENTITIES[m])
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function short(s, n) {
    s = String(s || "").replace(/\s+/g, " ").trim();
    return s.length > n ? s.slice(0, n) + "…" : s;
  }

  // "微信" / "QQ" / "公众号" count only in a contact context. Live test 06 (04.12): "给领导群发一条微信",
  // "微信双开", "工资的微信转账" were read as contacts and two clean authors were called sellers.
  // Context: an ID or ":" after the word, "搜 / 号 / 名" after it, 加 / 联系 / 私 / 扫 / 搜 / 关注 / 戳 before it,
  // or "同名 / 全网" next to it.
  const CONTACT_AFTER_RE = /^\s*(?:号|名|ID|id)?\s*(?:[:：]|[【「“"《]|搜|(?=[A-Za-z0-9_-]*[A-Za-z0-9])[A-Za-z0-9_-]{5,})/;
  const CONTACT_BEFORE_RE = /(?:加|添加|联系|私|扫|搜|关注|戳|找|我的|看我)(?:我|个|一下)?(?:的)?\s*$/;
  function contactInContext(text, m) {
    if (m[1] === "加我" || m[1] === "私信我") return true;
    const before = text.slice(Math.max(0, m.index - 4), m.index);
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 24);
    // "公众号/小红书/抖音… 同名", "全网同名": the author points to their own channels
    const around = text.slice(Math.max(0, m.index - 6), m.index + m[0].length + 40);
    return CONTACT_BEFORE_RE.test(before) || CONTACT_AFTER_RE.test(after) || /同名|全网/.test(around);
  }

  function findContacts(text) {
    text = String(text || "");
    const keywords = new Set();
    const snippets = [];
    for (const m of text.matchAll(CONTACT_RE)) {
      if (!contactInContext(text, m)) continue;
      keywords.add(m[1]);
      if (snippets.length < 3) {
        snippets.push(text.slice(Math.max(0, m.index - 12), m.index + m[0].length + 18).replace(/\s+/g, " "));
      }
    }
    const phones = (text.match(PHONE_RE) || []).length;
    const emails = (text.match(EMAIL_RE) || []).length;
    return {
      found: keywords.size > 0 || phones > 0 || emails > 0,
      keywords: [...keywords],
      phones,
      emails,
      snippets
    };
  }

  // Contacts in the author's signature / profile, with seller words and bare IDs.
  function findProfileContacts(text) {
    text = String(text || "");
    const base = findContacts(text);
    const keywords = new Set(base.keywords);
    const snippets = base.snippets.slice();
    for (const re of [PROFILE_WORD_RE, ID_AFTER_RE]) {
      for (const m of text.matchAll(re)) {
        keywords.add(re === ID_AFTER_RE ? "账号" : m[1]);
        if (snippets.length < 3) snippets.push(text.slice(Math.max(0, m.index - 12), m.index + m[0].length + 18).replace(/\s+/g, " "));
      }
    }
    return { ...base, found: base.found || keywords.size > 0, keywords: [...keywords], snippets: [...new Set(snippets)] };
  }

  function decodeTarget(href) {
    const m = String(href).match(/link\.zhihu\.com\/\?target=([^&"]+)/);
    if (!m) return href;
    try { return decodeURIComponent(m[1]); } catch { return m[1]; }
  }

  function domainOf(href) {
    try {
      return new URL(decodeTarget(href), "https://www.zhihu.com").hostname.replace(/^www\./, "");
    } catch {
      return null;
    }
  }

  function isExternalDomain(d) {
    return !!d && !/(^|\.)(zhihu\.com|zhimg\.com)$/.test(d);
  }

  const CARD_TAG_RE = /mcn-link-card|ad-link-card|MCNLinkCard|data-mcn-id|GoodsCard|goods-card/;

  // Count product cards and external link domains in answer HTML (API `content`).
  function scanHtml(html) {
    html = String(html || "");
    let cards = 0;
    const domains = [];
    for (const m of html.matchAll(/<a\b[^>]*>/gi)) {
      const tag = m[0];
      if (CARD_TAG_RE.test(tag)) { cards++; continue; }
      const href = (tag.match(/href="([^"]+)"/) || [])[1];
      if (!href) continue;
      const d = domainOf(href.replace(/&amp;/g, "&"));
      if (isExternalDomain(d)) domains.push(d);
    }
    // Card containers that are not <a> tags
    for (const m of html.matchAll(/<(div|span|figure)\b[^>]*>/gi)) {
      if (CARD_TAG_RE.test(m[0])) cards++;
    }
    return { cards, domains: [...new Set(domains)] };
  }

  // Brand/organisation names mentioned in one answer (unique per answer).
  function extractNames(text, domains = []) {
    text = String(text || "");
    const names = new Set();
    for (const m of text.matchAll(LATIN_RE)) {
      const w = m[0];
      const lw = w.toLowerCase();
      // "RTX40", "Ultra5", "Pro14", "DDR5": spec words with a number, not brands
      if (w.length < 3 || LATIN_STOP.has(lw) || LATIN_STOP.has(lw.replace(/\d+[a-z]?$/, ""))) continue;
      // Keep words that look like names: capitalised or all caps
      if (/^[A-Z]/.test(w)) names.add(w);
    }
    for (const m of text.matchAll(ORG_RE)) names.add(m[0]);
    for (const d of domains) names.add(d);
    return names;
  }

  function titleTerms(title) {
    const t = String(title || "").replace(/[^一-龥]/g, " ");
    const terms = new Set();
    for (const chunk of t.split(/\s+/)) {
      for (let i = 0; i + 2 <= chunk.length; i++) {
        const bg = chunk.slice(i, i + 2);
        if (!TITLE_STOP.has(bg)) terms.add(bg);
      }
    }
    return terms;
  }

  /**
   * items: [{ questionId, title, html }]
   * Returns { stats, answers } where answers are compact (<= ~300 chars each).
   */
  function summarizeHistory(items) {
    const nameCount = new Map();
    const termCount = new Map();
    const questions = new Set();
    let withCards = 0, withContacts = 0, withLinks = 0;
    const answers = [];

    for (const it of items) {
      const text = htmlToText(it.html);
      const scan = scanHtml(it.html);
      const contacts = findContacts(text);
      if (scan.cards > 0) withCards++;
      if (contacts.found) withContacts++;
      if (scan.domains.length) withLinks++;
      if (it.questionId) questions.add(String(it.questionId));

      for (const n of extractNames(text, scan.domains)) nameCount.set(n, (nameCount.get(n) || 0) + 1);
      for (const t of titleTerms(it.title)) termCount.set(t, (termCount.get(t) || 0) + 1);

      const title = short(it.title, 60);
      answers.push({
        kind: it.kind || "回答",
        q: title,
        text: short(text, Math.max(80, 280 - title.length)),
        cards: scan.cards,
        links: scan.domains.slice(0, 3),
        contact: contacts.found ? contacts.keywords.concat(contacts.phones ? ["电话"] : [], contacts.emails ? ["邮箱"] : []) : []
      });
    }

    const repeated = [...nameCount.entries()]
      .filter(([, c]) => c >= 3)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([name, count]) => ({ name, count }));

    const topTerms = [...termCount.entries()]
      .filter(([, c]) => c >= 3)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([term, count]) => ({ term, count }));

    return {
      stats: {
        total: items.length,
        with_product_cards: withCards,
        with_contacts: withContacts,
        with_external_links: withLinks,
        repeated_names: repeated,
        distinct_questions: questions.size,
        top_title_terms: topTerms
      },
      answers
    };
  }

  // ---------- Profile + payload (shared by content.js and the Node e2e test) ----------
  const PROFILE_INCLUDE = [
    "headline", "description", "badge", "badge_v2", "is_org", "org_verify_status", "is_advertiser",
    "mcn_company", "business", "employments", "answer_count", "articles_count", "follower_count", "voteup_count",
    // Zhihu's own paid consultation block on the profile ("付费咨询 · 46 次咨询 · 5.0"), 05.12
    "widgets"
  ].join(",");

  // Paths are relative to https://www.zhihu.com; core.js adds the host. From zhuanlan.zhihu.com pages
  // the same calls work cross-origin with cookies (checked live 2026-12-02, status 200).
  const API = "/api/v4";

  function profileUrl(token) {
    return `${API}/members/${encodeURIComponent(token)}?include=${PROFILE_INCLUDE}`;
  }

  function historyUrl(token, limit = 20) {
    const include = "data[*].content,question.title,question.id,created_time";
    return `${API}/members/${encodeURIComponent(token)}/answers?include=${encodeURIComponent(include)}` +
      `&offset=0&limit=${limit}&sort_by=created`;
  }

  // Articles (专栏). Agency authors such as the UNILINK consultant write mostly articles:
  // 20 / 20 of his latest articles mention UNILINK (live check 2026-12-02).
  function articlesUrl(token, limit = 10) {
    const include = "data[*].content,title,created";
    return `${API}/members/${encodeURIComponent(token)}/articles?include=${encodeURIComponent(include)}` +
      `&offset=0&limit=${limit}&sort_by=created`;
  }

  function pick(o, ...keys) {
    for (const k of keys) if (o && o[k] != null && o[k] !== "") return o[k];
    return null;
  }

  // Accepts both API (snake_case) and initialData (camelCase) shapes.
  function normalizeProfile(u, token) {
    if (!u) return { url_token: token };
    const v2 = u.badgeV2 || u.badge_v2 || {};
    // Professional licences live in detail_badges; put them first so the slice below keeps them.
    const badges = [].concat(v2.detailBadges || v2.detail_badges || [], u.badge || []);
    const employments = (u.employments || []).map((e) =>
      [e.company && e.company.name, e.job && e.job.name].filter(Boolean).join(" ")).filter(Boolean);
    // widgets: [{ widgetType: "paid_consult", title: "付费咨询", description: "46 次咨询", score: 5 }]
    const pc = (u.widgets || []).find((w) => (w.widgetType || w.widget_type) === "paid_consult");
    const pcCount = pc ? Number((String(pc.description || "").match(/\d+/) || [])[0] || 0) : 0;
    return {
      url_token: token,
      name: u.name || "",
      headline: short(u.headline, 120),
      description: short(htmlToText(u.description), 300),
      verification: [...new Set(badges.map((b) => b.description || b.title).filter(Boolean))].slice(0, 5),
      is_org: !!pick(u, "is_org", "isOrg"),
      org_verify_status: pick(u, "org_verify_status", "orgVerifyStatus"),
      is_advertiser: !!pick(u, "is_advertiser", "isAdvertiser"),
      mcn_company: pick(u, "mcn_company", "mcnCompany") || null,
      business: (u.business && u.business.name) || null,
      employments: employments.slice(0, 3),
      answer_count: pick(u, "answer_count", "answerCount"),
      follower_count: pick(u, "follower_count", "followerCount"),
      // Zhihu paid consultation (知乎付费咨询): offered on the platform, with the number of consultations so far
      paid_consult: pc ? { consultations: pcCount, score: typeof pc.score === "number" ? pc.score : null } : null
    };
  }

  /**
   * profile: raw member object; history: raw /answers response; articles: raw /articles response or null;
   * current: page facts or null. The 20 most recent answers plus recent articles (see `room`) are summarised together.
   */
  function buildPayload({ token, profile, history, articles, current }) {
    const author = normalizeProfile(profile, token);
    // The API sometimes returns more than `limit` items (seen: 37–39 for limit=20)
    const ans = ((history && history.data) || []).slice(0, 20).map((a) => ({
      kind: "回答",
      questionId: a.question && a.question.id,
      title: (a.question && a.question.title) || "",
      html: a.content || a.excerpt || "",
      t: a.created_time || 0
    }));
    const artsAll = ((articles && articles.data) || []).slice(0, 20).map((a) => ({
      kind: "文章",
      questionId: `p${a.id}`,
      title: a.title || "",
      html: a.content || a.excerpt || "",
      t: a.created || 0
    }));
    // Answers are never displaced: the prompt's 「最近 20 条回答里有 4 条…」 counts answers (#75; validation 06
    // A01/A08/B56 were sellers whose carded answers were pushed out by articles). Articles fill the free slots,
    // and at least 5 always come along, so agency authors who mostly write articles are still seen.
    const room = Math.max(5, 20 - ans.length);
    const arts = artsAll.sort((a, b) => b.t - a.t).slice(0, room);
    const items = ans.concat(arts).sort((a, b) => b.t - a.t);
    const { stats, answers } = summarizeHistory(items);
    const pc = findProfileContacts(`${author.headline || ""}\n${author.description || ""}`);
    return {
      author: { ...author, contacts_in_profile: pc.found ? pc.snippets : [] },
      current_answer: current || null,
      history_stats: {
        ...stats,
        answers_in_sample: ans.length,
        articles_in_sample: arts.length,
        answers_total_on_profile: (history && history.paging && history.paging.totals) ?? null,
        articles_total_on_profile: (articles && articles.paging && articles.paging.totals) ?? null
      },
      recent_answers: answers
    };
  }

  // ---------- Zhida (zhida.zhihu.com) ----------
  // Source: GET /ai_ingress/session/{id}/list, checked 2026-12-02. Not a public API.
  // items[].messages[].data is a list of events: Init, Cards, Answer, RecommendQueries, End.
  // Answer.summary marks citations as <cite data-id='N'>; Answer.cite_dict[N].card_idx points into Cards;
  // Cards[i].labels[type=author].data is the cited author. Cite order in the text = chip order on the page.

  /** All answer messages of a session, oldest first. */
  function zhidaAnswerMessages(list) {
    const items = ((list && list.items) || []).slice().sort((a, b) => (a.send_time || 0) - (b.send_time || 0));
    const out = [];
    for (const it of items) {
      for (const m of it.messages || []) {
        if ((m.data || []).some((e) => e.event === "Answer")) out.push(m);
      }
    }
    return out;
  }

  /** Ordered citations of one answer message: [{ cite_id, source, author }]. author is null for non-Zhihu or anonymous sources. */
  function zhidaCitations(message) {
    const events = {};
    for (const e of (message && message.data) || []) events[e.event] = e.data;
    const answer = events.Answer || {};
    const cards = Array.isArray(events.Cards) ? events.Cards : [];
    const dict = answer.cite_dict || {};
    const ids = [...String(answer.summary || "").matchAll(/<cite data-id=['"]?(\d+)/g)].map((m) => m[1]);
    return ids.map((id) => {
      const cite = dict[id] || {};
      const card = cards[cite.card_idx];
      const label = card && (card.labels || []).find((l) => l.type === "author");
      const u = label && label.data;
      const badges = (u && u.badge_info && u.badge_info.detail_badges) || [];  // licences only, so no reorder needed
      return {
        cite_id: id,
        source: card ? {
          title: card.title || "",
          url: card.url || "",
          abstract: card.content_abstract || "",
          snippet: htmlToText(cite.snippet || "")
        } : null,
        author: u && !u.is_anonymous && (u.url_token || u.id) ? {
          token: u.url_token || u.id,
          name: u.name || "",
          headline: short(u.headline, 100),
          verification: [...new Set(badges.map((b) => b.description || b.title).filter(Boolean))].slice(0, 5),
          metrics: u.author_metrics || "",
          user_type: u.user_type || ""
        } : null
      };
    });
  }

  /** Page facts for the classifier from one Zhida citation (same shape as content.js collectFacts). */
  function zhidaFacts(cit) {
    const src = cit.source || {};
    const text = [src.snippet, src.abstract].filter(Boolean).join("\n");
    const contacts = findContacts(text);
    const sign = findProfileContacts((cit.author && cit.author.headline) || "");
    const m = String(src.url).match(/\/answer\/(\d+)/);
    const p = String(src.url).match(/zhuanlan\.zhihu\.com\/p\/(\d+)/);
    return {
      kind: p ? "文章" : "回答",
      answer_id: m ? m[1] : (p ? `p${p[1]}` : null),
      question: short(src.title, 100),
      text: short(text, 1500),
      author: {
        url_token: cit.author && cit.author.token,
        name: (cit.author && cit.author.name) || "",
        headline: (cit.author && cit.author.headline) || "",
        verification: ((cit.author && cit.author.verification) || []).join("；")
      },
      product_cards: [],
      external_links: [],
      contacts: { keywords: contacts.keywords, phones: contacts.phones, emails: contacts.emails, snippets: contacts.snippets },
      contacts_in_signature: sign.found ? sign.snippets : [],
      card_count: 0,
      cited_by_zhida: true
    };
  }

  // Chip text (may end in "…") is the start of the cited author's name.
  function chipFits(text, cit) {
    const t = String(text || "").trim().replace(/…$/, "");
    return !!(t && cit && cit.author && (cit.author.name === t || cit.author.name.startsWith(t)));
  }

  /**
   * Pairs the chips of one answer (their texts, in page order) with that answer's citations.
   * Returns { pairs, matched, authors, strict }: pairs[i] = citation index for chip i, or -1.
   * strict: same count and every author citation fits its chip (the normal case).
   * Otherwise chips and citations are aligned in order and a chip or citation without a partner is skipped,
   * so one odd chip no longer leaves the whole answer undecorated (#66).
   */
  function zhidaAlign(texts, cits) {
    const authors = cits.filter((c) => c.author).length;
    if (texts.length === cits.length && cits.every((c, i) => !c.author || chipFits(texts[i], c))) {
      return { pairs: cits.map((c, i) => (c.author ? i : -1)), matched: authors, authors, strict: true };
    }
    // Order-keeping alignment with the most fitting pairs; among equals, pairs nearest their own position.
    const n = texts.length, m = cits.length;
    const best = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        const take = chipFits(texts[i], cits[j]) ? 1000 - Math.abs(i - j) + best[i + 1][j + 1] : -1;
        best[i][j] = Math.max(take, best[i + 1][j], best[i][j + 1]);
      }
    }
    const pairs = new Array(n).fill(-1);
    let matched = 0;
    for (let i = 0, j = 0; i < n && j < m;) {
      if (chipFits(texts[i], cits[j]) && best[i][j] === 1000 - Math.abs(i - j) + best[i + 1][j + 1]) {
        pairs[i++] = j++; matched++;
      } else if (best[i][j] === best[i + 1][j]) i++;
      else j++;
    }
    return { pairs, matched, authors, strict: false };
  }


  // ---------- Light check (core.js loadLight; demo/tools/live-to-payloads.js --light) ----------
  // For authors met in a question's answer list (hint = the author object from that list: name, headline,
  // badge_v2, is_org, is_advertiser). One request, the latest 20 answers; the profile only when something looks
  // commercial or the author may offer paid consultations (it adds description, mcn_company, business,
  // employments, widgets); articles only when the author has fewer than 5 answers (agency writers post articles).
  const HINT_KEYS = ["name", "headline", "is_org", "is_advertiser", "badge", "badge_v2", "org_verify_status"];
  function cleanHint(h) {
    if (!h || typeof h !== "object") return null;
    const out = {};
    for (const k of HINT_KEYS) if (h[k] != null) out[k] = h[k];
    return out;
  }

  // Page facts that are commercial signals by themselves (cards, links, contacts)
  function hasSignals(c) {
    return !!c && ((c.card_count || 0) > 0 || (c.product_cards || []).length > 0 ||
      (c.external_links || []).length > 0 || ((c.contacts && c.contacts.keywords) || []).length > 0 ||
      (c.contacts_in_signature || []).length > 0);
  }

  // A profile read can succeed and still come back without the badge the answer list showed
  // (validation 06, A29: a lawyer's licence present in the first read, empty in the second).
  // Badge fields and the advertiser flag the profile lacks are taken from the hint.
  function keepHintBadge(profile, hint) {
    const hasBadge = (o) => !!(o && ((o.badge_v2 && (o.badge_v2.detail_badges || []).length) || (o.badge || []).length));
    const out = { ...profile };
    if (!hasBadge(profile) && hasBadge(hint)) { out.badge = hint.badge; out.badge_v2 = hint.badge_v2; }
    if (hint.is_advertiser && !profile.is_advertiser) out.is_advertiser = true;
    return out;
  }

  // Paid consultation on Zhihu (知乎付费咨询, "46 次咨询 · 5.0") shows only in the profile (widgets, Ilya 05.12).
  // A clean author offering it often has no cards and no contacts, so the light check would never see it.
  // Fetching every profile costs ~50 extra requests per 全部分析 click (blocks came at ~100-130 in a row),
  // so the profile is read only for authors who may offer consultations: a profession / 咨询 in the signature,
  // a licence in badge_v2.detail_badges or another badge's text. A licensed lawyer stays 专业人士 either way
  // (the note 提供付费咨询 is the gain); one without a licence who sells consultations becomes 商家或品牌.
  const CONSULT_RE = /咨询|律师|律所|法律|法务|医生|医师|大夫|药师|中医|牙医|口腔|心理|治疗师|营养师|会计|税务|理财|规划师|顾问/;
  // detail_badges also holds ordinary badges (话题下的优秀答主), so a licence counts only when its text names a profession.
  function mayConsult(hint) {
    const v2 = hint.badge_v2 || {};
    const badges = [].concat(v2.detail_badges || v2.detailBadges || [], hint.badge || []);
    const text = [hint.headline || ""].concat(badges.map((b) => (b && (b.description || b.title)) || "")).join("\n");
    return CONSULT_RE.test(text);
  }

  // What the light check decides once the 20 answers are in: { probe, n, suspicious, few }.
  // probe = the payload if nothing more is read; suspicious → read the profile; few (< 5 answers) → read the articles.
  function lightPlan({ token, hint, history, current }) {
    const n = history && history.paging && history.paging.totals != null ? history.paging.totals : ((history && history.data) || []).length;
    const probe = buildPayload({ token, profile: hint, history, articles: null, current: null });
    const st = probe.history_stats;
    const suspicious = !!(hint.is_org || hint.is_advertiser || hasSignals(current) ||
      st.with_product_cards || st.with_contacts || st.with_external_links || st.repeated_names.length ||
      probe.author.contacts_in_profile.length || mayConsult(hint));
    return { probe, n, suspicious, few: n < 5 };
  }

  // The profile the light payload is built from: the one read (badge kept from the hint), or the hint itself
  // when it was not read or the read failed
  function lightProfile(fetched, hint, n) {
    return fetched ? keepHintBadge(fetched, hint) : { ...hint, answer_count: n };
  }

  return {
    htmlToText, short, findContacts, findProfileContacts, scanHtml, extractNames, titleTerms, summarizeHistory,
    domainOf, isExternalDomain, decodeTarget, PROFILE_INCLUDE, profileUrl, historyUrl, articlesUrl,
    normalizeProfile, buildPayload, cleanHint, hasSignals, keepHintBadge, mayConsult, lightPlan, lightProfile,
    zhidaAnswerMessages, zhidaCitations, zhidaFacts, zhidaAlign
  };
})();

if (typeof module !== "undefined") module.exports = KTA;
