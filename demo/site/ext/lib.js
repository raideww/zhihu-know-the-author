// Pure helpers: text extraction and model-free counting (step 3 of the spec).
// Loaded before content.js; also runs in Node for tests (test/lib.test.js).

const KTA = (() => {
  const CONTACT_RE = /(微信|威信|薇信|V信|v信|VX|vx|Vx|QQ|qq|扣扣|加我|私信我|公众号)/g;
  const PHONE_RE = /(?<!\d)1[3-9]\d{9}(?!\d)/g;
  const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

  // Brand/organisation candidates
  const LATIN_RE = /\b[A-Za-z][A-Za-z0-9&]{2,}\b/g;
  const LATIN_STOP = new Set([
    "the", "and", "for", "you", "app", "pdf", "http", "https", "www", "com", "cn", "html",
    "not", "are", "with", "this", "that", "from", "have", "was", "but", "can", "all", "ok",
    "zhihu", "gpa", "ielts", "toefl", "gre", "gmat", "sat", "act", "phd", "msc", "mba", "ai", "iphone"
  ]);
  const ORG_RE = /[一-龥A-Za-z0-9]{2,4}(?:留学|教育|机构|公司|集团|品牌|旗舰店|工作室|中介|学院|咨询|科技|医院|诊所)/g;

  // Frequent function words in question titles, excluded from topic terms
  const TITLE_STOP = new Set([
    "什么", "如何", "怎么", "怎样", "为什么", "是否", "哪些", "哪个", "有没", "没有", "可以", "应该",
    "现在", "一个", "自己", "大家", "知道", "觉得", "看待", "评价", "这个", "那个", "还是", "需要",
    "么样", "样的", "有什", "有哪", "是什", "吗？", "的人", "怎么样"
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

  function findContacts(text) {
    text = String(text || "");
    const keywords = new Set();
    const snippets = [];
    for (const m of text.matchAll(CONTACT_RE)) {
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
      if (w.length < 3 || LATIN_STOP.has(w.toLowerCase())) continue;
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
    "mcn_company", "business", "employments", "answer_count", "follower_count", "voteup_count"
  ].join(",");

  function historyUrl(token, limit = 20) {
    const include = "data[*].content,question.title,question.id,created_time";
    return `/api/v4/members/${encodeURIComponent(token)}/answers?include=${encodeURIComponent(include)}` +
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
    const badges = [].concat(u.badge || [], v2.detailBadges || v2.detail_badges || []);
    const employments = (u.employments || []).map((e) =>
      [e.company && e.company.name, e.job && e.job.name].filter(Boolean).join(" ")).filter(Boolean);
    return {
      url_token: token,
      name: u.name || "",
      headline: short(u.headline, 120),
      description: short(htmlToText(u.description), 300),
      verification: [...new Set(badges.map((b) => b.description || b.title).filter(Boolean))].slice(0, 3),
      is_org: !!pick(u, "is_org", "isOrg"),
      org_verify_status: pick(u, "org_verify_status", "orgVerifyStatus"),
      is_advertiser: !!pick(u, "is_advertiser", "isAdvertiser"),
      mcn_company: pick(u, "mcn_company", "mcnCompany") || null,
      business: (u.business && u.business.name) || null,
      employments: employments.slice(0, 3),
      answer_count: pick(u, "answer_count", "answerCount"),
      follower_count: pick(u, "follower_count", "followerCount")
    };
  }

  /** profile: raw member object; history: raw /answers response; current: page facts or null */
  function buildPayload({ token, profile, history, current }) {
    const author = normalizeProfile(profile, token);
    // The API sometimes returns more than `limit` items (seen: 37–39 for limit=20)
    const items = ((history && history.data) || []).slice(0, 20).map((a) => ({
      questionId: a.question && a.question.id,
      title: (a.question && a.question.title) || "",
      html: a.content || a.excerpt || ""
    }));
    const { stats, answers } = summarizeHistory(items);
    const pc = findContacts(`${author.headline || ""}\n${author.description || ""}`);
    return {
      author: { ...author, contacts_in_profile: pc.found ? pc.snippets : [] },
      current_answer: current || null,
      history_stats: { ...stats, answers_total_on_profile: (history && history.paging && history.paging.totals) ?? null },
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
      const badges = (u && u.badge_info && u.badge_info.detail_badges) || [];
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
          verification: [...new Set(badges.map((b) => b.description || b.title).filter(Boolean))].slice(0, 3),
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
    const contacts = findContacts(text + "\n" + ((cit.author && cit.author.headline) || ""));
    const m = String(src.url).match(/\/answer\/(\d+)/);
    return {
      answer_id: m ? m[1] : null,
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
      cited_by_zhida: true
    };
  }

  return {
    htmlToText, short, findContacts, scanHtml, extractNames, titleTerms, summarizeHistory,
    domainOf, isExternalDomain, decodeTarget, PROFILE_INCLUDE, historyUrl, normalizeProfile, buildPayload,
    zhidaAnswerMessages, zhidaCitations, zhidaFacts
  };
})();

if (typeof module !== "undefined") module.exports = KTA;
