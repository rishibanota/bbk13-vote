require("dotenv").config();
const express = require("express");
const crypto = require("crypto");
const path = require("path");
const { Pool } = require("pg");

const app = express();
const PORT = process.env.PORT || 8765;
const CONTESTANTS = ["dhanush", "asiya", "thandav", "ganavi", "yashas"];

// ---------- Config (env-overridable) ----------
const VOTES_PER_SEC_PER_IP = Number(process.env.VOTES_PER_SEC_PER_IP || 5); // allows moderate auto-clickers (~5/sec)
const VOTE_BURST_PER_IP = Number(process.env.VOTE_BURST_PER_IP || 12);      // small burst allowance for rapid taps
const VOTES_PER_MIN_PER_IP = Number(process.env.VOTES_PER_MIN_PER_IP || 300);
const REQS_PER_MIN_PER_IP = Number(process.env.REQS_PER_MIN_PER_IP || 240);
const GLOBAL_VOTES_PER_MIN = Number(process.env.GLOBAL_VOTES_PER_MIN || 20000);
const MAX_BATCH_VOTES = 10;
const FLUSH_INTERVAL_MS = 2000;
const RESULTS_CACHE_MS = 3000;
const DB_SYNC_MS = 15000;
const POW_DIFFICULTY = Number(process.env.POW_DIFFICULTY || 2); // ~256 hashes, <1ms per batch
const CHALLENGE_TTL_MS = 30_000;
const CHALLENGE_SECRET = process.env.CHALLENGE_SECRET || "change-me-" + crypto.randomBytes(16).toString("hex");
const BOT_UAS = /curl|wget|python-requests|python-urllib|urllib|go-http-client|httpie|scrapy|headlesschrome|phantomjs|playwright|puppeteer|selenium|postman|insomnia|nikto|sqlmap|masscan|zgrab|axios|node-fetch|undici/i;

// ---------- Store ----------
const pool = process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 5, connectionTimeoutMillis: 5000 })
  : null;

const memory = {
  counts: Object.fromEntries(CONTESTANTS.map(id => [id, 0])), // authoritative in-memory snapshot (DB + pending)
  pendingCounts: Object.fromEntries(CONTESTANTS.map(id => [id, 0])),
  pendingLogs: [], // aggregated audit rows: { contestantId, amount, voterToken, ipHash, uaHash }
  flushTimer: null,
  flushing: false,
  lastDbSync: 0
};

async function initDb() {
  if (!pool) { console.log("[db] no DATABASE_URL — running in local memory mode"); return; }
  await pool.query(`
    CREATE TABLE IF NOT EXISTS vote_tally (
      contestant_id TEXT PRIMARY KEY,
      votes BIGINT NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS votes_log (
      id BIGSERIAL PRIMARY KEY,
      contestant_id TEXT NOT NULL,
      voter_token TEXT NOT NULL,
      ip_hash TEXT NOT NULL,
      ua_hash TEXT NOT NULL,
      amount INT NOT NULL DEFAULT 1,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    ALTER TABLE votes_log ADD COLUMN IF NOT EXISTS amount INT NOT NULL DEFAULT 1;
    CREATE INDEX IF NOT EXISTS votes_log_created_idx ON votes_log (created_at DESC);
    CREATE INDEX IF NOT EXISTS votes_log_ip_idx ON votes_log (ip_hash, created_at DESC);
  `);
  for (const id of CONTESTANTS) {
    await pool.query("INSERT INTO vote_tally (contestant_id, votes) VALUES ($1, 0) ON CONFLICT DO NOTHING", [id]);
  }
  await syncCountsFromDb();
  console.log("[db] Neon/Postgres connected");
}

async function syncCountsFromDb() {
  if (!pool) return { ...memory.counts };
  const { rows } = await pool.query("SELECT contestant_id, votes FROM vote_tally");
  const out = Object.fromEntries(CONTESTANTS.map(id => [id, 0]));
  for (const r of rows) if (r.contestant_id in out) out[r.contestant_id] = Number(r.votes);
  for (const id of CONTESTANTS) out[id] += memory.pendingCounts[id] || 0;
  memory.counts = out;
  memory.lastDbSync = Date.now();
  return out;
}

