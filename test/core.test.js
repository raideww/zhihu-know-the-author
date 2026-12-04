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
function fakeZhihu({ forbid = new Set(), profile = {}, question = null } = {}) {
  const log = [];
  async function fetchRaw(url) {
    if (url.includes("/questions/")) {
      log.push({ kind: "question", url, at: Date.now() });
      await sleep(ZHIHU_MS);
      return question(url);
    }
    const m = url.match(/\/members\/([^/?]+)(?:\/(answers|articles))?/);
    const token = decodeURIComponent(m[1]);
    log.push({ token, kind: m[2] || "profile", at: Date.now() });
    await sleep(ZHIHU_MS);
    if (forbid.has(token)) return { status: 403, contentType: "application/json", body: "{}" };
    const body = m[2] ? { data: [], paging: { totals: 0 } } : { name: token, url_token: token, ...profile };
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
    const core2 = load(makeChrome()).createKtaCore(z2.fetchRaw, { gapMs: 1, analyzeRaw: ds.analyzeRaw });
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

  console.log("core.test.js: all passed");
}

main().catch((e) => { console.error(e); process.exit(1); });
