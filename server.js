require("dotenv").config();
const express = require("express");
const crypto = require("crypto");
const path = require("path");
const { Pool } = require("pg");

const app = express();
const PORT = process.env.PORT || 8765;
const CONTESTANTS = ["dhanush", "asiya", "thandav", "ganavi", "yashas"];

// ---------- Config (env-overridable) ----------
const VOTES_PER_MIN_PER_IP = Number(process.env.VOTES_PER_MIN_PER_IP || 240); // allows auto-clickers at ~4/sec
const REQS_PER_MIN_PER_IP = Number(process.env.REQS_PER_MIN_PER_IP || 400);
const GLOBAL_VOTES_PER_MIN = Number(process.env.GLOBAL_VOTES_PER_MIN || 3000);
const POW_DIFFICULTY = Number(process.env.POW_DIFFICULTY || 2); // ~256 hashes, <1ms in browser
const CHALLENGE_SECRET = process.env.CHALLENGE_SECRET || "change-me-" + crypto.randomBytes(16).toString("hex");
const BOT_UAS = /curl|wget|python-requests|urllib|go-http-client|httpie|scrapy|headlesschrome|phantomjs|nikto|sqlmap|masscan|zgrab/i;

// ---------- Store ----------
const pool = process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 5, connectionTimeoutMillis: 5000 })
  : null;

