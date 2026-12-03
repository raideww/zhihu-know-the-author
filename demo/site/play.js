/* global Sandbox, KTA, t, LANG */
const $ = (id) => document.getElementById(id);
const TYPES = ["普通用户", "专业人士", "商家或品牌", "疑似机构"];
// Seller and agency are both "promotional": scored as one bucket for you and for the AI.
const bucket = (x) => (x === "商家或品牌" || x === "疑似机构" ? "promo" : x);
// true: an AI "无法判断" is neither a hit nor a miss. It shows as "AI wasn't sure", and the AI's
// score counts only the rounds where it decided. false: it counts as a miss, like any wrong type.
const CANT_TELL_NEUTRAL = true;
// true = right, false = wrong, null = AI declined (only with CANT_TELL_NEUTRAL)
function aiResult(c) {
  if (!c.ai) return false;
  if (CANT_TELL_NEUTRAL && c.ai.type === "无法判断") return null;
  return bucket(c.ai.type) === bucket(c.label);
}
// Default round: cases where the answer alone misleads a reader, but the author's history does not.
// Mixed on purpose: 2 pros, 1 ordinary user, 1 seller, 1 agency, so "always seller" does not win.
const TRAPS = ["c24", "c25", "c17", "c21", "c23"];

let cases = [], queue = [], total = 0, cur = null, pick = null, checked = false, busy = false, res = null, mode = "traps";
const score = { n: 0, you: 0, ai: 0, aiN: 0 }; // aiN: rounds where the AI decided
const strips = {}; // case id -> Promise<strip data>

const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// Several cases answer the same question: keep identical questions apart.
function spread(a) {
  for (let i = 1; i < a.length; i++) {
    if (a[i].answer.question !== a[i - 1].answer.question) continue;
    const j = a.findIndex((x, k) => k > i && x.answer.question !== a[i - 1].answer.question);
    if (j > 0) [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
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
  cur = c; pick = null; checked = false; busy = false; res = null;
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
    b.className = "opt"; b.dataset.type = x; b.textContent = t(x);
    b.onclick = () => choose(x);
    return b;
  }));
  $("reveal").classList.remove("on");
  $("verdict").classList.remove("on");
  $("box").replaceChildren();
  $("strip").replaceChildren();
  $("check").disabled = false;
  $("thinking").hidden = true;
  window.scrollTo(0, 0);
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
  const youOk = bucket(pick) === bucket(c.label);
  const aiOk = aiResult(c);
  score.n++; score.you += youOk;
  if (aiOk !== null) { score.aiN++; score.ai += aiOk; }
  drawScore();
  res = { youOk, aiOk };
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
  $("why").textContent = cur.why[LANG] || cur.why.zh;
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

async function drawStrip(c) {
  let s;
  try { s = await loadStrip(c.id); } catch { return; }
  if (cur !== c) return;
  const root = $("strip");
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
  if (cur) { cur = null; Sandbox.play(null); } // drop a check still in flight
  $("game").hidden = true; $("end").hidden = false; $("guide").hidden = true;
  const key = score.n < total ? "done_partial" : mode === "traps" ? "done_traps" : "done_title";
  $("doneTitle").textContent = t(key, { n: score.n });
  $("dYou").textContent = `${score.you}/${score.n}`;
  $("dAi").textContent = `${score.ai}/${score.aiN}`;
  // Honest baseline across every case, computed from the data, not hardcoded.
  const judged = cases.filter((c) => c.ai && aiResult(c) !== null);
  const ok = judged.filter((c) => aiResult(c)).length;
  const exact = judged.filter((c) => c.ai.type === c.label).length;
  const unsure = cases.filter((c) => c.ai && aiResult(c) === null).length;
  $("dAll").textContent = t("done_ai", { ok, n: judged.length, pct: Math.round((100 * ok) / judged.length), exact }) +
    (unsure ? t("done_unsure", { u: unsure }) : "");
  window.scrollTo(0, 0);
}

function start(m) {
  mode = m;
  score.n = score.you = score.ai = score.aiN = 0; drawScore();
  const pool = m === "traps" ? TRAPS.map((id) => cases.find((c) => c.id === id)).filter(Boolean) : spread(shuffle(cases.slice()));
  queue = pool.reverse(); // pop() takes from the end
  total = queue.length;
  $("end").hidden = true; $("game").hidden = false; $("guide").hidden = false;
  next();
}

// ---------- Tour ----------
// Step 4 points at the Check button: the reveal card is shown just for that step.
const TOUR = [["answer", "tour1"], ["author", "tour2"], ["pick", "tour3"], ["reveal", "tour4"]];
function tour(i = 0) {
  document.querySelectorAll(".tour-on").forEach((e) => e.classList.remove("tour-on"));
  document.querySelectorAll(".tour-block,.tour-talk").forEach((e) => e.remove());
  if (!pick) $("reveal").classList.toggle("on", i === 3);
  try { localStorage.setItem("kta-tour", "1"); } catch {} // seen once started: a reload mid-tour does not replay it
  if (i >= TOUR.length) return;
  const [target, key] = TOUR[i];
  const el = $(target);
  el.classList.add("tour-on");
  el.scrollIntoView({ block: "start" });
  const block = document.createElement("div"); block.className = "tour-block";
  const talk = document.createElement("div"); talk.className = "tour-talk";
  const last = i === TOUR.length - 1;
  talk.innerHTML = `<img src="img/${i ? "idle" : "hello"}.webp" alt=""><div class="bubble"><div></div><div class="btns"><span><button class="skip"></button> <span class="steps">${i + 1}/${TOUR.length}</span></span><button class="go"></button></div></div>`;
  talk.querySelector(".bubble > div").textContent = t(key);
  talk.querySelector(".skip").textContent = t("tour_skip");
  talk.querySelector(".go").textContent = t(last ? "tour_go" : "tour_next");
  talk.querySelector(".skip").onclick = () => tour(TOUR.length);
  talk.querySelector(".go").onclick = () => tour(i + 1);
  document.body.append(block, talk);
  // Keep the bubble off the highlighted card: if the card reaches the bottom, talk from the top.
  const r = el.getBoundingClientRect();
  talk.classList.toggle("up", r.bottom > innerHeight - talk.offsetHeight - 24 && r.top > talk.offsetHeight + 24);
}

// ---------- Wiring ----------
$("more").onclick = () => { const o = $("text").classList.toggle("open"); $("more").textContent = t(o ? "less" : "more"); };
$("check").onclick = check;
$("next").onclick = next;
$("finish").onclick = end;
$("again").onclick = () => start("traps");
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
  document.querySelectorAll(".opt").forEach((b) => { b.textContent = t(b.dataset.type); });
  $("goods").textContent = cur.answer.cards ? t("cards_n", { n: cur.answer.cards }) : "";
  $("votes").textContent = cur.answer.voteup != null ? t("votes", { n: cur.answer.voteup }) : "";
  $("more").textContent = t($("text").classList.contains("open") ? "less" : "more");
  fillVerdict();
  if (checked) drawStrip(cur);
  const talk = document.querySelector(".tour-talk");
  if (talk) tour(Number(talk.querySelector(".steps").textContent.split("/")[0]) - 1);
});

fetch("cases.json?v=10").then((r) => r.json()).then((d) => {
  cases = d;
  start("traps");
  let seen = false;
  try { seen = localStorage.getItem("kta-tour") === "1"; } catch {}
  if (!seen) tour(0);
}).catch(() => { $("question").textContent = t("load_err"); });