async function getCounts(forceRefresh = false) {
  if (!pool) return { ...memory.counts };
  const now = Date.now();
  const hasPending = CONTESTANTS.some(id => memory.pendingCounts[id] > 0);
  if (forceRefresh || (!hasPending && !memory.flushing && now - memory.lastDbSync > DB_SYNC_MS) || now - memory.lastDbSync > 60_000) {
    try { await syncCountsFromDb(); } catch (e) { console.error("[db] sync error:", e.message); }
  }
  return { ...memory.counts };
}

async function flushVotes() {
  if (memory.flushing || !memory.pendingLogs.length) return;
  if (!pool) {
    memory.pendingLogs.length = 0;
    for (const id of CONTESTANTS) memory.pendingCounts[id] = 0;
    return;
  }
  memory.flushing = true;
  const logs = memory.pendingLogs.splice(0, memory.pendingLogs.length);
  const delta = Object.fromEntries(CONTESTANTS.map(id => [id, 0]));
  for (const l of logs) delta[l.contestantId] = (delta[l.contestantId] || 0) + l.amount;
  for (const id of CONTESTANTS) memory.pendingCounts[id] = Math.max(0, (memory.pendingCounts[id] || 0) - delta[id]);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const l of logs) {
      await client.query(
        "INSERT INTO votes_log (contestant_id, voter_token, ip_hash, ua_hash, amount) VALUES ($1,$2,$3,$4,$5)",
        [l.contestantId, l.voterToken, l.ipHash, l.uaHash, l.amount]
      );
    }
    for (const id of CONTESTANTS) {
      if (delta[id] > 0) {
        await client.query("UPDATE vote_tally SET votes = votes + $1 WHERE contestant_id = $2", [delta[id], id]);
      }
    }
    await client.query("COMMIT");
    memory.lastDbSync = Date.now();
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    // Re-queue failed batch so no votes are lost
    memory.pendingLogs.unshift(...logs);
    for (const id of CONTESTANTS) memory.pendingCounts[id] = (memory.pendingCounts[id] || 0) + delta[id];
    console.error("[db] flush error:", e.message);
  } finally {
    client.release();
    memory.flushing = false;
    if (memory.pendingLogs.length) scheduleFlush();
  }
}

function scheduleFlush() {
  if (memory.flushTimer) return;
  memory.flushTimer = setTimeout(async () => {
    memory.flushTimer = null;
    try { await flushVotes(); } catch {}
  }, FLUSH_INTERVAL_MS);
}

// Graceful shutdown flush so Render restarts don't drop pending votes
for (const sig of ["SIGTERM", "SIGINT"]) {
  process.on(sig, async () => {
    clearTimeout(memory.flushTimer);
    try { await flushVotes(); } catch {}
    process.exit(0);
  });
}

// ---------- Anti-bot / rate limiting ----------
const windows = new Map(); // key -> { start: number, reqs: number, votes: number }
function hit(key, now, maxReqs, voteDelta = 0) {
  let w = windows.get(key);
  if (!w || now - w.start > 60_000) { w = { start: now, reqs: 0, votes: 0 }; windows.set(key, w); }
  if (w.reqs + 1 > maxReqs) return false;
  if (voteDelta > 0 && w.votes + voteDelta > VOTES_PER_MIN_PER_IP) return false;
  w.reqs++;
  w.votes += voteDelta;
  if (windows.size > 20_000) for (const [k, v] of windows) if (now - v.start > 60_000) windows.delete(k);
  return true;
}

// Per-IP token bucket enforces smooth ~5 votes/sec (blocks super-fast auto-clickers)
const buckets = new Map(); // ip -> { tokens: number, last: number }
function takeVoteTokens(ip, count, now) {
  let b = buckets.get(ip);
  if (!b) { b = { tokens: VOTE_BURST_PER_IP, last: now }; buckets.set(ip, b); }
  const elapsedSec = Math.max(0, (now - b.last) / 1000);
  b.tokens = Math.min(VOTE_BURST_PER_IP, b.tokens + elapsedSec * VOTES_PER_SEC_PER_IP);
  b.last = now;
  if (buckets.size > 20_000) for (const [k, v] of buckets) if (now - v.last > 120_000) buckets.delete(k);
  if (b.tokens < count) return false;
  b.tokens -= count;
  return true;
}
let globalVotes = { start: Date.now(), count: 0 };

const hash = s => crypto.createHash("sha256").update(String(s)).digest("hex");
const clientIp = req => String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket.remoteAddress || "unknown";
const sign = data => crypto.createHmac("sha256", CHALLENGE_SECRET).update(data).digest("hex");
const ALLOWED_ORIGINS = new Set(
  [process.env.PUBLIC_ORIGIN, ...(process.env.ALLOWED_ORIGINS || "").split(",")]
    .map(s => (s || "").trim().replace(/\/+$/, "")).filter(Boolean)
);
const IS_PROD = process.env.NODE_ENV === "production";

