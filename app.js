const FINALISTS = [
  { id: "dhanush", name: "Dhanush Manjunath", kn: "ಧನುಷ್ ಮಂಜುನಾಥ್", photo: "assets/dhanush.webp" },
  { id: "asiya",   name: "Aasiya Firdose",    kn: "ಆಸಿಯಾ ಫಿರ್ದೋಸ್",  photo: "assets/asiya.webp"   },
  { id: "thandav", name: "Thandav Ram",       kn: "ತಾಂಡವ್ ರಾಮ್",     photo: "assets/thandav.webp" },
  { id: "ganavi",  name: "Ganavi Gowda",      kn: "ಗನವಿ ಗೌಡ",       photo: "assets/ganavi.webp"  },
  { id: "yashas",  name: "Yashas Krishna",    kn: "ಯಶಸ್ ಕೃಷ್ಣ",      photo: "assets/yashas.webp"  }
];

const DELAY = 120; // small, barely noticeable settle
const API_BASE = window.BBK_API_BASE || ""; // set to your deployed backend URL on Blogger
const VOTER_KEY = "bbk13-voter-id";
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : "v-" + Date.now() + "-" + Math.random().toString(36).slice(2));
let voterToken = (() => { try { return localStorage.getItem(VOTER_KEY) || (localStorage.setItem(VOTER_KEY, uuid()), localStorage.getItem(VOTER_KEY)); } catch { return uuid(); } })();

let counts = Object.fromEntries(FINALISTS.map(f => [f.id, 0]));
let myVotes = {}; // this browser's votes per contestant (display only; all votes are final)
let apiOnline = false;
let busy = false;
let queued = [];

async function sha256Hex(str) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}

async function getChallenge() {
  const res = await fetch(API_BASE + "/api/challenge", { cache: "no-store" });
  if (!res.ok) throw new Error("challenge");
  return await res.json();
}

async function solve(ch) {
  const prefix = "0".repeat(ch.difficulty);
  for (let i = 0; i < 200_000; i++) {
    const solution = String(i);
    if ((await sha256Hex(`${ch.nonce}:${solution}`)).startsWith(prefix)) return { ...ch, solution };
  }
  throw new Error("pow");
}

async function load() {
  try {
    const res = await fetch(API_BASE + "/api/results", { cache: "no-store" });
    if (!res.ok) throw new Error("api");
    const data = await res.json();
    counts = data.counts || counts;
    apiOnline = true;
  } catch {
    apiOnline = false;
    try { myVotes = JSON.parse(localStorage.getItem("bbk13-my-votes") || "{}"); } catch {}
    counts = Object.fromEntries(FINALISTS.map(f => [f.id, myVotes[f.id] || 0]));
  }
  render();
}

function view() {
  return FINALISTS
    .map((f, idx) => ({ ...f, idx, votes: counts[f.id] || 0 }))
    .sort((a, b) => b.votes - a.votes || a.idx - b.idx);
}

const prevRanks = new Map();

function ensureRow(board, f) {
  let el = board.querySelector(`[data-row-id="${f.id}"]`);
  if (el) return el;
  el = document.createElement("div");
  el.className = "row";
  el.dataset.rowId = f.id;
  el.innerHTML = `
    <div class="rank"></div>
    <img src="${f.photo}" alt="${f.name}" />
    <div class="info">
      <div class="name">${f.name} <span class="kn">${f.kn}</span> <span class="pill" hidden></span></div>
      <div class="votes"><b>0</b> votes</div>
    </div>
    <button type="button" class="vote" data-id="${f.id}">Vote +1</button>`;
  board.appendChild(el);
  return el;
}

