/* global Sandbox, t, LANG */
const $ = (id) => document.getElementById(id);
const TYPES = ["普通用户", "专业人士", "商家或品牌", "疑似机构"];
// Seller and agency are both "promotional": scored as one bucket for you and for the AI.
const bucket = (x) => (x === "商家或品牌" || x === "疑似机构" ? "promo" : x);

let cases = [], queue = [], cur = null, pick = null, checked = false, res = null;
const score = { n: 0, you: 0, ai: 0 };

const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

function drawScore() {
  $("sYou").textContent = `${score.you}/${score.n}`;
  $("sAi").textContent = `${score.ai}/${score.n}`;
}

function show(c) {
  cur = c; pick = null; checked = false; res = null;
  Sandbox.play(c);
  $("topic").textContent = t(c.topic);
  $("level").hidden = true;
  $("question").textContent = c.answer.question;
  $("ava").textContent = c.author.name.slice(-1);
  $("aname").textContent = c.author.name;
  $("abadge").textContent = c.author.badge || "";
  $("ahead").textContent = c.author.headline || "";
  $("text").textContent = c.answer.text;
  $("text").classList.remove("open");
  $("more").hidden = c.answer.text.length < 260;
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
  $("check").disabled = false;
  window.scrollTo(0, 0);
}

function choose(x) {
  if (pick) return;
  pick = x;
  document.querySelectorAll(".opt").forEach((b) => { b.disabled = true; b.classList.toggle("chosen", b.dataset.type === x); });
  $("reveal").classList.add("on");
  $("reveal").scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function check() {
  if (checked) return;
  checked = true;
  $("check").disabled = true;
  $("thinking").hidden = false;
  await Sandbox.analyze(cur, $("box"));
  $("thinking").hidden = true;
  const youOk = bucket(pick) === bucket(cur.label);
  const aiOk = !!cur.ai && bucket(cur.ai.type) === bucket(cur.label);
  score.n++; score.you += youOk; score.ai += aiOk;
  drawScore();
  res = { youOk, aiOk };
  document.querySelectorAll(".opt").forEach((b) => b.classList.toggle("truth", b.dataset.type === cur.label));
  $("level").textContent = t(cur.level);
  $("level").className = `chip ${cur.level}`;
  $("level").hidden = false;
  fillVerdict();
  $("verdict").classList.add("on");
}

function fillVerdict() {
  if (!cur || !res) return;
  $("vrow").replaceChildren(tag(res.youOk, res.youOk ? "you_right" : "you_wrong"), tag(res.aiOk, res.aiOk ? "ai_right" : "ai_wrong"));
  $("truth").textContent = t(cur.label);
  $("why").textContent = cur.why[LANG] || cur.why.zh;
}

function tag(ok, key) {
  const s = document.createElement("span");
  s.className = `tag ${ok ? "ok" : "bad"}`; s.textContent = t(key);
  return s;
}

function next() {
  if (!queue.length) return end();
  show(queue.pop());
}

function end() {
  $("game").hidden = true; $("end").hidden = false;
  $("doneTitle").textContent = t("done_title", { n: score.n });
  $("dYou").textContent = `${score.you}/${score.n}`;
  $("dAi").textContent = `${score.ai}/${score.n}`;
}

function restart() {
  score.n = score.you = score.ai = 0; drawScore();
  queue = shuffle(cases.slice());
  $("end").hidden = true; $("game").hidden = false;
  next();
}

// ---------- Tour ----------
const TOUR = [["answer", "tour1"], ["author", "tour2"], ["pick", "tour3"], ["pick", "tour4"]];
function tour(i = 0) {
  document.querySelectorAll(".tour-on").forEach((e) => e.classList.remove("tour-on"));
  document.querySelectorAll(".tour-block,.tour-talk").forEach((e) => e.remove());
  if (i >= TOUR.length) { try { localStorage.setItem("kta-tour", "1"); } catch {} return; }
  const [target, key] = TOUR[i];
  const el = $(target);
  el.classList.add("tour-on");
  el.scrollIntoView({ block: "center" });
  const block = document.createElement("div"); block.className = "tour-block";
  const talk = document.createElement("div"); talk.className = "tour-talk";
  const last = i === TOUR.length - 1;
  talk.innerHTML = `<img src="img/${i ? "idle" : "hello"}.webp" alt="刘看山"><div class="bubble"><div></div><div class="btns"><span><button class="skip"></button> <span class="steps">${i + 1}/${TOUR.length}</span></span><button class="go"></button></div></div>`;
  talk.querySelector(".bubble > div").textContent = t(key);
  talk.querySelector(".skip").textContent = t("tour_skip");
  talk.querySelector(".go").textContent = t(last ? "tour_go" : "tour_next");
  talk.querySelector(".skip").onclick = () => tour(TOUR.length);
  talk.querySelector(".go").onclick = () => tour(i + 1);
  document.body.append(block, talk);
}

// ---------- Wiring ----------
$("more").onclick = () => { const o = $("text").classList.toggle("open"); $("more").textContent = t(o ? "less" : "more"); };
$("check").onclick = check;
$("next").onclick = next;
$("again").onclick = restart;
$("guide").onclick = () => tour(0);
document.addEventListener("langchange", () => {
  if (!cur) return;
  $("topic").textContent = t(cur.topic);
  if (!$("level").hidden) $("level").textContent = t(cur.level);
  document.querySelectorAll(".opt").forEach((b) => { b.textContent = t(b.dataset.type); });
  $("goods").textContent = cur.answer.cards ? t("cards_n", { n: cur.answer.cards }) : "";
  $("votes").textContent = cur.answer.voteup != null ? t("votes", { n: cur.answer.voteup }) : "";
  $("more").textContent = t($("text").classList.contains("open") ? "less" : "more");
  fillVerdict();
  if (!$("end").hidden) end();
  const talk = document.querySelector(".tour-talk");
  if (talk) tour(Number(talk.querySelector(".steps").textContent.split("/")[0]) - 1);
});

fetch("cases.json").then((r) => r.json()).then((d) => {
  cases = d;
  restart();
  let seen = false;
  try { seen = localStorage.getItem("kta-tour") === "1"; } catch {}
  if (!seen) tour(0);
}).catch(() => { $("question").textContent = t("load_err"); });
