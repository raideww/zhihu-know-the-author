// Run: node test/core.test.js
// The research engine in core.js on a simulated Zhihu (latency, rate gap) and DeepSeek (slow):
// pipelining, priority, 403 stop, DeepSeek pool limit, shared in-flight work, remote (port) mode.
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const GAP = 40;        // Zhihu gap between requests (1500 ms in the extension)
const ZHIHU_MS = 10;   // one Zhihu response
const AI_MS = 300;     // one DeepSeek call (5–15 s in reality: the slow step)

function makeChrome() {
  const store = {};
  return {
    store,
    storage: { local: {
      get: async (k) => (k == null ? { ...store } : typeof k === "string" ? { [k]: store[k] } :
        Object.fromEntries(k.map((x) => [x, store[x]]))),
      set: async (o) => { Object.assign(store, o); },
      remove: async (ks) => { for (const k of [].concat(ks)) delete store[k]; }
    } }
  };
}

function load(chrome) {
  const ctx = { chrome, console, setTimeout, clearTimeout, Promise, Date, JSON, Math, Map, Set };
  vm.createContext(ctx);
  for (const f of ["lib.js", "core.js"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
  }
  vm.runInContext("this.KTA = KTA; this.createKtaCore = createKtaCore;", ctx);
  return ctx;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Fake Zhihu: records request order; 403 for tokens in `forbid`; `profile` adds fields to every profile;
// `question(url)` answers /questions/ requests
function fakeZhihu({ forbid = new Set(), profile = {}, question = null, latency = ZHIHU_MS, history = null, body403 = "{}" } = {}) {
  const log = [];
  let active = 0;
  log.maxActive = 0;
  async function fetchRaw(url) {
    if (url.includes("/questions/")) {
      log.push({ kind: "question", url, at: Date.now() });
      await sleep(ZHIHU_MS);
      return question(url);
    }
    const m = url.match(/\/members\/([^/?]+)(?:\/(answers|articles))?/);
    const token = decodeURIComponent(m[1]);
    log.push({ token, kind: m[2] || "profile", at: Date.now() });
    active++;
    log.maxActive = Math.max(log.maxActive, active);
    await sleep(latency);
    active--;
    if (forbid.has(token)) return { status: 403, contentType: "application/json", body: body403 };
    const body = m[2] === "answers" && history ? history(token)
      : m[2] ? { data: [], paging: { totals: 0 } } : { name: token, url_token: token, ...profile };
    return { status: 200, contentType: "application/json", body: JSON.stringify(body) };
  }
  return { fetchRaw, log };
}

function fakeDeepSeek() {
  const stats = { active: 0, max: 0, calls: 0 };
  async function analyzeRaw() {
    stats.calls++;
    stats.active++;
    stats.max = Math.max(stats.max, stats.active);
    await sleep(AI_MS);
    stats.active--;
    return { ok: true, result: { type: "普通用户", confidence: "medium", why: "x", signals: [] } };
  }
  return { analyzeRaw, stats };
}

const tokens = (n, p = "a") => Array.from({ length: n }, (_, i) => `${p}${i}`);

async function main() {
  // 1. Batch of 8 authors: DeepSeek overlaps with Zhihu loading
  {
    const chrome = makeChrome();
    const ctx = load(chrome);
    const z = fakeZhihu(), ds = fakeDeepSeek();
    const core = ctx.createKtaCore(z.fetchRaw, { gapMs: GAP, analyzeRaw: ds.analyzeRaw });
    const t0 = Date.now();
    const res = await Promise.all(tokens(8).map((t) => core.analyzeAuthor(t, null, { priority: "batch" })));
    const ms = Date.now() - t0;
    const serial = 8 * (3 * (GAP + ZHIHU_MS) + AI_MS);
    console.log(`batch of 8: ${ms} ms (one-by-one would be about ${serial} ms), DeepSeek at once: ${ds.stats.max}`);
    assert.strictEqual(res.length, 8);
    assert.ok(res.every((r) => r.result.type === "普通用户"));
    assert.strictEqual(z.log.length, 24, "3 Zhihu requests per author");
    assert.ok(ms < serial * 0.6, `pipelined batch should be well under one-by-one (${ms} vs ${serial})`);
    assert.ok(ds.stats.max > 1, "DeepSeek calls overlap");
    // Zhihu gap is still respected
    for (let i = 1; i < z.log.length; i++) {
      assert.ok(z.log[i].at - z.log[i - 1].at >= GAP - 2, `gap kept between requests ${i - 1} and ${i}`);
    }
  }

  // 2. DeepSeek pool never exceeds its limit
  {
    const ctx = load(makeChrome());
    const z = fakeZhihu(), ds = fakeDeepSeek();
    const core = ctx.createKtaCore(z.fetchRaw, { gapMs: 1, analyzeRaw: ds.analyzeRaw, aiConcurrency: 2 });
    await Promise.all(tokens(6).map((t) => core.analyzeAuthor(t, null, { priority: "batch" })));
    assert.strictEqual(ds.stats.max, 2);
    assert.strictEqual(ds.stats.calls, 6);
  }

  // 3. A click jumps ahead of a queued batch; a click on a queued batch author moves it up
  {
    const ctx = load(makeChrome());
    const z = fakeZhihu(), ds = fakeDeepSeek();
    const core = ctx.createKtaCore(z.fetchRaw, { gapMs: GAP, analyzeRaw: ds.analyzeRaw });
    const batch = tokens(6, "b").map((t) => core.analyzeAuthor(t, null, { priority: "batch" }));
    await sleep(5);
    const click = core.analyzeAuthor("clicked", null);
    const bumped = core.analyzeAuthor("b5", null); // same author, already queued at batch priority
    await Promise.all([...batch, click, bumped]);
    const order = [...new Set(z.log.map((x) => x.token))];
    console.log("Zhihu author order:", order.join(" "));
    // b0 was already being served; both clicks (b5 queued earlier, so first) go before b1..b4
    assert.deepStrictEqual(order.slice(0, 3), ["b0", "b5", "clicked"]);
  }

  // 4. Same author from two places: one Zhihu load, one DeepSeek call
  {
    const ctx = load(makeChrome());
    const z = fakeZhihu(), ds = fakeDeepSeek();
    const core = ctx.createKtaCore(z.fetchRaw, { gapMs: 1, analyzeRaw: ds.analyzeRaw });
    const [a, b] = await Promise.all([core.analyzeAuthor("same", null), core.analyzeAuthor("same", null)]);
    assert.strictEqual(a, b);
    assert.strictEqual(z.log.length, 3);
    assert.strictEqual(ds.stats.calls, 1);
    const again = await core.analyzeAuthor("same", null);
    assert.strictEqual(again.cached, true);
  }

  // 4b. Two answers by the same author (two verdicts) share one Zhihu load
  {
    const ctx = load(makeChrome());
    const z = fakeZhihu(), ds = fakeDeepSeek();
    const core = ctx.createKtaCore(z.fetchRaw, { gapMs: 1, analyzeRaw: ds.analyzeRaw });
    const ans = (id) => ({ answer_id: id, card_count: 0, product_cards: [], external_links: [], contacts: { keywords: [] }, contacts_in_signature: [] });
    await Promise.all([
      core.analyzeAuthor("two", ans("1"), { priority: "batch" }),
      core.analyzeAuthor("two", ans("2"), { priority: "batch" })
    ]);
    assert.strictEqual(z.log.length, 3, "one Zhihu load for both answers");
    assert.strictEqual(ds.stats.calls, 2, "one verdict per answer");
  }

  // 5. A 403 blocks: every queued request fails at once, no more Zhihu requests
  {
    const chrome = makeChrome();
    const ctx = load(chrome);
    const z = fakeZhihu({ forbid: new Set(["c0"]) }), ds = fakeDeepSeek();
    const core = ctx.createKtaCore(z.fetchRaw, { gapMs: 200, analyzeRaw: ds.analyzeRaw });
    const t0 = Date.now();
    const out = await Promise.allSettled(tokens(5, "c").map((t) => core.analyzeAuthor(t, null, { priority: "batch" })));
    const ms = Date.now() - t0;
    assert.ok(out.every((r) => r.status === "rejected" && r.reason.code === "blocked"), "all blocked");
    assert.strictEqual(z.log.length, 1, "nothing is sent after the 403");
    assert.ok(ms < 400, `fails fast (${ms} ms)`);
    assert.ok(chrome.store.ktaBlockUntil > Date.now());
  }

  // 5b. Logged out (403 need_login, live body 2026-12-05): "login", queued requests fail fast, no 15-minute block
  {
    const chrome = makeChrome();
    const ctx = load(chrome);
    const z = fakeZhihu({ forbid: new Set(tokens(5, "d")), body403: JSON.stringify({ error: { need_login: true, code: 40353 } }) });
    const core = ctx.createKtaCore(z.fetchRaw, { gapMs: 200, analyzeRaw: fakeDeepSeek().analyzeRaw });
    const out = await Promise.allSettled(tokens(5, "d").map((t) => core.analyzeAuthor(t, null, { priority: "batch" })));
    assert.ok(out.every((r) => r.status === "rejected" && r.reason.code === "login"), "all say: log in " + JSON.stringify(out.map((r) => r.reason && [r.reason.code, r.reason.detail])));
    assert.ok(z.log.length <= 2, `queued requests are not sent (${z.log.length})`);
    assert.ok(!chrome.store.ktaBlockUntil, "no 15-minute block when logged out");
  }

  // 6. preflight (no key) fails before any Zhihu request
  {
    const ctx = load(makeChrome());
    const z = fakeZhihu(), ds = fakeDeepSeek();
    const core = ctx.createKtaCore(z.fetchRaw, {
      gapMs: 1, analyzeRaw: ds.analyzeRaw, preflight: async () => { throw new core.KtaError("nokey"); }
    });
    await assert.rejects(core.analyzeAuthor("k", null), (e) => e.code === "nokey");
    assert.strictEqual(z.log.length, 0);
  }

  // 7. Remote mode: the page talks to the engine through a port (as background.js does)
  {
    const chrome = makeChrome();
    const engineCtx = load(chrome);
    const z = fakeZhihu({ forbid: new Set(["bad"]) }), ds = fakeDeepSeek();
    const engine = engineCtx.createKtaCore(z.fetchRaw, { gapMs: 1, analyzeRaw: ds.analyzeRaw });
    chrome.runtime = {
      connect() {
        const pageL = [], pageD = [];
        let open = true;
        const toPage = (m) => { if (open) setTimeout(() => pageL.forEach((f) => f(m))); };
        const disconnect = () => { if (!open) return; open = false; setTimeout(() => pageD.forEach((f) => f())); };
        return {
          onMessage: { addListener: (f) => pageL.push(f) },
          onDisconnect: { addListener: (f) => pageD.push(f) },
          postMessage: async (m) => {
            try {
              const entry = await engine.analyzeAuthor(m.token, m.current, { force: m.force, priority: m.priority, onStep: (step) => toPage({ step }) });
              toPage({ ok: true, entry });
            } catch (e) { toPage({ ok: false, code: e.code, detail: String(e.detail || "") }); }
            setTimeout(disconnect, 1);
          }
        };
      }
    };
    const pageCtx = load(chrome);
    const page = pageCtx.createKtaCore(null, { remote: true });
    const steps = [];
    const entry = await page.analyzeAuthor("r1", null, { onStep: (s) => steps.push(s) });
    assert.strictEqual(entry.result.type, "普通用户");
    assert.ok(steps.some((s) => s.startsWith("AI 分析中")), "progress steps reach the page");
    await assert.rejects(page.analyzeAuthor("bad", null), (e) => e.code === "blocked");
  }

  // 8. Profile says 0 articles: that request is skipped and costs no gap
  {
    const ctx = load(makeChrome());
    const z = fakeZhihu({ profile: { answer_count: 12, articles_count: 0 } }), ds = fakeDeepSeek();
    const core = ctx.createKtaCore(z.fetchRaw, { gapMs: GAP, analyzeRaw: ds.analyzeRaw });
    const t0 = Date.now();
    await Promise.all(tokens(4, "s").map((t) => core.analyzeAuthor(t, null, { priority: "batch" })));
    const ms = Date.now() - t0;
    assert.deepStrictEqual(z.log.map((x) => x.kind), ["profile", "answers", "profile", "answers", "profile", "answers", "profile", "answers"]);
    for (let i = 1; i < z.log.length; i++) assert.ok(z.log[i].at - z.log[i - 1].at >= GAP - 2, "gap kept");
    console.log(`4 authors without articles: ${z.log.length} Zhihu requests, ${ms} ms`);
    // Both counts 0: only the profile
    const z2 = fakeZhihu({ profile: { answer_count: 0, articles_count: 0 } });
    const core2 = load(makeChrome()).createKtaCore(z2.fetchRaw, { gapMs: GAP, analyzeRaw: ds.analyzeRaw });
    const e = await core2.analyzeAuthor("empty", null);
    assert.strictEqual(z2.log.length, 1);
    assert.strictEqual(e.stats.total, 0);
  }

  // 9. Question answers: the API list beyond the loaded page, as page facts; paging; 403 never blocks
  {
    const answer = (id, token, extra = {}) => ({
      type: "answer", id, content: `<p>回答 ${id} 加我微信</p><a data-draft-type="mcn-link-card" href="https://x">卡</a>`,
      question: { title: "买什么笔记本" }, author: { id: `u${id}`, url_token: token, name: `N${id}`, headline: "购机咨询联系：moyu6860" }, ...extra
    });
    const json = (o, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(o) });
    const z = fakeZhihu({ question: (url) => url.includes("cursor=2")
      ? json({ data: [{ target_type: "answer", target: answer(3, "t3") }], paging: { is_end: true, totals: 3 } })
      : json({ data: [{ target_type: "answer", target: answer(1, "t1") }, { target_type: "answer", target: answer(2, "", { author: { id: "0", url_token: "", name: "匿名用户" } }) },
        { target_type: "question_ad", target: {} }],
      paging: { is_end: false, totals: 3, next: "https://www.zhihu.com/api/v4/questions/42/feeds?cursor=2&limit=20" } }) });
    const chrome = makeChrome();
    const core = load(chrome).createKtaCore(z.fetchRaw, { gapMs: 1, analyzeRaw: fakeDeepSeek().analyzeRaw });
    const r = await core.questionAnswers("42");
    assert.strictEqual(r.answers.length, 2);
    assert.strictEqual(r.total, 3);
    assert.strictEqual(r.end, false);
    const [a1, anon] = r.answers;
    assert.strictEqual(a1.answer_id, "1");
    assert.strictEqual(a1.author.url_token, "t1");
    assert.strictEqual(a1.card_count, 1);
    assert.ok(a1.contacts.keywords.includes("微信"));
    assert.ok(a1.contacts_in_signature.length > 0);
    assert.strictEqual(anon.author.url_token, null);
    const r2 = await core.questionAnswers("42", { next: r.next });
    assert.deepStrictEqual(r2.answers.map((a) => a.answer_id), ["3"]);
    assert.strictEqual(r2.end, true);
    // A next URL for another question is not followed
    await core.questionAnswers("42", { next: "https://www.zhihu.com/api/v4/members/x" });
    assert.ok(z.log.at(-1).url.includes("/questions/42/feeds?include="));

    // 403 (anti-crawl 40362): unsupported, no 15-minute block
    const zb = fakeZhihu({ question: () => json({ error: { code: 40362 } }, 403) });
    const cb = makeChrome();
    const coreB = load(cb).createKtaCore(zb.fetchRaw, { gapMs: 1, analyzeRaw: fakeDeepSeek().analyzeRaw });
    await assert.rejects(coreB.questionAnswers("42"), (e) => e.code === "unsupported");
    assert.ok(!cb.store.ktaBlockUntil, "no block after a 403 on the answer list");
    assert.strictEqual(zb.log.length, 1, "no second try after a 403");

    // feeds gone (404): the older /answers list is used
    const zf = fakeZhihu({ question: (url) => url.includes("/feeds") ? json({}, 404)
      : json({ data: [answer(7, "t7")], paging: { is_end: true, totals: 1 } }) });
    const coreF = load(makeChrome()).createKtaCore(zf.fetchRaw, { gapMs: 1, analyzeRaw: fakeDeepSeek().analyzeRaw });
    const rf = await coreF.questionAnswers("42");
    assert.deepStrictEqual(rf.answers.map((a) => a.answer_id), ["7"]);
    assert.strictEqual(zf.log.length, 2);
  }

  // 10. Slow Zhihu answers (latency > gap): 2 requests in flight, starts still a gap apart, never 3
  {
    const ctx = load(makeChrome());
    const z = fakeZhihu({ latency: 100 }), ds = fakeDeepSeek();
    const core = ctx.createKtaCore(z.fetchRaw, { gapMs: GAP, analyzeRaw: ds.analyzeRaw });
    const t0 = Date.now();
    await Promise.all(tokens(3, "p").map((t) => core.analyzeAuthor(t, null, { priority: "batch" })));
    assert.strictEqual(z.log.maxActive, 2, "two in flight at most");
    for (let i = 1; i < z.log.length; i++) assert.ok(z.log[i].at - z.log[i - 1].at >= GAP - 2, "starts a gap apart");
    const span = z.log.at(-1).at - z.log[0].at;
    console.log(`9 slow requests started over ${span} ms (one at a time: ~${8 * 100} ms), total ${Date.now() - t0} ms`);
    assert.ok(span < 8 * 100, "faster than waiting for each answer");
  }

  // 11. Light check from a question list hint: 1 request for a clean author; profile only when something
  //     looks commercial; articles only under 5 answers; follow-ups go before authors queued later
  {
    const item = (html) => ({ question: { id: 1, title: "q" }, content: html, created_time: 1 });
    const clean = { data: Array.from({ length: 20 }, (_, i) => item(`<p>普通回答 ${i}</p>`)), paging: { totals: 40 } };
    const seller = { data: Array.from({ length: 20 }, (_, i) => item(`<p>回答</p><a data-draft-type="mcn-link-card" href="https://x">卡</a>`)), paging: { totals: 60 } };
    const few = { data: [item("<p>一</p>")], paging: { totals: 1 } };
    const z = fakeZhihu({ history: (t) => (t.startsWith("seller") ? seller : t.startsWith("few") ? few : clean) });
    const ds = fakeDeepSeek();
    const sent = [];
    const core = load(makeChrome()).createKtaCore(z.fetchRaw, { gapMs: GAP, analyzeRaw: async (p) => { sent.push(p); return ds.analyzeRaw(p); } });
    const hint = (name, extra = {}) => ({ name, headline: "", is_org: false, is_advertiser: false, junk: "x", ...extra });
    await Promise.all([
      core.analyzeAuthor("clean1", null, { priority: "batch", hint: hint("C") }),
      core.analyzeAuthor("seller1", null, { priority: "batch", hint: hint("S") }),
      core.analyzeAuthor("few1", null, { priority: "batch", hint: hint("F") }),
      core.analyzeAuthor("org1", null, { priority: "batch", hint: hint("O", { is_org: true }) }),
      core.analyzeAuthor("clean2", null, { priority: "batch", hint: hint("C2") })
    ]);
    const kinds = (t) => z.log.filter((x) => x.token === t).map((x) => x.kind).join(",");
    assert.strictEqual(kinds("clean1"), "answers", "clean author: 1 request");
    assert.strictEqual(kinds("clean2"), "answers");
    assert.strictEqual(kinds("seller1"), "answers,profile", "cards in history: profile too");
    assert.strictEqual(kinds("org1"), "answers,profile", "is_org: profile too");
    assert.strictEqual(kinds("few1"), "answers,articles", "under 5 answers: articles");
    console.log("Zhihu order:", z.log.map((x) => `${x.token}:${x.kind}`).join(" "));
    // seller1's profile goes before clean2 (queued later), not at the end
    const at = (t, k) => z.log.findIndex((x) => x.token === t && x.kind === k);
    assert.ok(at("seller1", "profile") < at("clean2", "answers"), "follow-up keeps its place");
    const c = sent.find((p) => p.author.url_token === "clean1");
    assert.strictEqual(c.author.name, "C", "name from the hint");
    assert.strictEqual(c.history_stats.total, 20);
    assert.strictEqual(c.history_stats.answers_total_on_profile, 40);
    assert.ok(!("junk" in c.author), "unknown hint fields are dropped");
    // A later click without a hint reuses the stored data: no new request
    const n = z.log.length;
    await core.analyzeAuthor("clean1", { answer_id: "9", card_count: 0, product_cards: [], external_links: [], contacts: { keywords: [] }, contacts_in_signature: [] });
    assert.strictEqual(z.log.length, n);
  }

  // 11b. A profile read that succeeds without a badge keeps the badge from the hint (validation 06, A29)
  {
    const item = (html) => ({ question: { id: 1, title: "q" }, content: html, created_time: 1 });
    const seller = { data: Array.from({ length: 20 }, () => item(`<p>回答</p><a data-draft-type="mcn-link-card" href="https://x">卡</a>`)), paging: { totals: 60 } };
    const z = fakeZhihu({ history: () => seller, profile: { badge_v2: { detail_badges: [] }, badge: [] } });
    const sent = [];
    const ds = fakeDeepSeek();
    const core = load(makeChrome()).createKtaCore(z.fetchRaw, { gapMs: GAP, analyzeRaw: async (p) => { sent.push(p); return ds.analyzeRaw(p); } });
    const badge_v2 = { detail_badges: [{ description: "法律职业资格证书持证人" }] };
    await core.analyzeAuthor("lawyer1", null, { priority: "batch", hint: { name: "L", is_advertiser: true, badge_v2 } });
    assert.strictEqual(z.log.filter((x) => x.kind === "profile").length, 1, "profile was read");
    assert.strictEqual(JSON.stringify(sent[0].author.verification), JSON.stringify(["法律职业资格证书持证人"]), "badge survives an empty profile");
    assert.strictEqual(sent[0].author.is_advertiser, true);
  }

  // 11c. Light check: profile for authors who may offer paid consultations (知乎付费咨询 is only in the profile),
  //      not for an ordinary badge like 优秀答主
  {
    const item = (html) => ({ question: { id: 1, title: "q" }, content: html, created_time: 1 });
    const clean = { data: Array.from({ length: 20 }, (_, i) => item(`<p>普通回答 ${i}</p>`)), paging: { totals: 40 } };
    const z = fakeZhihu({ history: () => clean });
    const ds = fakeDeepSeek();
    const core = load(makeChrome()).createKtaCore(z.fetchRaw, { gapMs: GAP, analyzeRaw: ds.analyzeRaw });
    const hint = (name, extra = {}) => ({ name, headline: "", is_org: false, is_advertiser: false, ...extra });
    await Promise.all([
      core.analyzeAuthor("lic1", null, { priority: "batch", hint: hint("L", { badge_v2: { detail_badges: [{ description: "法律职业资格证书持证人" }] } }) }),
      core.analyzeAuthor("sig1", null, { priority: "batch", hint: hint("S", { headline: "执业律师，婚姻家事" }) }),
      core.analyzeAuthor("cons1", null, { priority: "batch", hint: hint("C", { headline: "心理咨询师" }) }),
      core.analyzeAuthor("page1", null, { priority: "click", hint: hint("P", { badge: [{ description: "北京某医院 主治医师" }] }) }),
      core.analyzeAuthor("plain1", null, { priority: "batch", hint: hint("N", { headline: "程序员，爱旅行", badge: [{ description: "旅行话题下的优秀答主" }] }) }),
      core.analyzeAuthor("plain2", null, { priority: "batch", hint: hint("B", { badge_v2: { detail_badges: [{ description: "旅行话题下的优秀答主" }] } }) })
    ]);
    const kinds = (t) => z.log.filter((x) => x.token === t).map((x) => x.kind).join(",");
    for (const t of ["lic1", "sig1", "cons1", "page1"]) assert.strictEqual(kinds(t), "answers,profile", `${t}: profile for paid consult`);
    assert.strictEqual(kinds("plain1"), "answers", "ordinary badge and signature: 1 request");
    assert.strictEqual(kinds("plain2"), "answers", "优秀答主 in badge_v2.detail_badges: 1 request");
  }

  // 12. batchFirst (on screen / signs in the list) passes clean batch authors queued earlier, not a click
  {
    const ctx = load(makeChrome());
    const z = fakeZhihu(), ds = fakeDeepSeek();
    const core = ctx.createKtaCore(z.fetchRaw, { gapMs: GAP, analyzeRaw: ds.analyzeRaw });
    const hint = { name: "x" };
    const clean = tokens(4, "q").map((t) => core.analyzeAuthor(t, null, { priority: "batch", hint }));
    await sleep(5);
    const first = core.analyzeAuthor("sus", null, { priority: "batchFirst", hint });
    const click = core.analyzeAuthor("clk", null, { hint });
    await Promise.all([...clean, first, click]);
    const order = [...new Set(z.log.map((x) => x.token))];
    console.log("batchFirst order:", order.join(" "));
    assert.deepStrictEqual(order.slice(0, 3), ["q0", "clk", "sus"]);
  }

  // 13. Nothing about authors is stored (no data, no verdicts); memory reuse for a second answer and for the
  //     same answer (cached), 重试 (force) reloads
  {
    const chrome = makeChrome();
    const z = fakeZhihu(), ds = fakeDeepSeek();
    const core = load(chrome).createKtaCore(z.fetchRaw, { gapMs: 1, analyzeRaw: ds.analyzeRaw });
    const ans = (id) => ({ answer_id: id, card_count: 0, product_cards: [], external_links: [], contacts: { keywords: [] }, contacts_in_signature: [] });
    await core.analyzeAuthor("m1", ans("1"));
    assert.deepStrictEqual(Object.keys(chrome.store).filter((k) => k.startsWith("kta")), [], "nothing in storage");
    assert.strictEqual((await core.analyzeAuthor("m1", ans("1"))).cached, true, "same answer: verdict from memory");
    assert.strictEqual((await core.getCached("m1")).result.type, "普通用户", "latest verdict for the Zhida panel");
    const n = z.log.length;
    await core.analyzeAuthor("m1", ans("2"));
    assert.strictEqual(z.log.length, n, "second answer: data from memory");
    await core.analyzeAuthor("m1", ans("2"), { force: true });
    assert.ok(z.log.length > n, "force loads Zhihu again");
  }

  // 14. Burst, then slow: the first `burst` requests at the normal gap, then one per slowGapMs
  {
    const ctx = load(makeChrome());
    const z = fakeZhihu(), ds = fakeDeepSeek();
    const core = ctx.createKtaCore(z.fetchRaw, { gapMs: 10, slowGapMs: 120, burst: 3, analyzeRaw: ds.analyzeRaw });
    // 6 requests queued at once: 3 in the burst, 3 slow
    await Promise.all([core.analyzeAuthor("pace", null, { priority: "batch" }), core.analyzeAuthor("pace2", null, { priority: "batch" })]);
    const gaps = z.log.slice(1).map((x, i) => x.at - z.log[i].at);
    console.log("gaps:", gaps.join(" "));
    assert.ok(gaps.slice(0, 2).every((g) => g < 60), "burst at the normal gap");
    assert.ok(gaps.slice(2).every((g) => g >= 80), "then about one per slowGapMs (credits trickle back meanwhile)");
  }

  console.log("core.test.js: all passed");
}

main().catch((e) => { console.error(e); process.exit(1); });
