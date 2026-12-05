/* global Sandbox, KTA, t, LANG */
const $ = (id) => document.getElementById(id);
const TYPES = ["普通用户", "专业人士", "商家或品牌", "疑似机构"];
// Scored on the exact voice: mistaking an expert for an ordinary user is a miss too,
// because the reader should know whether they are reading experience, expertise or an ad.
// true: an AI "无法判断" is neither a hit nor a miss. It shows as "AI wasn't sure", and the AI's
// score counts only the rounds where it decided. false: it counts as a miss, like any wrong type.
const CANT_TELL_NEUTRAL = true;
// true = right, false = wrong, null = AI declined (only with CANT_TELL_NEUTRAL)
function aiResult(c) {
  if (!c.ai) return false;
  if (CANT_TELL_NEUTRAL && c.ai.type === "无法判断") return null;
  return c.ai.type === c.label;
}
const ROUND = 5;
function hashSeed(s) {
  let h = 2166136261 >>> 0;
  for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h || 1;
}
function makeRng(seed) {
  let a = hashSeed(seed);
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// Hard round: cases where the answer alone misleads a reader, but the author's history does not.
// Mixed on purpose: 2 pros, 1 ordinary user, 1 seller, 1 agency (includes c23 where the AI misses).
const TRAPS = ["c24", "c25", "c17", "c21", "c23"];

let cases = [], queue = [], total = 0, cur = null, pick = null, checked = false, busy = false, res = null, peeked = false, mode = "random", roundSeed = null;
const score = { n: 0, you: 0, ai: 0, aiN: 0, peeks: 0, cmp: { both: 0, youOnly: 0, aiOnly: 0, neither: 0 }, by: {} }; // aiN: rounds where the AI decided; by: per voice {ok, n, as: {wrong pick: count}}
const strips = {}; // case id -> Promise<strip data>

const shuffle = (a, rng = Math.random) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// Several cases answer the same question: keep identical questions apart.
function spread(a) {
  for (let i = 1; i < a.length; i++) {
    if (a[i].answer.question !== a[i - 1].answer.question) continue;
    const j = a.findIndex((x, k) => k > i && x.answer.question !== a[i - 1].answer.question);
    if (j > 0) [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const hasAdjSameQ = (a) => a.some((c, i) => i > 0 && c.answer.question === a[i - 1].answer.question);
function loadLastIds() {
  try { const a = JSON.parse(localStorage.getItem("kta-last5") || "[]"); return Array.isArray(a) ? a : []; } catch { return []; }
}
function saveLastIds(list) {
  try { localStorage.setItem("kta-last5", JSON.stringify(list.map((c) => c.id))); } catch {}
}
// Balanced random round of ROUND cases: >=2 distinct labels, no adjacent identical questions,
// 2 easy / 2 medium / 1 hard (tricky) when available, avoiding repeating the last round.
function pickRound(all, rng, lastIds) {
  const n = Math.min(ROUND, all.length);
  const easy = all.filter((c) => c.level === "easy");
  const med = all.filter((c) => c.level === "medium");
  const hard = all.filter((c) => c.level === "hard" || c.level === "tricky");
  const useLevels = n === 5 && easy.length >= 2 && med.length >= 2 && hard.length >= 1;
  const lastSet = new Set(lastIds || []);
  let best = null, bestOverlap = Infinity;
  for (let attempt = 0; attempt < 60; attempt++) {
    const raw = useLevels
      ? [...shuffle(easy.slice(), rng).slice(0, 2), ...shuffle(med.slice(), rng).slice(0, 2), ...shuffle(hard.slice(), rng).slice(0, 1)]
      : shuffle(all.slice(), rng).slice(0, n);
    const cand = spread(shuffle(raw, rng));
    if (new Set(cand.map((c) => c.label)).size < 2 || hasAdjSameQ(cand)) continue;
    const overlap = lastSet.size ? cand.filter((c) => lastSet.has(c.id)).length : 0;
    if (lastSet.size && overlap === n) continue; // avoid full repeat of last round
    if (overlap < bestOverlap) { best = cand; bestOverlap = overlap; }
    if (!lastSet.size || overlap <= 1) return cand;
  }
  return best || spread(shuffle(all.slice(), rng).slice(0, n));
}

function drawScore() {
  $("sYou").textContent = `${score.you}/${score.n}`;
  $("sAi").textContent = `${score.ai}/${score.aiN}`;
}
function drawProg() {
  $("prog").textContent = t("prog", { i: total - queue.length, n: total });
  $("next").textContent = t(queue.length ? "next" : "see_result");
}

function show(c) {
  cur = c; pick = null; checked = false; busy = false; res = null; peeked = false;
  Sandbox.play(c);
  drawProg();
  $("topic").textContent = t(c.topic);
  $("level").hidden = true;
  $("ava").textContent = c.author.name.slice(-1);
  $("text").classList.remove("open");
  fillPost(c);
  $("more").textContent = t("more");
  $("goods").textContent = c.answer.cards ? t("cards_n", { n: c.answer.cards }) : "";
  $("votes").textContent = c.answer.voteup != null ? t("votes", { n: c.answer.voteup }) : "";
  $("opts").replaceChildren(...TYPES.map((x) => {
    const b = document.createElement("button");
    b.className = "opt"; b.dataset.type = x; optText(b);
    b.onclick = () => choose(x);
    return b;
  }));
  $("reveal").classList.remove("on");
  $("verdict").classList.remove("on");
  $("box").replaceChildren();
  $("strip").replaceChildren();
  $("peekStrip").replaceChildren();
  $("peekStrip").hidden = true;
  $("peek").hidden = false;
  $("peek").disabled = false;
  $("check").disabled = false;
  $("thinking").hidden = true;
  window.scrollTo(0, 0);
}

// Option: the voice name, and under it one line on what that voice means (same lines as the extension card).
function optText(b) {
  const v = document.createElement("span"); v.className = "ov"; v.textContent = t("v_" + b.dataset.type);
  b.replaceChildren(t(b.dataset.type), v);
}

// Post text: the original, or (EN) the recorded English translation. The AI always sees the Chinese original.
function fillPost(c) {
  const en = LANG === "en" && c.en;
  const p = en ? c.en : { question: c.answer.question, badge: c.author.badge, headline: c.author.headline, text: c.answer.text };
  $("question").textContent = p.question;
  $("aname").textContent = LANG === "en" ? c.author.name.replace(/^作者/, "Author ") : c.author.name;
  $("abadge").textContent = p.badge || "";
  $("ahead").textContent = p.headline || "";
  $("text").textContent = p.text;
  $("trnote").hidden = !en;
  clamp();
}

// Clamp by real overflow, not by character count; re-run when the width changes (rotation).
function clamp() {
  if ($("text").classList.contains("open")) return;
  const over = $("text").scrollHeight > $("text").clientHeight + 4;
  $("text").classList.toggle("clamped", over);
  $("more").hidden = !over;
}
addEventListener("resize", clamp);

// Pick, re-pick, or tap the same option again to clear it: free until "Check".
function choose(x) {
  if (checked || busy) return;
  pick = pick === x ? null : x;
  document.querySelectorAll(".opt").forEach((b) => b.classList.toggle("chosen", b.dataset.type === pick));
  $("reveal").classList.toggle("on", !!pick);
  if (pick) $("reveal").scrollIntoView({ behavior: "smooth", block: "nearest" });
}

// Scores one round against the case's stored verdict (no AI call needed).
function count(c, x) {
  const youOk = x === c.label;
  const aiOk = aiResult(c);
  score.n++; score.you += youOk;
  if (peeked) score.peeks++;
  const by = score.by[c.label] = score.by[c.label] || { ok: 0, n: 0, as: {} };
  by.n++; by.ok += youOk;
  if (!youOk) by.as[x] = (by.as[x] || 0) + 1;
  if (aiOk !== null) {
    score.aiN++; score.ai += aiOk;
    if (youOk && aiOk) score.cmp.both++;
    else if (youOk && !aiOk) score.cmp.youOnly++;
    else if (!youOk && aiOk) score.cmp.aiOnly++;
    else score.cmp.neither++;
  }
  return { youOk, aiOk };
}

async function check() {
  if (checked || busy || !pick) return;
  busy = true;
  const c = cur;
  $("check").disabled = true;
  document.querySelectorAll(".opt").forEach((b) => { b.disabled = true; });
  $("thinking").hidden = false;
  const ok = await Sandbox.analyze(c, $("box"), check);
  if (ok === null || cur !== c) return; // superseded: player moved on, finished or restarted
  $("thinking").hidden = true;
  busy = false;
  if (ok !== true) { // load failed: the round does not count, let them retry or re-pick
    $("check").disabled = false;
    document.querySelectorAll(".opt").forEach((b) => { b.disabled = false; });
    return;
  }
  checked = true;
  $("peek").hidden = true;
  $("peekStrip").hidden = true;
  res = count(c, pick);
  drawScore();
  document.querySelectorAll(".opt").forEach((b) => {
    b.classList.toggle("truth", b.dataset.type === c.label);
    b.classList.toggle("aipick", !!c.ai && b.dataset.type === c.ai.type);
  });
  $("level").textContent = t(c.level);
  $("level").className = `chip ${c.level}`;
  $("level").hidden = false;
  fillVerdict();
  $("verdict").classList.add("on");
  drawStrip(c);
}

function fillVerdict() {
  if (!cur || !res) return;
  $("vrow").replaceChildren(tag(res.youOk, res.youOk ? "you_right" : "you_wrong"), tag(res.aiOk, res.aiOk === null ? "ai_unsure" : res.aiOk ? "ai_right" : "ai_wrong"));
  $("truth").textContent = t(cur.label);
  $("aisaid").textContent = cur.ai ? t(cur.ai.type) : "—";
  const reason = cur.why[LANG] || cur.why.zh;
  const miss = res.aiOk === false;
  $("aimiss").hidden = !miss;
  if (miss) $("aimiss").textContent = t("ai_miss_note", { why: reason });
  $("evrow").hidden = miss;
  $("why").textContent = reason;
}

function tag(ok, key) {
  const s = document.createElement("span");
  s.className = `tag ${ok === null ? "unsure" : ok ? "ok" : "bad"}`; s.textContent = t(key);
  // .tag.unsure is not in style.css yet (UI side): grey until it is, --unsure lets the UI set it
  if (ok === null) s.style.background = "var(--unsure, #8a94a6)";
  return s;
}

// ---------- "What the AI saw": one cell per recent answer ----------
const FLAGS = ["cards", "contact", "links", "brand"];
function loadStrip(id) {
  strips[id] = strips[id] || fetch(`api/${id}.json`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((d) => {
    const items = ((d.history && d.history.data) || []).slice(0, 20).map((a) => ({
      questionId: a.question && a.question.id, title: (a.question && a.question.title) || "", html: a.content || a.excerpt || ""
    }));
    const stats = KTA.summarizeHistory(items).stats; // same numbers the extension sends to the AI
    const top = stats.repeated_names[0] ? stats.repeated_names[0].name : null;
    const cells = items.map((it) => {
      const text = KTA.htmlToText(it.html), scan = KTA.scanHtml(it.html);
      return {
        q: it.title,
        cards: scan.cards > 0,
        contact: KTA.findContacts(text).found,
        links: scan.domains.length > 0,
        brand: !!top && KTA.extractNames(text, scan.domains).has(top)
      };
    });
    return { stats, top, cells };
  }).catch((e) => { delete strips[id]; throw e; });
  return strips[id];
}

async function drawStrip(c, root = $("strip")) {
  let s;
  try { s = await loadStrip(c.id); } catch { return; }
  if (cur !== c) return;
  const head = document.createElement("div");
  head.className = "strip-h";
  head.textContent = t("strip_title", { n: s.cells.length });
  const sub = document.createElement("div");
  sub.className = "small";
  sub.textContent = s.cells.length ? t("strip_sub") : t("strip_empty");
  root.replaceChildren(head, sub);
  if (!s.cells.length) return;
  const info = document.createElement("div");
  info.className = "small cellinfo";
  const grid = document.createElement("div");
  grid.className = "cells";
  s.cells.forEach((x, i) => {
    const on = FLAGS.filter((f) => x[f]);
    const b = document.createElement("button");
    b.className = `cell ${on[0] || "none"}`;
    b.textContent = on.length > 1 ? on.length : "";
    const label = `#${i + 1} ${x.q}${on.length ? " · " + on.map((f) => t("f_" + f, { name: s.top })).join(" · ") : ""}`;
    b.title = label; b.setAttribute("aria-label", label);
    b.onclick = () => { info.textContent = label; };
    grid.append(b);
  });
  const legend = document.createElement("div");
  legend.className = "legend";
  for (const f of FLAGS) {
    const n = s.cells.filter((x) => x[f]).length;
    if (!n) continue;
    const span = document.createElement("span");
    span.innerHTML = `<i class="cell ${f}"></i>`;
    span.append(t("f_" + f, { name: s.top }) + ` ×${n}`);
    legend.append(span);
  }
  if (!legend.childElementCount) legend.textContent = t("f_none");
  root.append(grid, legend, info);
}

// ---------- Flow ----------
function next() {
  if (!queue.length) return end();
  show(queue.pop());
}

function end() {
  // A check still in flight: the player already committed to a pick, so it counts (#19), then the check is dropped
  if (cur && busy && !checked && pick) count(cur, pick);
  if (cur) { cur = null; Sandbox.play(null); }
  $("game").hidden = true; $("end").hidden = false; $("guide").hidden = true;
  const key = score.n < total ? "done_partial" : mode === "traps" ? "done_traps" : mode === "random" ? "done_random" : "done_title";
  $("doneTitle").textContent = t(key, { n: score.n });
  $("dYou").textContent = `${score.you}/${score.n}`;
  const cmpEl = $("dCmp");
  if (score.aiN > 0) {
    cmpEl.textContent = t("done_cmp", { ...score.cmp, n: score.aiN });
    cmpEl.hidden = false;
  } else {
    cmpEl.hidden = true;
  }
  const peekEl = $("dPeek");
  if (score.peeks > 0) {
    peekEl.textContent = t("done_peek", { p: score.peeks, n: score.n });
    peekEl.hidden = false;
  } else {
    peekEl.hidden = true;
  }
  drawVoices();
  // Honest baseline across every case, computed from the data, not hardcoded.
  const judged = cases.filter((c) => c.ai && aiResult(c) !== null);
  const ok = judged.filter((c) => aiResult(c)).length;
  const unsure = cases.filter((c) => c.ai && aiResult(c) === null).length;
  $("dAll").textContent = t("done_ai", { you: score.ai, youN: score.aiN, ok, n: judged.length, pct: Math.round((100 * ok) / judged.length) }) +
    (unsure ? t("done_unsure", { u: unsure }) : "");
  const seedEl = $("seedInfo");
  if (mode === "random" && roundSeed) {
    const u = new URL(location.href);
    u.searchParams.set("seed", roundSeed);
    u.searchParams.delete("mode");
    const a = document.createElement("a");
    a.href = u.pathname + u.search;
    a.textContent = t("seed_link");
    seedEl.replaceChildren(t("seed_label", { seed: roundSeed }) + " · ", a);
    seedEl.hidden = false;
  } else {
    seedEl.hidden = true;
  }
  window.scrollTo(0, 0);
}

// Result by voice: which voices you recognise and which one fooled you (and as what).
function drawVoices() {
  const rows = TYPES.filter((x) => score.by[x]).map((x) => {
    const b = score.by[x], r = document.createElement("div");
    r.className = `vr ${b.ok === b.n ? "ok" : b.ok ? "mid" : "bad"}`;
    const name = document.createElement("span"); name.textContent = t(x);
    const n = document.createElement("b"); n.textContent = `${b.ok}/${b.n}`;
    r.append(name, n);
    return r;
  });
  $("dTypes").replaceChildren(...rows);
  const seen = TYPES.filter((x) => score.by[x]);
  const acc = (x) => score.by[x].ok / score.by[x].n;
  const worst = seen.filter((x) => acc(x) < 1).sort((a, b) => acc(a) - acc(b) || score.by[b].n - score.by[a].n)[0];
  const best = seen.filter((x) => acc(x) === 1)[0];
  let s = "";
  if (seen.length && !worst) s = t("ins_all");
  else if (worst) {
    if (best) s += t("ins_good", { a: t(best) });
    const as = Object.entries(score.by[worst].as).sort((a, b) => b[1] - a[1])[0];
    s += t("ins_bad", { b: t(worst), c: t(as[0]) });
  }
  $("dIns").textContent = s;
}

function start(m, explicitSeed = null) {
  mode = m;
  score.n = score.you = score.ai = score.aiN = score.peeks = 0;
  score.cmp = { both: 0, youOnly: 0, aiOnly: 0, neither: 0 };
  score.by = {}; drawScore();
  let pool;
  if (m === "traps") {
    roundSeed = null;
    pool = spread(TRAPS.map((id) => cases.find((c) => c.id === id)).filter(Boolean));
  } else if (m === "all") {
    roundSeed = null;
    pool = spread(shuffle(cases.slice()));
  } else {
    const fixed = explicitSeed != null && String(explicitSeed).trim() !== "";
    roundSeed = fixed ? String(explicitSeed).trim() : String(Math.floor(Math.random() * 900000) + 100000);
    const rng = makeRng(roundSeed);
    pool = pickRound(cases, rng, fixed ? [] : loadLastIds());
    if (!fixed) saveLastIds(pool);
  }
  queue = pool.slice().reverse(); // pop() takes from the end
  total = queue.length;
  $("end").hidden = true; $("game").hidden = false; $("guide").hidden = false;
  next();
}

// ---------- Tour ----------
// Step 4 points at the Check button: the reveal card is shown just for that step.
const TOUR = [["answer", "tour1"], ["author", "tour2"], ["pick", "tour3"], ["reveal", "tour4"]];
let tourOff = () => {};
function tour(i = 0) {
  tourOff();
  document.querySelectorAll(".tour-on").forEach((e) => e.classList.remove("tour-on"));
  document.querySelectorAll(".tour-block,.tour-talk").forEach((e) => e.remove());
  if (!pick) $("reveal").classList.toggle("on", i === 3);
  try { localStorage.setItem("kta-tour2", "1"); } catch {} // seen once started: a reload mid-tour does not replay it
  if (i >= TOUR.length) return;
  const [target, key] = TOUR[i];
  const el = $(target);
  el.scrollIntoView({ block: "center" });
  const block = document.createElement("div"); block.className = "tour-block";
  const hole = document.createElement("div"); hole.className = "tour-hole"; block.append(hole);
  // Spotlight = a fixed frame whose huge shadow dims the rest: independent of the target's stacking context.
  const place = () => { const r = el.getBoundingClientRect(); Object.assign(hole.style, { left: r.left - 6 + "px", top: r.top - 6 + "px", width: r.width + 12 + "px", height: r.height + 12 + "px" }); };
  place(); addEventListener("scroll", place, true); addEventListener("resize", place);
  tourOff = () => { removeEventListener("scroll", place, true); removeEventListener("resize", place); };
  const talk = document.createElement("div"); talk.className = "tour-talk";
  const last = i === TOUR.length - 1;
  talk.innerHTML = `<img src="img/${i ? "idle" : "hello"}.webp" alt=""><div class="bubble"><div></div><div class="btns"><span><button class="skip"></button> <span class="steps">${i + 1}/${TOUR.length}</span></span><button class="go"></button></div></div>`;
  talk.querySelector(".bubble > div").textContent = t(key);
  talk.querySelector(".skip").textContent = t("tour_skip");
  talk.querySelector(".go").textContent = t(last ? "tour_go" : "tour_next");
  talk.querySelector(".skip").onclick = () => tour(TOUR.length);
  talk.querySelector(".go").onclick = () => tour(i + 1);
  document.body.append(block, talk);
}

// ---------- Wiring ----------
$("more").onclick = () => { const o = $("text").classList.toggle("open"); $("more").textContent = t(o ? "less" : "more"); };
$("peek").onclick = async () => {
  if (!cur || checked || busy || peeked) return;
  peeked = true;
  $("peek").hidden = true;
  $("peekStrip").hidden = false;
  await drawStrip(cur, $("peekStrip"));
};
$("check").onclick = check;
$("next").onclick = next;
$("finish").onclick = end;
$("again").onclick = () => start("random");
$("traps").onclick = () => start("traps");
$("all").onclick = () => start("all");
$("guide").onclick = () => tour(0);
document.addEventListener("langchange", () => {
  Sandbox.setLang(LANG);
  if (!$("end").hidden) end();
  if (!cur) return;
  drawProg();
  $("topic").textContent = t(cur.topic);
  fillPost(cur);
  if (!$("level").hidden) $("level").textContent = t(cur.level);
  document.querySelectorAll(".opt").forEach(optText);
  $("goods").textContent = cur.answer.cards ? t("cards_n", { n: cur.answer.cards }) : "";
  $("votes").textContent = cur.answer.voteup != null ? t("votes", { n: cur.answer.voteup }) : "";
  $("more").textContent = t($("text").classList.contains("open") ? "less" : "more");
  fillVerdict();
  if (checked) drawStrip(cur);
  else if (peeked) drawStrip(cur, $("peekStrip"));
  const talk = document.querySelector(".tour-talk");
  if (talk) tour(Number(talk.querySelector(".steps").textContent.split("/")[0]) - 1);
});

fetch("cases.json?v=11").then((r) => r.json()).then((d) => {
  cases = d;
  const qs = new URLSearchParams(location.search);
  const reqMode = qs.get("mode");
  const reqSeed = qs.get("seed");
  if (reqMode === "traps" || reqMode === "all") start(reqMode);
  else start("random", reqSeed);
  let seen = false;
  try { seen = localStorage.getItem("kta-tour2") === "1"; } catch {}
  if (!seen) tour(0);
}).catch(() => { $("question").textContent = t("load_err"); });