function render() {
  const board = document.getElementById("board");
  const rows = view();
  const total = rows.reduce((s, r) => s + r.votes, 0);
  const mine = Object.values(myVotes).reduce((a, b) => a + b, 0);

  // FLIP (First): capture current row Y positions before reordering
  const firstTop = new Map();
  for (const el of board.children) {
    if (el.dataset.rowId) firstTop.set(el.dataset.rowId, el.getBoundingClientRect().top);
  }

  const moved = [];
  rows.forEach((f, i) => {
    const n = myVotes[f.id] || 0;
    const el = ensureRow(board, f);
    const oldRank = prevRanks.has(f.id) ? prevRanks.get(f.id) : i;
    prevRanks.set(f.id, i);

    el.className = `row${i === 0 ? " leader" : ""}${n ? " yours" : ""}${i < oldRank ? " moved-up" : ""}`;
    el.querySelector(".rank").textContent = `#${i + 1}`;
    const pill = el.querySelector(".pill");
    if (n) { pill.hidden = false; pill.textContent = `+${n} yours`; }
    else { pill.hidden = true; }
    el.querySelector(".votes").innerHTML = `<b>${f.votes}</b> vote${f.votes === 1 ? "" : "s"}${total ? ` · ${(f.votes / total * 100).toFixed(1)}%` : ""}`;
    const btn = el.querySelector(".vote");
    btn.classList.remove("tap");

    board.appendChild(el); // reorders live DOM node sorted by votes descending
    if (i < oldRank) moved.push(el);
  });

  // FLIP (Last / Invert / Play): smoothly slide rows to their new rank
  if (firstTop.size) {
    const toAnimate = [];
    for (const el of board.children) {
      const prev = firstTop.get(el.dataset.rowId);
      if (prev === undefined) continue;
      const dy = prev - el.getBoundingClientRect().top;
      if (Math.abs(dy) > 1) {
        el.style.transition = "none";
        el.style.transform = `translateY(${dy}px)`;
        toAnimate.push(el);
      }
    }
    if (toAnimate.length) {
      void board.offsetHeight; // force reflow so starting transform applies
      requestAnimationFrame(() => {
        for (const el of toAnimate) {
          el.style.transition = "transform 340ms cubic-bezier(.22, 1, .36, 1), background .25s ease";
          el.style.transform = "translateY(0)";
        }
        setTimeout(() => {
          for (const el of toAnimate) { el.style.transition = ""; el.style.transform = ""; }
          for (const el of moved) el.classList.remove("moved-up");
        }, 420);
      });
    } else if (moved.length) {
      setTimeout(() => { for (const el of moved) el.classList.remove("moved-up"); }, 420);
    }
  }

  document.getElementById("summary").textContent = mine
    ? `${mine} vote${mine === 1 ? "" : "s"} cast · ${rows[0].name} leads with ${rows[0].votes}`
    : "Tap any contestant to push them to #1 · every vote is final";
}

let t;
function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(t);
  t = setTimeout(() => el.classList.remove("show"), 2000);
}

async function flush() {
  if (busy) return;
  busy = true;
  const batch = queued.splice(0, queued.length);
  const touches = new Set(batch);
  document.querySelectorAll(".vote").forEach(b => { if (touches.has(b.dataset.id)) b.classList.add("tap"); });
  await new Promise(r => setTimeout(r, DELAY));

  try {
    if (apiOnline) {
      for (const id of batch) {
        const ch = await solve(await getChallenge());
        const res = await fetch(API_BASE + "/api/vote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contestantId: id, voterToken, challenge: ch, website: "" })
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          toast(err.error || "Vote throttled — slow down a little");
          break;
        }
        const data = await res.json();
        counts = data.counts || counts;
        myVotes[id] = (myVotes[id] || 0) + 1;
      }
    } else {
      for (const id of batch) {
        counts[id] = (counts[id] || 0) + 1;
        myVotes[id] = (myVotes[id] || 0) + 1;
      }
    }
    try { localStorage.setItem("bbk13-my-votes", JSON.stringify(myVotes)); } catch {}
    if (batch.length) {
      const f = FINALISTS.find(x => x.id === batch[batch.length - 1]);
      toast(`${f.name} +${batch.length} · ${view()[0].name} leads`);
    }
  } catch {
    toast("Network error — please try again");
  } finally {
    busy = false;
    render();
    if (queued.length) flush();
  }
}

document.getElementById("board").addEventListener("click", e => {
  const btn = e.target.closest("[data-id]");
  if (!btn) return;
  queued.push(btn.dataset.id);
  flush();
});

load();

// Keep the leaderboard live as other fans vote (pauses in background tabs)
setInterval(() => {
  if (apiOnline && !busy && !queued.length && document.visibilityState === "visible") load();
}, 10_000);
