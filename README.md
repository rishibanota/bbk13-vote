# Bigg Boss Kannada 13 · Fans ka Faisla (fan vote)

Minimal leaderboard voting page with +1 votes per tap, irreversible (append-only) votes, official finalist portraits, responsive Adsterra ad slots, and anti-bot / rate limiting.

## Local run
```bash
npm install
npm start
# http://localhost:8765
```

## Fresh Neon Postgres (free)
1. Sign up with a **new** account at https://console.neon.tech/signup (email / GitHub / Google). Verify your email.
2. Create a new project → copy the connection string (`DATABASE_URL`) from the dashboard.
3. Tables (`vote_tally`, `votes_log`) are created automatically on first server start.

## Fresh free hosting (avoiding Cloudflare)
Recommended: **Render** free Web Service (https://dashboard.render.com/register, new account):
- New → Web Service → connect repo (or use Render's "Deploy from Git" after pushing this folder to a new GitHub/GitLab repo)
- Runtime: Node; Build: `npm install`; Start: `npm start`
- Environment variables: `DATABASE_URL`, `PUBLIC_ORIGIN=https://<your-service>.onrender.com`, `CHALLENGE_SECRET` (random hex), `IP_SALT` (random hex), `NODE_ENV=production`
- You get a free public URL `https://<your-service>.onrender.com`.

Alternative: **Vercel** Hobby (https://vercel.com/signup) with the same env vars (serverless adaptation needed for long-lived pg pool).

> Note: truly free custom domains (`.com`) generally aren't available; the free subdomain above is the standard free option.

## Adsterra ads
1. Sign up as a **Publisher** at https://beta.partners.adsterra.com/signup
2. Add your site, create ad units:
   - **Native Banner / 728x90 + 320x50 responsive banner** → `#ad-top`
   - **Native Banner** → `#ad-inline`
   - **Banner / Social Bar** → `#ad-bottom`
3. Paste each Adsterra `<script>` / `<div id="container-...">` snippet into the matching `.ad-slot` div in `index.html`.
4. Add Adsterra script domains to CSP if you enable CSP.

## Anti-bot / spam / DDoS protections in `server.js`
- Per-IP sliding-window rate limits: `VOTES_PER_MIN_PER_IP` (default 240 ≈ 4/sec, allows auto-clickers), `REQS_PER_MIN_PER_IP` (400), global cap `GLOBAL_VOTES_PER_MIN` (3000), plus a burst/flushes batching DB writes every 200 ms.
- Lightweight proof-of-work challenge per vote (`/api/challenge`, SHA-256, difficulty 2 ≈ 256 hashes, <1 ms in browser), signed with HMAC and single-use nonces (no replay).
- Bot User-Agent blocking, honeypot field, `Origin` check, 1 KB JSON body limit, security headers, HttpOnly SameSite session cookie.
- Append-only votes (no delete/reset endpoint) with hashed IP + UA + voter token in `votes_log` for audit.
- Note: app-level limits protect the DB and origin; volumetric network-layer DDoS needs edge/WAF protection from your host.

Tune limits in `.env` (see `.env.example`).
