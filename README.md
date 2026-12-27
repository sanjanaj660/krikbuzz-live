# Krikbuzz Live

A live cricket match app: ball-by-ball scores pushed over WebSocket, over-by-over predictions with a leaderboard, live chat with moderation, AI commentary, and an "Ask the match" question box (typed or by voice).

**Live app:** https://krikbuzz-live-kuat.onrender.com
(Free hosting: the first load after a long idle can take about a minute. A monitor pings `/api/health` every 5 minutes to keep it awake.)

**Demo accounts**
- Admin: `admin@krikbuzz.com` / `Admin__12345` (demo-only credentials)
- Fan: sign up in the Account tab (role is never accepted from the signup request)

## What it does
| Feature | Details |
|---|---|
| Live scoreboard | Ball-by-ball over WebSocket; score, wickets, overs, run rate; current over shown including wides and no-balls |
| Reconnect | Client reconnects with the last `seq` it saw and the server replays only what it missed |
| Predictions | Pick `0-5`, `6-10` or `11+` runs for an upcoming over; locked once the over starts; 10 points exact, 3 adjacent |
| Leaderboard | Points summed across match cycles, pushed live |
| Chat | Login required, 5 messages per 10 s per user, 300-char cap, moderation (blocklist, then LLM) |
| AI commentary | Generated for notable balls (wickets, fours, sixes, no-balls) when someone is watching; otherwise a labelled template line |
| Ask the match | Stats computed in code; the LLM only phrases them; answers containing numbers not in the stats are rejected |
| Roles | Admin can trigger `POST /simulate`; fans get 403 |

## Tech stack
React (Vite) · Node.js + Express 5 · MongoDB Atlas (Mongoose) · `ws` WebSocket server · Groq (OpenAI-compatible API) for LLM calls · hosted on Render.

## Run locally
```bash
# 1. server
cd server
npm install
# create server/.env (never commit it):
#   MONGO_URI=...            MongoDB connection string
#   JWT_SECRET=...           long random string
#   ADMIN_EMAIL=...          seeded admin account
#   ADMIN_PASSWORD=...
#   LLM_PROVIDER=groq        (optional; without a key, commentary falls back to templates)
#   GROQ_API_KEY=...
#   LLM_MODELS=openai/gpt-oss-20b,openai/gpt-oss-120b,qwen/qwen3.8-27b
#   LLM_COMMENTARY_PER_MIN=2
#   LLM_COMMENTARY_PER_DAY=25
npm start            # API + WebSocket on :5000

# 2. client (dev server with proxy to :5000)
cd ../client
npm install
npm run dev          # http://localhost:5173
```
Production: `npm --prefix client run build` creates `client/dist`, which the Express server serves.

## API (short)
- `POST /api/auth/signup`, `POST /api/auth/login`
- `GET /api/health`, `GET /api/matches`, `GET /api/matches/:id/balls?since=N`
- `POST /api/matches/:id/simulate` (admin)
- `POST /api/matches/:id/predictions`, `GET /api/matches/:id/leaderboard`
- `GET|POST /api/matches/:id/chat`, `POST /api/matches/:id/ask`
- WebSocket: `/ws?matchId=demo&since=N`; message types `ball`, `commentary`, `chat`, `leaderboard`, `innings_end`, `reset`

## Tests and checks
- `cd server && npm test`: 10 unit tests (scoreboard maths, predictions and scoring, moderation, rate limit, answer grounding)
- `node scripts/loadtest.js <base-url> 50 60`: 50 concurrent WebSocket clients for 60 s against the live deployment; every ball reached every client (29/29)
- `node scripts/wsclient.js 0`: prints the live stream from the start

## Honest notes and limits
- The match is a **simulated demo** that loops forever (innings 1, innings 2, reset), with balls generated about every 2.5 s.
- AI uses free-tier quotas (about 100 requests/day per model). When a model is exhausted the app tries the next model, then falls back to a template line labelled `template`. The feed is never blocked by the AI.
- Google sign-in is not implemented (future work).
- Free hosting sleeps when idle; the health-check monitor reduces but cannot fully remove cold starts.

See [ARCHITECTURE.md](ARCHITECTURE.md) for design decisions.