function isWebsiteRequest(req, requireOrigin = true) {
  const ua = String(req.headers["user-agent"] || "");
  if (!ua || ua.length < 15 || BOT_UAS.test(ua)) return { ok: false, reason: "Automated clients are not allowed" };

  const origin = String(req.headers.origin || "").replace(/\/+$/, "");
  const referer = String(req.headers.referer || "");
  const secFetchSite = String(req.headers["sec-fetch-site"] || "");
  const secFetchMode = String(req.headers["sec-fetch-mode"] || "");
  const localOrigin = `http://localhost:${PORT}`;

  const originAllowed = origin && (origin === localOrigin || (!IS_PROD && origin === `http://127.0.0.1:${PORT}`) || ALLOWED_ORIGINS.has(origin));
  const refererAllowed = !referer || [...ALLOWED_ORIGINS, localOrigin, ...(IS_PROD ? [] : [`http://127.0.0.1:${PORT}`])].some(o => referer.startsWith(o + "/") || referer === o);

  if (IS_PROD) {
    if (requireOrigin && !originAllowed) return { ok: false, reason: "Vote directly from the website" };
    if (!refererAllowed) return { ok: false, reason: "Vote directly from the website" };
    if (requireOrigin && !referer) return { ok: false, reason: "Vote directly from the website" };
    if (secFetchMode && secFetchMode !== "cors") return { ok: false, reason: "Vote directly from the website" };
    if (secFetchSite && !["cross-site", "same-origin", "same-site"].includes(secFetchSite)) {
      return { ok: false, reason: "Vote directly from the website" };
    }
  } else {
    if (origin && !originAllowed) return { ok: false, reason: "Invalid origin" };
    if (!refererAllowed) return { ok: false, reason: "Invalid referer" };
  }
  return { ok: true, origin: origin || localOrigin };
}

function makeChallenge(req) {
  const ip = clientIp(req);
  const uaH = hash(String(req.headers["user-agent"] || "")).slice(0, 16);
  const origin = String(req.headers.origin || "").replace(/\/+$/, "");
  const nonce = crypto.randomBytes(8).toString("hex");
  const exp = Date.now() + CHALLENGE_TTL_MS;
  const payload = `${ip}|${uaH}|${origin}|${nonce}|${exp}|${POW_DIFFICULTY}`;
  return { nonce, exp, difficulty: POW_DIFFICULTY, sig: sign(payload) };
}
const usedNonces = new Set();
function verifyChallenge(ch, req) {
  if (!ch || !ch.nonce || !ch.exp || !ch.sig) return false;
  const now = Date.now();
  if (Number(ch.exp) < now || Number(ch.exp) > now + CHALLENGE_TTL_MS + 5000) return false;
  if (usedNonces.has(ch.nonce)) return false; // no replay
  const uaH = hash(String(req.headers["user-agent"] || "")).slice(0, 16);
  const origin = String(req.headers.origin || "").replace(/\/+$/, "");
  const payload = `${clientIp(req)}|${uaH}|${origin}|${ch.nonce}|${ch.exp}|${POW_DIFFICULTY}`;
  const a = Buffer.from(String(ch.sig)), b = Buffer.from(sign(payload));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  const prefix = "0".repeat(POW_DIFFICULTY);
  if (!hash(`${ch.nonce}:${ch.solution}`).startsWith(prefix)) return false;
  usedNonces.add(ch.nonce);
  if (usedNonces.size > 5000) usedNonces.clear();
  return true;
}

app.disable("x-powered-by");
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  }
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});
app.use(express.json({ limit: "1kb" }));
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Cache-Control", "no-store");
  // Session cookie (analytics + soft bot correlation, NOT a vote limit)
  if (!req.headers.cookie?.includes("bbk_sid=")) {
    const sid = crypto.randomBytes(12).toString("hex");
    res.setHeader("Set-Cookie", `bbk_sid=${sid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400${process.env.NODE_ENV === "production" ? "; Secure" : ""}`);
  }
  next();
});
app.use(express.static(__dirname, { maxAge: "5m", index: "index.html" }));

