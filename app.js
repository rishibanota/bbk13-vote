const FINALISTS = [
  { id: "dhanush", name: "Dhanush Manjunath", kn: "ಧನುಷ್ ಮಂಜುನಾಥ್", photo: "assets/dhanush.webp" },
  { id: "asiya",   name: "Aasiya Firdose",    kn: "ಆಸಿಯಾ ಫಿರ್ದೋಸ್",  photo: "assets/asiya.webp"   },
  { id: "thandav", name: "Thandav Ram",       kn: "ತಾಂಡವ್ ರಾಮ್",     photo: "assets/thandav.webp" },
  { id: "ganavi",  name: "Ganavi Gowda",      kn: "ಗನವಿ ಗೌಡ",       photo: "assets/ganavi.webp"  },
  { id: "yashas",  name: "Yashas Krishna",    kn: "ಯಶಸ್ ಕೃಷ್ಣ",      photo: "assets/yashas.webp"  }
];

const FLUSH_DEBOUNCE_MS = 750; // batches rapid/auto-clicks smoothly (~5/sec max on server)
const MAX_BATCH = 10;          // matches server MAX_BATCH_VOTES
const POLL_MS = 20_000;        // light polling to preserve free-tier limits
const API_BASE = window.BBK_API_BASE || "";
const VOTER_KEY = "bbk13-voter-id";
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : "v-" + Date.now() + "-" + Math.random().toString(36).slice(2));
let voterToken = (() => { try { return localStorage.getItem(VOTER_KEY) || (localStorage.setItem(VOTER_KEY, uuid()), localStorage.getItem(VOTER_KEY)); } catch { return uuid(); } })();

let serverCounts = Object.fromEntries(FINALISTS.map(f => [f.id, 0]));
let pendingDelta = Object.fromEntries(FINALISTS.map(f => [f.id, 0]));
let inFlightDelta = Object.fromEntries(FINALISTS.map(f => [f.id, 0]));
let myVotes = (() => { try { return JSON.parse(localStorage.getItem("bbk13-my-votes") || "{}"); } catch { return {}; } })();

let apiOnline = false;
let flushing = false;
let flushTimer = null;
let saveTimer = null;
let nextChallenge = null;
let lastOrder = "";
const prevRanks = new Map();
const rowEls = new Map();

function displayCount(id) {
  return (serverCounts[id] || 0) + (pendingDelta[id] || 0) + (inFlightDelta[id] || 0);
}
function totalPending() {
  return FINALISTS.reduce((s, f) => s + (pendingDelta[f.id] || 0), 0);
}

async function sha256Hex(str) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}

async function getChallenge() {
  if (nextChallenge && nextChallenge.exp - Date.now() > 8000) {
    const ch = nextChallenge;
    nextChallenge = null;
    return ch;
  }
  const res = await fetch(API_BASE + "/api/challenge", { cache: "no-store" });
  if (!res.ok) throw new Error("challenge");
  return await res.json();
}

function prefetchChallenge() {
  if (!apiOnline || nextChallenge) return;
  fetch(API_BASE + "/api/challenge", { cache: "no-store" })
    .then(r => (r.ok ? r.json() : null))
    .then(ch => { if (ch) nextChallenge = ch; })
    .catch(() => {});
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
    const res = await fetch(API_BASE + "/api/results");
    if (!res.ok) throw new Error("api");
    const data = await res.json();
    serverCounts = data.counts || serverCounts;
    apiOnline = true;
    prefetchChallenge();
  } catch {
    apiOnline = false;
    serverCounts = Object.fromEntries(FINALISTS.map(f => [f.id, myVotes[f.id] || 0]));
  }
  render(true);
}

function view() {
  return FINALISTS
    .map((f, idx) => ({ ...f, idx, votes: displayCount(f.id) }))
    .sort((a, b) => b.votes - a.votes || a.idx - b.idx);
}

function ensureRow(board, f) {
  let refs = rowEls.get(f.id);
  if (refs) return refs;
  const el = document.createElement("div");
  el.className = "row";
  el.dataset.rowId = f.id;
  el.innerHTML = `
    <div class="rank"></div>
    <img src="${f.photo}" alt="${f.name}" loading="lazy" decoding="async" />
    <div class="info">
      <div class="name">${f.name} <span class="kn">${f.kn}</span> <span class="pill" hidden></span></div>
      <div class="votes"><b>0</b> votes</div>
    </div>
    <button type="button" class="vote" data-id="${f.id}">Vote +1</button>`;
  board.appendChild(el);
  refs = {
    el,
    rank: el.querySelector(".rank"),
    pill: el.querySelector(".pill"),
    votes: el.querySelector(".votes"),
    btn: el.querySelector(".vote")
  };
  rowEls.set(f.id, refs);
  return refs;
}