const memory = {
  counts: Object.fromEntries(CONTESTANTS.map(id => [id, 0])),
  pending: [],
  flushTimer: null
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
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS votes_log_created_idx ON votes_log (created_at DESC);
    CREATE INDEX IF NOT EXISTS votes_log_ip_idx ON votes_log (ip_hash, created_at DESC);
  `);
  for (const id of CONTESTANTS) {
    await pool.query("INSERT INTO vote_tally (contestant_id, votes) VALUES ($1, 0) ON CONFLICT DO NOTHING", [id]);
  }
  console.log("[db] Neon/Postgres connected");
}

async function getCounts() {
  if (!pool) return { ...memory.counts };
  const { rows } = await pool.query("SELECT contestant_id, votes FROM vote_tally");
  const out = Object.fromEntries(CONTESTANTS.map(id => [id, 0]));
  for (const r of rows) if (r.contestant_id in out) out[r.contestant_id] = Number(r.votes);
  return out;
}

async function flushVotes() {
  if (!memory.pending.length) return;
  const batch = memory.pending.splice(0, memory.pending.length);
  if (!pool) {
    for (const v of batch) memory.counts[v.contestantId] = (memory.counts[v.contestantId] || 0) + 1;
    return;
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const byId = {};
    for (const v of batch) {
      byId[v.contestantId] = (byId[v.contestantId] || 0) + 1;
      await client.query(
        "INSERT INTO votes_log (contestant_id, voter_token, ip_hash, ua_hash) VALUES ($1,$2,$3,$4)",
        [v.contestantId, v.voterToken, v.ipHash, v.uaHash]
      );
    }
    for (const [id, n] of Object.entries(byId)) {
      await client.query("UPDATE vote_tally SET votes = votes + $1 WHERE contestant_id = $2", [n, id]);
    }
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    console.error("[db] flush error:", e.message);
  } finally {
    client.release();
  }
}

function scheduleFlush() {
  if (memory.flushTimer) return;
  memory.flushTimer = setTimeout(async () => {
    memory.flushTimer = null;
    try { await flushVotes(); } catch {}
  }, 200);
}

// ---------- Anti-bot / rate limiting ----------
const windows = new Map(); // key -> { times: number[], votes: number }
function hit(key, now, max, kind) {
  let w = windows.get(key);
  if (!w || now - w.start > 60_000) { w = { start: now, reqs: 0, votes: 0 }; windows.set(key, w); }
  w.reqs++;
  if (kind === "vote") w.votes++;
  if (windows.size > 20_000) for (const [k, v] of windows) if (now - v.start > 60_000) windows.delete(k);
  return w.reqs <= max && (kind !== "vote" || w.votes <= VOTES_PER_MIN_PER_IP);
}
let globalVotes = { start: Date.now(), count: 0 };

const hash = s => crypto.createHash("sha256").update(String(s)).digest("hex");
const clientIp = req => String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket.remoteAddress || "unknown";
const sign = data => crypto.createHmac("sha256", CHALLENGE_SECRET).update(data).digest("hex");

function makeChallenge(req) {
  const ip = clientIp(req);
  const nonce = crypto.randomBytes(8).toString("hex");
  const exp = Date.now() + 60_000;
  const payload = `${ip}|${nonce}|${exp}|${POW_DIFFICULTY}`;
  return { nonce, exp, difficulty: POW_DIFFICULTY, sig: sign(payload) };
}
const usedNonces = new Set();
function verifyChallenge(ch, req) {
  if (!ch || !ch.nonce || !ch.exp || !ch.sig) return false;
  if (Number(ch.exp) < Date.now() || Number(ch.exp) > Date.now() + 120_000) return false;
  if (usedNonces.has(ch.nonce)) return false; // no replay
  const payload = `${clientIp(req)}|${ch.nonce}|${ch.exp}|${POW_DIFFICULTY}`;
  const a = Buffer.from(String(ch.sig)), b = Buffer.from(sign(payload));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  const prefix = "0".repeat(POW_DIFFICULTY);
  if (!hash(`${ch.nonce}:${ch.solution}`).startsWith(prefix)) return false;
  usedNonces.add(ch.nonce);
  if (usedNonces.size > 5000) usedNonces.clear();
  return true;
}

const ALLOWED_ORIGINS = new Set(
  [process.env.PUBLIC_ORIGIN, ...(process.env.ALLOWED_ORIGINS || "").split(",")]
    .map(s => (s || "").trim()).filter(Boolean)
);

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
  if (!hit("r:" + ip, Date.now(), REQS_PER_MIN_PER_IP, "req")) return res.status(429).json({ error: "Too many requests" });
  res.json(makeChallenge(req));
});

app.get("/api/results", async (req, res) => {
  const ip = clientIp(req);
  if (!hit("r:" + ip, Date.now(), REQS_PER_MIN_PER_IP, "req")) return res.status(429).json({ error: "Too many requests" });
  try { res.json({ counts: await getCounts() }); }
  catch { res.status(500).json({ error: "Temporarily unavailable" }); }
});

app.post("/api/vote", async (req, res) => {
  const now = Date.now();
  const ip = clientIp(req);
  const ua = String(req.headers["user-agent"] || "");

  // request & vote rate limits
  if (!hit("r:" + ip, now, REQS_PER_MIN_PER_IP, "req")) return res.status(429).json({ error: "Too many requests. Slow down." });
  if (!hit("v:" + ip, now, VOTES_PER_MIN_PER_IP, "vote")) return res.status(429).json({ error: "Vote rate limit reached. Try again shortly." });
  if (now - globalVotes.start > 60_000) globalVotes = { start: now, count: 0 };
  if (++globalVotes.count > GLOBAL_VOTES_PER_MIN) return res.status(429).json({ error: "Site busy. Please retry shortly." });

  // basic bot checks
  if (BOT_UAS.test(ua)) return res.status(403).json({ error: "Automated clients are not allowed" });
  const body = req.body || {};
  if (body.website) return res.status(400).json({ error: "Invalid submission" }); // honeypot
  if (!CONTESTANTS.includes(body.contestantId)) return res.status(400).json({ error: "Invalid contestant" });
  if (typeof body.voterToken !== "string" || body.voterToken.length < 8 || body.voterToken.length > 80) return res.status(400).json({ error: "Invalid voter token" });
  const origin = req.headers.origin;
  const localOrigin = `http://localhost:${PORT}`;
  if (origin && origin !== localOrigin && !ALLOWED_ORIGINS.has(origin)) {
    return res.status(403).json({ error: "Invalid origin" });
  }
  if (!verifyChallenge(body.challenge, req)) return res.status(403).json({ error: "Please retry" });

  memory.pending.push({
    contestantId: body.contestantId,
    voterToken: hash(body.voterToken),
    ipHash: hash(ip + (process.env.IP_SALT || "")),
    uaHash: hash(ua)
  });
  scheduleFlush();
  await flushVotes(); // immediate consistency so the tally updates right away
  res.json({ ok: true, counts: await getCounts() });
});

app.get("/api/health", (req, res) => res.json({ ok: true, db: !!pool }));

initDb().then(() => app.listen(PORT, "0.0.0.0", () => console.log(`[bbk13] listening on :${PORT}`)))
  .catch(e => { console.error("[db] init failed", e.message); app.listen(PORT, "0.0.0.0"); });