app.get("/api/challenge", (req, res) => {
  const ip = clientIp(req);
  const check = isWebsiteRequest(req, true);
  if (!check.ok) return res.status(403).json({ error: check.reason });
  if (!hit("r:" + ip, Date.now(), REQS_PER_MIN_PER_IP)) return res.status(429).json({ error: "Too many requests" });
  res.json(makeChallenge(req));
});

app.get("/api/results", async (req, res) => {
  const ip = clientIp(req);
  if (!hit("r:" + ip, Date.now(), REQS_PER_MIN_PER_IP)) return res.status(429).json({ error: "Too many requests" });
  try {
    res.setHeader("Cache-Control", `public, max-age=${Math.floor(RESULTS_CACHE_MS / 1000)}`);
    res.json({ counts: await getCounts() });
  } catch { res.status(500).json({ error: "Temporarily unavailable" }); }
});

app.post("/api/vote", async (req, res) => {
  const now = Date.now();
  const ip = clientIp(req);
  const ua = String(req.headers["user-agent"] || "");

  // Only allow votes coming directly from the website (no raw API/script voting)
  const check = isWebsiteRequest(req, true);
  if (!check.ok) return res.status(403).json({ error: check.reason });
  if (!String(req.headers["content-type"] || "").includes("application/json")) {
    return res.status(415).json({ error: "Invalid request format" });
  }
  const body = req.body || {};
  if (body.website) return res.status(400).json({ error: "Invalid submission" }); // honeypot
  if (typeof body.voterToken !== "string" || body.voterToken.length < 8 || body.voterToken.length > 80) return res.status(400).json({ error: "Invalid voter token" });

  // Parse single vote OR batched votes map: { dhanush: 5, asiya: 2 }
  let batchMap = {};
  if (body.votes && typeof body.votes === "object" && !Array.isArray(body.votes)) {
    for (const [id, n] of Object.entries(body.votes)) {
      const k = Number(n);
      if (CONTESTANTS.includes(id) && Number.isInteger(k) && k > 0) batchMap[id] = k;
    }
  } else if (CONTESTANTS.includes(body.contestantId)) {
    const n = body.count === undefined ? 1 : Number(body.count);
    if (Number.isInteger(n) && n > 0) batchMap[body.contestantId] = n;
  }
  const totalVotes = Object.values(batchMap).reduce((a, b) => a + b, 0);
  if (totalVotes < 1 || totalVotes > MAX_BATCH_VOTES) {
    return res.status(400).json({ error: `Batch must contain 1-${MAX_BATCH_VOTES} votes` });
  }

  // Smooth ~5 votes/sec token bucket + per-minute & global caps
  if (!hit("r:" + ip, now, REQS_PER_MIN_PER_IP)) return res.status(429).json({ error: "Too many requests. Slow down." });
  if (!takeVoteTokens(ip, totalVotes, now)) return res.status(429).json({ error: `Too fast — max ~${VOTES_PER_SEC_PER_IP} votes/sec` });
  if (!hit("v:" + ip, now, REQS_PER_MIN_PER_IP, totalVotes)) return res.status(429).json({ error: "Vote rate limit reached. Try again shortly." });
  if (now - globalVotes.start > 60_000) globalVotes = { start: now, count: 0 };
  if (globalVotes.count + totalVotes > GLOBAL_VOTES_PER_MIN) return res.status(429).json({ error: "Site busy. Please retry shortly." });
  globalVotes.count += totalVotes;

  if (!verifyChallenge(body.challenge, req)) return res.status(403).json({ error: "Please retry" });

  // Apply immediately in memory for instant response; flush aggregated batch to Neon every 2s
  const voterHash = hash(body.voterToken);
  const ipHash = hash(ip + (process.env.IP_SALT || ""));
  const uaHash = hash(ua);
  for (const [id, amount] of Object.entries(batchMap)) {
    memory.counts[id] = (memory.counts[id] || 0) + amount;
    memory.pendingCounts[id] = (memory.pendingCounts[id] || 0) + amount;
    memory.pendingLogs.push({ contestantId: id, amount, voterToken: voterHash, ipHash, uaHash });
  }
  scheduleFlush();
  res.json({ ok: true, accepted: totalVotes, counts: { ...memory.counts } });
});

app.get("/api/health", (req, res) => res.json({ ok: true, db: !!pool }));

initDb().then(() => app.listen(PORT, "0.0.0.0", () => console.log(`[bbk13] listening on :${PORT}`)))
  .catch(e => { console.error("[db] init failed", e.message); app.listen(PORT, "0.0.0.0"); });