function render(allowAnimate) {
  const board = document.getElementById("board");
  const rows = view();
  const total = rows.reduce((s, r) => s + r.votes, 0);
  const mine = Object.values(myVotes).reduce((a, b) => a + b, 0);
  const orderKey = rows.map(r => r.id).join(",");
  const orderChanged = lastOrder !== "" && orderKey !== lastOrder;

  // Skip layout reads/reflows completely when order hasn't changed (60fps auto-click!)
  let firstTop = null;
  if (allowAnimate && orderChanged) {
    firstTop = new Map();
    for (const r of rows) {
      const refs = rowEls.get(r.id);
      if (refs) firstTop.set(r.id, refs.el.getBoundingClientRect().top);
    }
  }

  const moved = [];
  rows.forEach((f, i) => {
    const n = myVotes[f.id] || 0;
    const refs = ensureRow(board, f);
    const oldRank = prevRanks.has(f.id) ? prevRanks.get(f.id) : i;
    prevRanks.set(f.id, i);

    const movedUp = orderChanged && i < oldRank;
    refs.el.className = `row${i === 0 ? " leader" : ""}${n ? " yours" : ""}${movedUp ? " moved-up" : ""}`;
    refs.rank.textContent = `#${i + 1}`;
    if (n) { refs.pill.hidden = false; refs.pill.textContent = `+${n} yours`; }
    else { refs.pill.hidden = true; }
    refs.votes.innerHTML = `<b>${f.votes}</b> vote${f.votes === 1 ? "" : "s"}${total ? ` · ${(f.votes / total * 100).toFixed(1)}%` : ""}`;

    if (orderChanged || lastOrder === "") board.appendChild(refs.el);
    if (movedUp) moved.push(refs.el);
  });
  lastOrder = orderKey;

  if (firstTop && firstTop.size) {
    const toAnimate = [];
    for (const r of rows) {
      const prev = firstTop.get(r.id);
      const refs = rowEls.get(r.id);
      if (prev === undefined || !refs) continue;
      const dy = prev - refs.el.getBoundingClientRect().top;
      if (Math.abs(dy) > 1) {
        refs.el.style.transition = "none";
        refs.el.style.transform = `translateY(${dy}px)`;
        toAnimate.push(refs.el);
      }
    }
    if (toAnimate.length) {
      void board.offsetHeight;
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
  t = setTimeout(() => el.classList.remove("show"), 1800);
}

function persistMyVotes() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try { localStorage.setItem("bbk13-my-votes", JSON.stringify(myVotes)); } catch {}
  }, 500);
}

function scheduleFlush(immediate = false) {
  if (immediate || totalPending() >= MAX_BATCH) {
    clearTimeout(flushTimer);
    flushTimer = null;
    flush();
    return;
  }
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flush();
  }, FLUSH_DEBOUNCE_MS);
}

async function flush() {
  if (flushing || !totalPending()) return;
  flushing = true;

  // Move pending taps into inFlightDelta (capped at MAX_BATCH per request)
  const batch = {};
  let batchTotal = 0;
  let lastId = null;
  for (const f of FINALISTS) {
    const avail = pendingDelta[f.id] || 0;
    if (!avail) continue;
    const take = Math.min(avail, MAX_BATCH - batchTotal);
    if (take <= 0) break;
    batch[f.id] = take;
    pendingDelta[f.id] -= take;
    inFlightDelta[f.id] += take;
    batchTotal += take;
    lastId = f.id;
  }

  try {
    if (apiOnline) {
      const ch = await solve(await getChallenge());
      const res = await fetch(API_BASE + "/api/vote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ votes: batch, voterToken, challenge: ch, website: "" })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        // Roll back rejected batch
        for (const [id, n] of Object.entries(batch)) {
          myVotes[id] = Math.max(0, (myVotes[id] || 0) - n);
        }
        toast(err.error || "Slow down a little — try again");
        if (res.status === 429) {
          nextChallenge = null;
          rateLimitedUntil = Date.now() + 1500;
        }
        return;
      }
      const data = await res.json();
      if (data.counts) serverCounts = data.counts;
      prefetchChallenge();
    } else {
      for (const [id, n] of Object.entries(batch)) serverCounts[id] = (serverCounts[id] || 0) + n;
    }
    if (lastId) {
      const f = FINALISTS.find(x => x.id === lastId);
      toast(`${f.name} +${batchTotal} · ${view()[0].name} leads`);
    }
  } catch {
    // Keep optimistic count intact? Re-queue so a brief blip doesn't drop votes
    for (const [id, n] of Object.entries(batch)) pendingDelta[id] += n;
    toast("Network blip — retrying votes");
  } finally {
    for (const [id, n] of Object.entries(batch)) inFlightDelta[id] = Math.max(0, inFlightDelta[id] - n);
    flushing = false;
    persistMyVotes();
    render(true);
    if (totalPending()) scheduleFlush(totalPending() >= MAX_BATCH);
  }
}

const MIN_CLICK_GAP_MS = 180; // allows ~5 votes/sec auto-clickers, ignores crazy 100/sec spam
let lastTapAt = 0;
let rateLimitedUntil = 0;

document.getElementById("board").addEventListener("click", e => {
  const btn = e.target.closest("[data-id]");
  if (!btn) return;
  const now = Date.now();
  if (now < rateLimitedUntil) return;
  if (now - lastTapAt < MIN_CLICK_GAP_MS) {
    return; // smoothly cap local auto-clicker speed without lag or 429 storms
  }
  lastTapAt = now;
  const id = btn.dataset.id;
  pendingDelta[id] = (pendingDelta[id] || 0) + 1;
  myVotes[id] = (myVotes[id] || 0) + 1;

  // Instant 0ms visual feedback without layout thrashing
  btn.classList.add("tap");
  setTimeout(() => btn.classList.remove("tap"), 90);
  render(true);
  persistMyVotes();
  scheduleFlush();
});

// Flush any queued taps when user leaves/switches tab
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden" && totalPending()) scheduleFlush(true);
});

load();
setInterval(() => {
  if (apiOnline && !flushing && !totalPending() && document.visibilityState === "visible") load();
}, POLL_MS);
