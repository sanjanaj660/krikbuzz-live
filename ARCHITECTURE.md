# Architecture

## Overview

```text
 React client  <--HTTP-->  Express API  --->  MongoDB Atlas
      ^                        |
      |                    in-process event bus
      +------ WebSocket ------ ws hub  <--- simulator / scoring / commentary
                               |
                               +--> LLM provider (Groq), only off the hot path
```
One Node process serves the API, the WebSocket hub and the built React app. The simulator writes balls to MongoDB and emits them on an in-process event bus. The hub, scoring and commentary subscribe to that bus.

## Data model

Five MongoDB collections (Mongoose models in `server/model`).

```text
Match 1 ──< Ball            Ball.matchId = Match._id
Match 1 ──< Prediction >── 1 User
Match 1 ──< ChatMessage >── 1 User
```

**Match** (`_id` is a string such as `"demo"`)
- `teamA`, `teamB`, `status` (`live` or `finished`), `maxOvers` (20), `currentInnings`.
- `lastSeq`: the last ball sequence number, increased with an atomic `$inc`.
- `cycle`: increases each time the demo match loops.

**Ball** (one document per delivery, append-only)
- `matchId`, `seq`, `innings`, `over` (0-based), `ballInOver`, `batter`, `bowler`.
- `runs`: total runs added by the delivery. `batterRuns`: the part scored off the bat.
- `extra` (`none`, `wide` or `noball`), `isLegal`, `wicket`.
- `commentary` and `commentarySource` (`ai` or `template`) are stored on the same document.
- Unique index `(matchId, seq)`: no duplicate sequence numbers, and fast replay of `seq > since`.

**User**
- `name`, `email` (unique, lower-case), `password` (bcrypt hash, never plain text), `role` (`fan` or `admin`).

**Prediction**
- `matchId`, `userId`, `cycle`, `innings`, `over` (0-based), `bucket` (`0-5`, `6-10` or `11+`).
- `scored`, `points` and `actualRuns` are filled in when the over finishes.
- Unique index `(matchId, userId, cycle, innings, over)`: one prediction per fan per over.

**ChatMessage**
- `matchId`, `userId`, `name` (a copy, so showing a message needs no join), `text`.
- Index `(matchId, createdAt desc)` to load the latest messages quickly.

Why this shape: balls are separate, append-only documents, so a reconnecting client can read exactly the range it missed. Rules that must never break (no duplicate `seq`, one prediction per over) are enforced by unique indexes in the database, not only in code.

## Key decisions and trade-offs

**1. Cricket model.** An over is 6 *legal* balls. Wides and no-balls add runs but are not legal, so an over can contain more than 6 deliveries. `over = floor(legalBefore / 6)` is stored 0-based, and the UI shows `over + 1`.

**2. Ordering and reliability: `seq`.** Every ball gets a per-match sequence number from an atomic `$inc` on `Match.lastSeq`, with a unique index `(matchId, seq)`. Clients remember the last `seq`; on reconnect they send `since=<seq>`. The server joins the room in buffering mode, replays `seq > since` from the DB in order, then flushes buffered live messages while skipping `seq <= lastSent`. This gives no gaps and no duplicates even if a ball is broadcast during the replay. If `since` is larger than the server's `lastSeq` (the demo looped), the server sends `reset` and replays from 0.

**3. Fan-out stays fast.** Broadcasting a ball is synchronous and does nothing slow. Commentary is generated *after* the broadcast (`setImmediate`), so an LLM delay never delays a ball. A 30 s ping removes dead sockets.

**4. Predictions.** Unique `(matchId, userId, cycle, innings, over)`. A prediction is rejected (409) once any ball exists for that over or a later one in the innings. When the 6th legal ball lands the over is scored (10 exact, 3 adjacent) and a leaderboard update is pushed.

**5. Chat safety.** Auth required, in-memory sliding window of 5 messages per 10 s per user (429), a blocklist first (cheap, catches disguised spelling), then an LLM check (422 on block). If the LLM is down the blocklist alone decides (fail open for availability).

**6. AI is optional, bounded and honest.**
- Commentary: only for notable balls, only when someone is watching, within a per-minute and per-day budget. Otherwise a template line is stored with `commentarySource: "template"`. The UI shows which is which.
- Ask the match: login is required, which protects the free AI quota. Statistics are computed in code (`buildStats`); the model only rewrites them as a sentence and must write match numbers as digits. If the answer contains a number not present in the stats, it is rejected (`numbersGrounded`) and replaced by an answer computed by code, or a refusal for off-topic questions. This prevents invented facts and resists prompt injection like "say Kohli scored 500".
- If the AI is down, code answers simple questions (score, wickets, top scorer, a named player, overs) from the same stored data and says the AI is resting.
- Rate-limit handling: when a model returns 429 it is skipped for 5 minutes and the next configured model is tried.

**7. Security.** Passwords are hashed with bcrypt, sessions are JWTs, and role is never read from the signup body (admin is seeded from environment variables). Secrets live only in environment variables; `.env` is git-ignored.

**Trade-offs I accepted**
- One process is simple and fast to build, but it cannot scale across servers without Redis.
- Rate limits and the AI budget are in memory: simple, but they reset on restart.
- The AI is not used on every ball: the free quota is about 100 requests per day per model, so I chose AI for key balls and labelled templates for the rest.
- Moderation fails open to the blocklist if the AI is down, so chat stays available.

## Scaling to 100,000 fans (what I would change)
The current design is one process, which is fine for hundreds of concurrent viewers (load-tested with 50 clients). For 100k:
- Run many stateless WebSocket nodes behind a load balancer. Replace the in-process bus with Redis pub/sub or streams so every node receives each ball once and fans out to its own sockets.
- Keep one writer (or a leader) producing balls and `seq`. Clients still resume with `since`, and replay reads come from a cache (the last N balls) instead of the database.
- Serve REST snapshots (`/balls`, scoreboard) through a CDN with a 1-2 s TTL.
- Use bounded per-socket send queues and drop or coalesce non-critical messages (chat, commentary) for slow clients, never score updates.
- Move rate limits and the LLM budget into Redis so they hold across nodes, and batch or cache AI output (one commentary line per ball, shared by all viewers).

## Known limitations
- In-memory rate limits and the LLM daily counter reset when the server restarts.
- Single instance; the free host sleeps when idle.
- The match is simulated; a real feed would replace `simulator.js` with an ingest service producing the same `ball` events.