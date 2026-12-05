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
function createKtaCore(fetchRaw, { lang: initialLang = "zh", gapMs, slowGapMs, burst, remote = false, analyzeRaw, summarizeRaw, preflight, aiConcurrency = 6, zhihuParallel = 2 } = {}) {
  let lang = initialLang;
  const EN = {
    "读取作者资料…": "Reading the author's profile…",
    "读取最近回答…": "Reading recent answers…",
    "读取最近文章…": "Reading recent articles…",
    "AI 分析中…": "AI is analysing…",
    "普通用户": "Ordinary user", "专业人士": "Professional", "商家或品牌": "Seller or brand",
    "疑似机构": "Likely an agency", "无法判断": "Can't tell",
    "依据": "Evidence", "较少": "thin", "一般": "some", "充分": "strong",
    "最近的回答中未发现卖货或导流": "No selling or funnelling found in recent answers",
    "专业视角，有相关职业背景": "Expert view, relevant professional background",
    "有商业利益，推荐可能有偏向": "Has a commercial stake; recommendations may be biased",
    "机构视角，可能在为某家机构引流": "Agency view, may steer readers to one organisation",
    "缓存": "cached", "作者主页 ›": "Author profile ›", "认证与问题": "Credential vs question",
    "对口": "matches", "跨领域": "different field",
    "AI 判断": "AI verdict", "DeepSeek 根据下方事实给出的判断": "Verdict by DeepSeek from the facts below",
    "未翻译": "AI explanation in Chinese only (recorded before English output)"
  };
  const L = (zh) => (lang === "en" && EN[zh]) || zh;

  const ZHIHU = "https://www.zhihu.com";
  // The demo site replays recorded data and uses a shorter gap. setZhihuGap: live speed test only
  // (validation 06: the gap is ~3 s of the ~4.6 s per author; a smaller one is unverified and risks a 403).
  let ZHIHU_GAP_MS = gapMs ?? 1500;
  // Burst, then slow (live 04.12: 全部分析 on a 157-answer question was blocked after ~100 authors, ~130
  // requests at a steady 1 / 1.5 s; Ilya saw a block at ~70 fast requests in a row). Credits: up to BURST
  // requests go at the normal gap; each request spends one, one comes back every SLOW_GAP_MS. With none
  // left, requests wait for the next one: 1 / 3 s until the user pauses. One 全部分析 click (50 authors,
  // ~70 requests) = 40 at 1.5 s + ~30 at 3 s ≈ 2.5 min.
  let SLOW_GAP_MS = slowGapMs ?? 3000;
  let BURST = burst ?? 40;
  let credits = BURST;
  let creditsAt = Date.now();
  function refill() {
    const now = Date.now();
    credits = Math.min(BURST, credits + (now - creditsAt) / SLOW_GAP_MS);
    creditsAt = now;
  }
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
    dstimeout: "DeepSeek 超时，请重试",
    login: "请先登录知乎，登录后再点一次",
    quota: "今天的 AI 分析额度已用完：可在设置里填自己的 DeepSeek Key"
  };

  class KtaError extends Error {
    constructor(code, detail) { super(code); this.code = code; this.detail = detail; }
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------- Zhihu request queue: 1 request / 1.5 s (1 / 3 s after a burst of 40), at most 2 in flight,
  // stop 15 min after 403 ----------
  // Starts stay 1.5 s apart (the rate Zhihu sees does not change; a block came at ~70 fast requests in a
  // row), but the next request no longer waits for a slow answer (~1.7 s) of the previous one.
  // A priority queue, so an author the user clicked goes ahead of a batch ("全部分析") or a prefetch.
  // The gap is waited first and the job picked after it, so a click that arrives during the gap wins.
  // After a 403 every queued request fails at once instead of each waiting its turn.
  // list: pages of a question's answer list, ahead of the authors they bring (instant layer first)
  // batchFirst: 全部分析 answers on screen or with signs in the list, ahead of the clean ones
  const PRIORITY = { prefetch: -1, batch: 0, batchFirst: 0.25, list: 0.5, click: 1 };
  // skip(): checked when the job's turn comes; a value instead of undefined answers the job without a request
  // and without using the gap (the next request goes at once).
  const queue = []; // { prio, seq, token, run, skip, resolve, reject }
  let queueSeq = 0;
  let pumping = false;
  let lastAt = 0;
  let inflight = 0;
  let slotFree = null; // wakes the pump when a request in flight ends

  async function blockedNow() {
    const { ktaBlockUntil = 0 } = await chrome.storage.local.get("ktaBlockUntil");
    return Date.now() < ktaBlockUntil;
  }

  async function pump() {
    if (pumping) return;
    pumping = true;
    try {
      while (queue.length) {
        if (inflight >= zhihuParallel) {
          await new Promise((r) => { slotFree = r; });
          continue;
        }
        const wait = lastAt + ZHIHU_GAP_MS - Date.now();
        if (wait > 0) await sleep(wait);
        refill();
        if (credits < 1) {
          await sleep((1 - credits) * SLOW_GAP_MS);
          continue; // a click may have arrived meanwhile: pick again
        }
        // Checked right before each start: a 403 on the request still in flight may have come in meanwhile
        if (await blockedNow()) {
          for (const job of queue.splice(0)) job.reject(new KtaError("blocked"));
          break;
        }
        if (!queue.length) break;
        let best = 0;
        for (let i = 1; i < queue.length; i++) {
          const a = queue[i], b = queue[best];
          if (a.prio > b.prio || (a.prio === b.prio && a.seq < b.seq)) best = i;
        }
        const job = queue.splice(best, 1)[0];
        const skipped = job.skip ? job.skip() : undefined;
        if (skipped !== undefined) { job.resolve(skipped); continue; }
        lastAt = Date.now();
        refill();
        credits -= 1;
        inflight++;
        job.run().then(job.resolve, job.reject).finally(() => {
          inflight--;
          const wake = slotFree;
          slotFree = null;
          if (wake) wake();
        });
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
  // seq: an author's follow-up requests reuse the seq of its first one, so they go before authors queued later
  function zhihuFetchJson(path, { optional = false, token = null, prio = PRIORITY.click, skip = null, seq = null } = {}) {
    const run = async () => {
      const res = await fetchRaw(ZHIHU + path);
      if (res.status === 403) {
        // 10003 "请升级客户端" = a signed endpoint (e.g. /api/v4/articles/{id}), not a rate limit:
        // do not stop all requests for 15 minutes.
        if (optional || /"code"\s*:\s*10003/.test(String(res.body || ""))) throw new KtaError("unsupported", path);
        // Logged out (checked 2026-12-05: 403 {"error":{"need_login":true,"code":40353}}): ask to log in,
        // no 15-minute block — reading a question works without login, so a judge may click before logging in (#56).
        // Requests already queued (全部分析) fail at once too; new clicks after logging in go through.
        if (/"need_login"\s*:\s*true/.test(String(res.body || ""))) {
          for (const job of queue.splice(0)) job.reject(new KtaError("login"));
          throw new KtaError("login", path);
        }
        await chrome.storage.local.set({ ktaBlockUntil: Date.now() + BLOCK_MS });
        throw new KtaError("blocked");
      }
      if (!(res.status >= 200 && res.status < 300)) throw new KtaError("zhihu", res.status);
      return (res.contentType || "").includes("json") ? JSON.parse(res.body) : res.body;
    };
    return new Promise((resolve, reject) => {
      queue.push({ prio, seq: seq ?? queueSeq++, token, run, skip, resolve, reject });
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
      if (e.code === "blocked" || e.code === "login") throw e;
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
      if (e.code === "blocked" || e.code === "login" || e.code === "unsupported") throw e;
    }
    throw new KtaError("history");
  }

  // Articles are optional: any failure gives { articles: null, failed: true }, never the 15-minute block
  // (unless an earlier request already set it).
  async function fetchArticles(token, q) {
    try {
      return { articles: await zhihuFetchJson(KTA.articlesUrl(token, 10), { ...q, optional: true }), failed: false };
    } catch (e) {
      if (e.code === "blocked" || e.code === "login") throw e;
      return { articles: null, failed: true };
    }
  }

  // ---------- Analysis for one author ----------
  // Nothing about authors is written to chrome.storage (team decision 04.12): neither the author data
  // (profile + answers + articles) nor the AI verdicts. Both stay in the service worker's memory for
  // 10 minutes and are gone when it stops:
  //   recentData      token -> author data: a second answer by the same author or a DeepSeek retry
  //                   does not load Zhihu again; 重试 (force) loads it fresh
  //   recentVerdicts  "{token}:{context}" -> verdict for one answer / article ("profile" without page
  //                   context), and "{token}:last" -> the latest one (Zhida panel shows a known author at once)
  // A verdict made without page context is reused only when the current answer has no seller signals.
  const DATA_TTL = 10 * 60 * 1000;
  const recentData = new Map();     // token -> { ts, base }
  const recentVerdicts = new Map(); // key -> entry (entry.ts = when it was made)
  const inFlight = new Map();    // verdict key -> promise: re-renders and double clicks share one request

  // "无法判断" = the model's reply was broken (normalize), not a verdict: never shown or reused
  const FAILED_TYPE = "无法判断";

  function getStored(key) {
    const v = recentVerdicts.get(key);
    if (v && Date.now() - v.ts >= DATA_TTL) recentVerdicts.delete(key);
    return v && Date.now() - v.ts < DATA_TTL && !(v.result && v.result.type === FAILED_TYPE) ? v : null;
  }

  function keepVerdict(key, token, entry) {
    for (const [k, v] of recentVerdicts) if (Date.now() - v.ts >= DATA_TTL) recentVerdicts.delete(k);
    recentVerdicts.set(key, entry);
    recentVerdicts.set(`${token}:last`, entry);
  }

  const getCached = async (token) => getStored(`${token}:last`);

  function hasSignals(c) {
    return !!c && ((c.card_count || 0) > 0 || (c.product_cards || []).length > 0 ||
      (c.external_links || []).length > 0 || ((c.contacts && c.contacts.keywords) || []).length > 0 ||
      (c.contacts_in_signature || []).length > 0);
  }

  // One Zhihu load per author at a time: two answers by the same author in one batch (verdicts are
  // per answer) share it. A second caller gets no step messages for the Zhihu part.
  const dataInFlight = new Map(); // token -> promise of base
  function authorData(token, onStep, force, prio, hint, current) {
    const running = dataInFlight.get(token);
    if (running) {
      bump(token, prio);
      return running;
    }
    const p = loadAuthorData(token, onStep, force, prio, hint, current);
    const done = () => { if (dataInFlight.get(token) === p) dataInFlight.delete(token); };
    p.then(done, done);
    dataInFlight.set(token, p);
    return p;
  }

  async function loadAuthorData(token, onStep, force, prio, hint, current) {
    const recent = recentData.get(token);
    if (recent && !force && Date.now() - recent.ts < DATA_TTL) return recent.base;
    if (hint) {
      const { base, failed } = await loadLight(token, onStep, prio, hint, current);
      return keepData(token, base);
    }
    // All three requests join the queue at once; the queue spaces them out. Errors are read in order.
    // The profile comes first and carries answer_count / articles_count: when it says 0, that request is
    // answered empty when its turn comes, with no Zhihu call and no gap. Most authors write no articles,
    // so a typical author costs 2 requests (~3 s of gaps) instead of 3 (~4.5 s).
    const q = { token, prio };
    let profileSeen; // raw profile once it has arrived (undefined until then: fetch as usual)
    const none = (...keys) => () => {
      if (!profileSeen) return undefined;
      const n = keys.map((k) => profileSeen[k]).find((v) => v != null);
      return n === 0 ? { data: [], paging: { totals: 0, is_end: true } } : undefined;
    };
    onStep && onStep(L("读取作者资料…"));
    const pProfile = fetchProfile(token, q).then((p) => { profileSeen = p || null; return p; });
    const pHistory = fetchHistory(token, { ...q, skip: none("answer_count", "answerCount") });
    const pArticles = fetchArticles(token, { ...q, skip: none("articles_count", "articlesCount") });
    pHistory.catch(() => {});
    pArticles.catch(() => {});
    const profile = await pProfile;
    onStep && onStep(L("读取最近回答…"));
    const history = await pHistory;
    onStep && onStep(L("读取最近文章…"));
    const { articles, failed } = await pArticles;
    return keepData(token, KTA.buildPayload({ token, profile, history, articles, current: null }));
  }

  function keepData(token, base) {
    const now = Date.now();
    for (const [t, v] of recentData) if (now - v.ts >= DATA_TTL) recentData.delete(t);
    recentData.set(token, { ts: now, base });
    return base;
  }


  // Light check, for authors met in a question's answer list (hint = the author object from that list:
  // name, headline, badge_v2, is_org, is_advertiser). One request, the latest 20 answers; the profile only
  // when something looks commercial or the author may offer paid consultations (it adds description,
  // mcn_company, business, employments, widgets); articles
  // only when the author has fewer than 5 answers (agency writers post articles). A clean author with
  // answers costs 1 request (~1.5 s) instead of 3. Follow-ups reuse the author's seq: they go next.
  const HINT_KEYS = ["name", "headline", "is_org", "is_advertiser", "badge", "badge_v2", "org_verify_status"];
  function cleanHint(h) {
    if (!h || typeof h !== "object") return null;
    const out = {};
    for (const k of HINT_KEYS) if (h[k] != null) out[k] = h[k];
    return out;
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

  async function loadLight(token, onStep, prio, hint, current) {
    const q = { token, prio, seq: queueSeq++ };
    onStep && onStep(L("读取最近回答…"));
    const history = await fetchHistory(token, q);
    const n = history.paging && history.paging.totals != null ? history.paging.totals : history.data.length;
    const probe = KTA.buildPayload({ token, profile: hint, history, articles: null, current: null });
    const st = probe.history_stats;
    const suspicious = !!(hint.is_org || hint.is_advertiser || hasSignals(current) ||
      st.with_product_cards || st.with_contacts || st.with_external_links || st.repeated_names.length ||
      probe.author.contacts_in_profile.length || mayConsult(hint));
    const few = n < 5;
    if (!suspicious && !few) return { base: probe, failed: false };
    const pProfile = suspicious ? fetchProfile(token, q).catch((e) => { if (e.code === "blocked" || e.code === "login") throw e; return null; }) : null;
    const pArticles = few ? fetchArticles(token, q) : Promise.resolve({ articles: null, failed: false });
    pArticles.catch(() => {});
    if (pProfile) onStep && onStep(L("读取作者资料…"));
    const fetched = pProfile && (await pProfile);
    const profile = fetched ? keepHintBadge(fetched, hint) : { ...hint, answer_count: n };
    if (few) onStep && onStep(L("读取最近文章…"));
    const { articles, failed } = await pArticles;
    return { base: KTA.buildPayload({ token, profile, history, articles, current: null }), failed };
  }

  // Short stable id for page context without an answer / article id (e.g. some Zhida citations)
  function contextId(c) {
    const s = `${c.question || ""}\n${c.text || ""}`;
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
    return `h${(h >>> 0).toString(36)}`;
  }

  // priority: "click" (default), "batch" or "prefetch"
  // hint: the author as a question's answer list or the page shows it (light check, see loadLight);
  // force (重试) ignores it and does the full check
  async function analyzeAuthor(token, current, { onStep, force, priority = "click", hint = null } = {}) {
    const prio = PRIORITY[priority] ?? PRIORITY.click;
    hint = force ? null : cleanHint(hint);
    const key = `${token}:${current ? (current.answer_id || contextId(current)) : "profile"}`;
    if (!force) {
      const hit = getStored(key) || (!hasSignals(current) && getStored(`${token}:profile`));
      if (hit) return { ...hit, cached: true };
      if (inFlight.has(key)) {
        bump(token, prio);
        return inFlight.get(key);
      }
    }
    const p = (async () => {
      if (preflight) await preflight();
      const t0 = Date.now();
      const base = await authorData(token, onStep, force, prio, hint, current);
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
      keepVerdict(key, token, entry);
      return entry;
    })();
    inFlight.set(key, p);
    try { return await p; } finally { if (inFlight.get(key) === p) inFlight.delete(key); }
  }

  // ---------- Answers of a question beyond the few Zhihu has put on the page ----------
  // A question page shows ~5 answers and loads more on scroll; 全部分析 reads the question's answer list
  // itself so it sees the top answers, not only what the user has scrolled past.
  // One request per page of answers. Optional: a 403 (Zhihu's anti-crawl 40362 or a signed endpoint) means
  // "not available" and never sets the 15-minute block; the page then falls back to its loaded answers.
  const ANSWER_INCLUDE = "data[*].content,excerpt,voteup_count,created_time,question;data[*].author.badge[*].topics,badge_v2,is_advertiser,is_org";
  function questionPaths(qid, limit) {
    const inc = encodeURIComponent(ANSWER_INCLUDE);
    return [
      // What zhihu.com itself uses now; the older /answers list is tried if this one is gone (404 etc.)
      `/api/v4/questions/${qid}/feeds?include=${inc}&limit=${limit}&offset=0&order=default&platform=desktop`,
      `/api/v4/questions/${qid}/answers?include=${inc}&limit=${limit}&offset=0&sort_by=default&platform=desktop`
    ];
  }

  // One answer from the API -> the same facts content.js reads from the page (collectFacts), so a verdict
  // made here is the one the answer's own button finds later (same cache key: token + answer id).
  function answerFacts(a, title) {
    const u = a.author || {};
    const token = u.url_token && String(u.id) !== "0" ? u.url_token : null; // anonymous: no token
    const html = a.content || a.excerpt || "";
    const text = KTA.htmlToText(html);
    const scan = KTA.scanHtml(html);
    const contacts = KTA.findContacts(text);
    const sign = KTA.findProfileContacts(u.headline || "");
    const v2 = u.badge_v2 || {};
    const badges = [].concat(v2.detail_badges || [], u.badge || []).map((b) => b.description || b.title).filter(Boolean);
    return {
      kind: "回答",
      answer_id: String(a.id),
      question: KTA.short((a.question && a.question.title) || title || "", 100),
      text: KTA.short(text, 1500),
      author: {
        url_token: token,
        name: u.name || "",
        headline: KTA.short(u.headline || "", 100),
        verification: KTA.short([...new Set(badges)].join("，"), 100)
      },
      product_cards: scan.cards ? [`${scan.cards} 张`] : [],
      external_links: scan.domains.slice(0, 5),
      contacts: { keywords: contacts.keywords, phones: contacts.phones, emails: contacts.emails, snippets: contacts.snippets },
      contacts_in_signature: sign.found ? sign.snippets : [],
      card_count: scan.cards
    };
  }

  // next: paging.next of the previous call (a path under this question), or null for the first page.
  // -> { answers: [facts], authors: { token: hint }, total, next, end }
  async function questionAnswers(qid, { next = null, limit = 20, title = "", priority = "batch" } = {}) {
    qid = String(qid || "");
    if (!/^\d+$/.test(qid)) throw new KtaError("zhihu", "bad question id");
    if (preflight) await preflight();
    const q = { optional: true, prio: PRIORITY[priority] ?? PRIORITY.batch };
    const nextPath = next && String(next).replace(/^https?:\/\/(www\.)?zhihu\.com/, "");
    const paths = nextPath && nextPath.startsWith(`/api/v4/questions/${qid}/`) ? [nextPath] : questionPaths(qid, limit);
    let res = null;
    for (const path of paths) {
      try {
        res = await zhihuFetchJson(path, q);
        if (res && Array.isArray(res.data)) break;
        res = null;
      } catch (e) {
        // blocked (set earlier) and unsupported (403) stop here; another error tries the older list
        if (e.code === "blocked" || e.code === "unsupported") throw e;
      }
    }
    if (!res) throw new KtaError("unsupported", "question answers");
    const raw = res.data
      .filter((d) => !d.target_type || d.target_type === "answer")
      .map((d) => d.target || d)
      .filter((a) => a && a.id != null && (!a.type || a.type === "answer"));
    const answers = raw.map((a) => answerFacts(a, title));
    const authors = {};
    raw.forEach((a, i) => { const t = answers[i].author.url_token; if (t) authors[t] = cleanHint(a.author); });
    const p = res.paging || {};
    return { answers, authors, total: p.totals ?? null, next: p.is_end ? null : (p.next || null), end: !!p.is_end || !p.next };
  }

  // ---------- Remote mode: the research runs in the service worker ----------
  // One port per request: {step} messages while it runs, then {ok, entry} or {ok: false, code, detail}.
  // If the page goes away the service worker still finishes and caches the result.
  function remoteAnalyze(token, current, { onStep, force, priority = "click", hint = null } = {}) {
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
      port.postMessage({ token, current: current || null, force: !!force, priority, hint });
    });
  }

  // The service worker's memory, for the Zhida panel: an author checked in the last 10 minutes shows at once
  function remoteCached(token) {
    return new Promise((resolve) => {
      let settled = false;
      const port = chrome.runtime.connect({ name: "kta:research" });
      port.onMessage.addListener((m) => { settled = true; resolve((m && m.ok && m.entry) || null); });
      port.onDisconnect.addListener(() => { if (!settled) resolve(null); });
      port.postMessage({ op: "cached", token });
    });
  }

  // One-shot port op ({op, ...}) -> {ok, data} or {ok: false, code, detail}
  function remoteOp(msg) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const port = chrome.runtime.connect({ name: "kta:research" });
      port.onMessage.addListener((m) => {
        if (m && m.step != null) return;
        settled = true;
        if (m && m.ok) resolve(m.data);
        else reject(new KtaError((m && m.code) || "zhihu", m && m.detail));
      });
      port.onDisconnect.addListener(() => {
        if (!settled) reject(new KtaError("zhihu", "service worker disconnected"));
      });
      port.postMessage(msg);
    });
  }

  function remoteQuestion(qid, opts = {}) {
    return remoteOp({ op: "question", qid, next: opts.next || null, limit: opts.limit, title: opts.title || "", priority: opts.priority });
  }

  // Question bar summary: items [{id, type, text}] -> KTA_DS.summarize's result
  // ({independent: [{text, en, src}], professional, interested, counts, note: {text, en} | null}).
  // Local mode (demo, tests): opts.summarizeRaw(question, items) -> {ok, result} | {ok: false, error}.
  function remoteSummarize(question, items) {
    return remoteOp({ op: "summarize", question, items });
  }
  async function localSummarize(question, items) {
    if (!summarizeRaw) throw new KtaError("nokey", "no summarizeRaw");
    const r = await summarizeRaw(question, items);
    if (!r || !r.ok) throw new KtaError((r && r.error) || "deepseek", r && r.detail);
    return r.result;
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
    "普通用户": "最近的回答中未发现卖货或导流",
    "专业人士": "专业视角，有相关职业背景",
    "商家或品牌": "有商业利益，推荐可能有偏向",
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
      const meta = [s.articles_in_sample ? `last ${s.total - s.articles_in_sample} answers + ${s.articles_in_sample} articles` : `last ${s.total} answers`];
      if (s.with_product_cards) meta.push(`${s.with_product_cards} with product cards`);
      if (s.with_contacts) meta.push(`${s.with_contacts} with contacts`);
      if (s.with_external_links) meta.push(`${s.with_external_links} with outside links`);
      if (top) meta.push(`"${top.name}" in ${top.count}`);
      return meta.join(" · ");
    }
    const meta = [s.articles_in_sample ? `最近 ${s.total - s.articles_in_sample} 条回答 + ${s.articles_in_sample} 篇文章` : `最近 ${s.total} 条回答`];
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
          // AI labelling (标识办法, #78): the verdict is model output about a named person, say so on the card
          h("span", { class: "kta-ai", title: L("DeepSeek 根据下方事实给出的判断") }, L("AI 判断")),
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
    if (code === "nokey" || code === "quota") {
      actions.push(h("button", { class: "kta-link", type: "button", onclick: () => chrome.runtime.sendMessage({ type: "kta:openOptions" }) }, "去设置"));
    } else if (code === "login") {
      actions.push(h("a", { class: "kta-link", href: "https://www.zhihu.com/signin", target: "_blank", rel: "noopener" }, "去登录"));
      if (retry) actions.push(h("button", { class: "kta-link", type: "button", onclick: retry }, "重试"));
    } else if (code !== "blocked" && code !== "anon" && retry) {
      actions.push(h("button", { class: "kta-link", type: "button", onclick: retry }, "重试"));
    }
    box.replaceChildren(h("div", { class: "kta-card kta-error" }, msg, ...actions));
  }

  return {
    setLang: (l) => { lang = l === "en" ? "en" : "zh"; },
    setZhihuGap: (ms) => { ZHIHU_GAP_MS = Math.min(5000, Math.max(300, Number(ms) || 1500)); },
    // config.local.json zhihuBurst (5–200) / zhihuSlowGapMs (1000–20000): to tune against the live limit
    setZhihuPace: ({ burst: b, slowGapMs: g } = {}) => {
      if (b) { BURST = Math.min(200, Math.max(5, Number(b) || 40)); credits = Math.min(credits, BURST); }
      if (g) SLOW_GAP_MS = Math.min(20000, Math.max(1000, Number(g) || 3000));
    },
    MSG, KtaError, TYPE_CLASS, h, statsLine,
    getCached: remote ? remoteCached : getCached,
    analyzeAuthor: remote ? remoteAnalyze : analyzeAuthor,
    questionAnswers: remote ? remoteQuestion : questionAnswers,
    summarize: remote ? remoteSummarize : localSummarize,
    renderLoading, renderResult, renderError
  };
}
