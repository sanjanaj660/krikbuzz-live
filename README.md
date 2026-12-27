# Krikbuzz Live

A live cricket match centre: ball-by-ball scores pushed over WebSocket, over-by-over predictions with a leaderboard, moderated live chat, AI commentary, a run-progress chart, and an "Ask the match" box (typed or by voice).

**Live app:** https://krikbuzz-live-kuat.onrender.com
(Free hosting: the first load after a long idle can take about a minute. A monitor pings `/api/health` every 5 minutes to keep it awake.)

## Test logins
- **Admin:** `admin@krikbuzz.com` / `Admin__12345` (demo-only credentials; admin can call `POST /api/matches/:id/simulate`)
- **Fan:** `fan@krikbuzz.com` / `Fan__12345` (demo account), or sign up in the Account tab. The role is never accepted from the signup request.

## Feature status
| Item | Status | Notes |
|---|---|---|
| M1 Auth and roles | Done | bcrypt + JWT; fan/admin enforced on the server (403 for fans on admin routes) |
| M2 Live feed | Done | every ball stored with an atomic `seq`; overs count legal balls only; run rate correct to the ball |
| M3 Realtime | Done | WebSocket fan-out; reconnect replay with `since`; load-tested with 50 clients |
| M4 Predictions | Done | buckets `0-5`, `6-10`, `11+`; locked when the over starts; one per fan per over; 10 / 3 points; live leaderboard |
| M5 Fan chat | Done | 5 messages per 10 s (429); moderation blocks abuse (422) |
| M6a AI commentary | Partly | AI lines for wickets, boundaries and no-balls when someone is watching; labelled template lines for the other balls (free quota is about 100 requests/day) |
| M6b Ask the match | Done | numbers come from stored data; invented numbers are rejected; off-topic questions are refused; if the AI is down, simple questions are answered by code from the stored data |
| M7 Product quality | Done | mobile-first UI, loading, empty and error states, labelled inputs, keyboard focus, screen-reader live regions, polite login hints |
| G1 Redis, 2 instances | Not done | described in ARCHITECTURE.md |
| G2 AI innings summary | Not done | future work |
| Bonus: voice "Ask the match" | Done | uses the browser speech API (Chrome and Edge) |
| Extras | Done | run-progression chart, chase target line, batter and bowler figures |

**API note:** `over` is **0-based** in the API (over 0 is the first over). The UI shows `over + 1`. `bucket` is `0-5`, `6-10` or `11+`.

## Tech stack
React (Vite) · Node.js + Express 5 · MongoDB Atlas (Mongoose) · `ws` WebSocket server · Groq (OpenAI-compatible API) for LLM calls · hosted on Render.

## Run locally
```bash
# 1. server
cd server
npm install
copy .env.example .env      # Windows (use cp on Mac/Linux), then fill in the values; never commit .env
npm start                   # API + WebSocket on :5000

# 2. client (dev server with proxy to :5000)
cd ../client
npm install
npm run dev                 # http://localhost:5173
```
Production: `npm --prefix client run build` creates `client/dist`, which the Express server serves. Without a Groq key the app still works: commentary uses template lines and moderation uses the blocklist only.

## API (short)
- `POST /api/auth/signup`, `POST /api/auth/login`
- `GET /api/health`, `GET /api/matches`, `GET /api/matches/:id/balls?since=N`
- `POST /api/matches/:id/simulate` (admin only)
- `POST /api/matches/:id/predictions`, `GET /api/matches/:id/leaderboard`
- `GET|POST /api/matches/:id/chat`, `POST /api/matches/:id/ask`
- WebSocket: `/ws?matchId=demo&since=N`; message types `ball`, `commentary`, `chat`, `leaderboard`, `innings_end`, `reset`

## Tests and checks
- `cd server && npm test`: 10 unit tests (scoreboard maths, predictions and scoring, moderation, rate limit, answer grounding)
- `node scripts/loadtest.js <base-url> 50 60`: 50 concurrent WebSocket clients for 60 s against the live deployment; every ball reached every client (29/29)
- `node scripts/wsclient.js 0`: prints the live stream from the start

## AI usage log
**AI tools I used while building**
- **Claude (Anthropic):** my main coding assistant. In our chat it explained the real-time design (sequence numbers, replay, buffering) and wrote most of the code. I typed or pasted it in, ran it, tested it, debugged the errors, deployed it, and made the decisions about scope, hosting and what to cut.
- **Gemini (Google AI Studio):** a second opinion on architecture and a contract checklist. Its blueprint (rewrite to Postgres, Redis, Next.js, Fastify) was too large for the time, so I rejected it and kept my stack.

**Where I checked or overrode AI**
- Caught a database password I had hard-coded in the first version, rotated it and moved it to environment variables.
- Placeholder API keys and model names from AI-written examples caused 400 errors; I replaced them with real values and tested with a small script.
- Gemini returned hidden "thinking" tokens that cut off answers; I raised the token limit and set the thinking level.
- The free Gemini quota ran out (5 requests/min, 20/day), so I switched the provider to Groq, added model rotation on rate limits, and kept template fallbacks.
- The model wrapped answers in tags and JSON; I added a cleaning step and a rule that rejects any number not found in the stored stats.
- I fixed edits that landed in a misspelled duplicate file and removed the duplicates.

**AI inside the product (all guarded)**
- **Commentary:** generated after the ball is broadcast, from that ball's data only; falls back to a labelled template if the AI is slow, out of quota or down.
- **Moderation:** blocklist first, then an LLM check; if the LLM is down, the blocklist alone decides.
- **Ask the match:** statistics are computed in code; the model only phrases them; answers with numbers not in the stats are rejected; off-topic or personal questions are refused; if the AI is down, code answers simple questions from the same stored data.

## Honest notes and limits
- The match is a **simulated demo** that loops forever (innings 1, innings 2, reset), with a ball about every 2.5 s.
- AI uses free-tier quotas (about 100 requests/day per model). When a model is exhausted the app tries the next model, then falls back to a template line labelled `template`. The feed is never blocked by the AI.
- A database password from my first commit was rotated and is no longer valid.
- Google sign-in, admin message removal, Redis scale-out and an AI innings summary are future work.
- Free hosting sleeps when idle; the health-check monitor reduces but cannot fully remove cold starts.

See [ARCHITECTURE.md](ARCHITECTURE.md) for design decisions.