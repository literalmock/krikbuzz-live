# System design

How Krikbuzz Live is put together and why. See also the [API design](API.md), [database design](DATABASE.md) and [requirements](PRD.md).

**Status:** ✅ built. 📝 designed, not built yet.

## What shapes the design

- Every ball reaches every fan within 1 second.
- A fan who reconnects gets every missed ball, in order.
- The demo match never stops, with a ball at least every 3 seconds.
- AI adds to the match but never delays it or invents a number.

## Architecture

```mermaid
flowchart TB
  web["&nbsp;&nbsp;&nbsp;Web app&nbsp;&nbsp;&nbsp;"]
  caddy["&nbsp;&nbsp;&nbsp;Caddy&nbsp;&nbsp;&nbsp;"]

  subgraph server["Node server, 1 or more instances"]
    api["&nbsp;&nbsp;&nbsp;HTTP API&nbsp;&nbsp;&nbsp;"]
    hub["&nbsp;&nbsp;&nbsp;WebSocket hub&nbsp;&nbsp;&nbsp;"]
    sim["&nbsp;&nbsp;&nbsp;Ball simulator&nbsp;&nbsp;&nbsp;"]
    ai["&nbsp;&nbsp;&nbsp;AI worker&nbsp;&nbsp;&nbsp;"]
  end

  pg[("&nbsp;&nbsp;&nbsp;Postgres&nbsp;&nbsp;&nbsp;")]
  redis[("&nbsp;&nbsp;&nbsp;Redis&nbsp;&nbsp;&nbsp;")]
  llm["&nbsp;&nbsp;&nbsp;Gemini, Groq&nbsp;&nbsp;&nbsp;"]

  web -->|HTTPS and WebSocket| caddy
  caddy --> api
  caddy --> hub
  api --> pg
  hub -->|replay| pg
  sim -->|1. store ball| pg
  sim -->|2. own fans| hub
  sim -->|2. other instances| redis
  redis --> hub
  api -->|chat, rate limits| redis
  ai --> pg
  ai --> llm
  api -->|ask, moderation| llm

  classDef planned stroke-dasharray: 6 4
  class caddy planned
```

The dashed box is not built yet. Only one simulator, AI worker and chat recheck is active at a time, however many instances run.

It is one application, not a set of services. The parts are separate modules in one process, which keeps deployment simple while allowing more instances to be added.

| Part | Job |
|---|---|
| ✅ Scoring engine | One pure function that applies cricket's rules to a ball. Used by server and client |
| ✅ Simulator | Invents a ball every 2.5 s, stores it and hands it on for broadcast |
| ✅ HTTP API | Matches, balls, login, roles, predictions, leaderboard, chat, commentary and Ask |
| ✅ WebSocket hub | Holds fan connections, replays missed balls, sends live ones |
| ✅ AI worker | Writes commentary and innings summaries in the background |
| ✅ Web app | Live score, ball-by-ball feed, scorecard, predictions, leaderboard, chat, Ask, sign up and log in |

## Tech stack

| Area | Choice | Why |
|---|---|---|
| ✅ Language | TypeScript on Node 26 | Server and client share the scoring engine and types. Node runs it without a build step |
| ✅ Web | React, Vite | One live screen, so server rendering would add little |
| ✅ API | Fastify, Zod | Fast, easy to test, validated input |
| ✅ Database | PostgreSQL 18, plain SQL with `pg` | Transactions and constraints guarantee ball order and stop double predictions |
| ✅ Realtime | `ws` | The brief needs plain WebSocket. Socket.IO uses its own protocol |
| ✅ Pub/sub | Redis | Links hubs on several instances, and shares rate limits. One instance works without it |
| ✅ AI | Gemini API and Groq free tiers, behind an interface | No cost, separate limits, and each can cover for the other |
| ✅ Login | argon2id (built into Node), signed tokens with `jose` | Standard password hashing. Any instance can check a token |
| ✅ Tests | Vitest, Playwright with axe | Fast logic tests, plus real browser runs that include accessibility checks |
| ✅ Tooling | npm workspaces, Biome, GitHub Actions, Docker Compose | |
| 📝 Hosting | One VPS (4 GB RAM, 32 GB disk), Docker Compose, Caddy | Always on, with room for two instances |

## Key flows

### A ball reaches the fans

```mermaid
sequenceDiagram
  participant S as Simulator
  participant P as Postgres
  participant H as Hub
  participant F as Fans
  participant A as AI worker
  S->>P: Store ball and scorecard (one transaction)
  P-->>S: Committed
  S->>H: Publish ball
  H->>F: Ball
  S-->>A: Queue ball
  A->>A: Write line, check its numbers and names
  A-->>H: Commentary for that seq
  H-->>F: Commentary, seconds later
```

A ball is stored before it is sent, so nobody can see a ball that a reconnecting fan could not get. Commentary is a separate message, so a slow AI cannot hold up the score.

### A fan reconnects

```mermaid
sequenceDiagram
  participant F as Fan
  participant H as Hub
  participant P as Postgres
  F->>H: Connect with since=120
  H->>H: Start holding live balls for this fan
  H->>P: Balls after 120
  P-->>H: 121 to 125
  H->>F: 121 to 125
  H->>F: Held balls, skipping any already sent
  Note over H,F: Now live
```

The hub starts holding live balls **before** it reads the database. In the other order, a ball stored between the two steps would be lost. Because `seq` rises by exactly 1, the hub and the client can both detect a gap.

### The app opens without a network

Two parts work together, and neither ever answers for the API:

- A service worker keeps the app's own files. Its list and version are written at build time, so a new build replaces the old files. The page itself comes from the network if that takes under 3 s.
- The app saves the match in the browser's storage after each live ball. A service worker could only keep API responses, which are as old as the last page load.

When the server does not answer, the saved match is shown with its time, and loading is retried every 3 s.

### A prediction meets the start of an over

Saving a prediction and storing a ball both lock the same match row, so one always finishes before the other starts. Either the prediction is saved before the over begins, or it is refused as locked.

When an over ends, its predictions are scored after the ball has gone out, and the new leaderboard is sent to every fan. If scoring fails, the next ball triggers it again.

### A wicket alerts phones

After a wicket has been broadcast, the server that bowled it encrypts one short message per subscribed device and hands it to the push service of that browser (Google, Mozilla, Apple or Microsoft), 50 at a time. The service worker shows it. Only the bowling server does this, so linked servers never send twice.

Alerts are a bonus on top of the live feed, so nothing waits for them and nothing is sent again. A device that the push service no longer knows is forgotten.

### Ask the match

```mermaid
flowchart TB
  q["&nbsp;&nbsp;&nbsp;Question and recent conversation&nbsp;&nbsp;&nbsp;"] --> a["&nbsp;&nbsp;&nbsp;AI answers, naming the facts it used&nbsp;&nbsp;&nbsp;"]
  f["&nbsp;&nbsp;&nbsp;Facts, worked out by code from the match&nbsp;&nbsp;&nbsp;"] --> a
  a -->|cannot be answered| r["&nbsp;&nbsp;&nbsp;Clear refusal, by reason&nbsp;&nbsp;&nbsp;"]
  a -->|answer| c{"&nbsp;&nbsp;&nbsp;In those facts?&nbsp;&nbsp;&nbsp;"}
  c -->|yes| s["&nbsp;&nbsp;&nbsp;Answer&nbsp;&nbsp;&nbsp;"]
  c -->|no| t["&nbsp;&nbsp;&nbsp;The facts themselves&nbsp;&nbsp;&nbsp;"]
```

Code turns the stored match into short true sentences: the score, every player, every wicket, and every over with who faced each ball. The AI gets all of them with the question and the last 5 exchanges, and answers in its own words. Code then checks that every number and player name in the answer is in the facts the AI says it used. This cannot catch every mistake, such as a true fact about the wrong innings, so labelled questions test that.

Asking by voice happens in the browser, which turns speech into text and reads the answer out. The server sees an ordinary question, so the same checks apply.

The first version had the AI only choose from fixed answers, and used keywords to skip it. It answered "who was the batsman in over 1?" with that over's score. Keywords now only help when every AI model is unavailable.

### Several instances

- An instance sends each message to its own fans at once, and to the others through Redis. A message carries its sender's id, so nobody hears it twice.
- Redis is only a shortcut for balls. Postgres stays the source of truth: each instance also looks there for balls it has not seen, every 5 s, or every second while Redis is away.
- When an instance finds Redis again, it tells its web clients to reload chat, commentary, the summary and the leaderboard, because changes to those may have been missed.
- `REDIS_URL` turns this on. Every instance must have it. Servers with different database names can share one Redis without mixing.

`npm run test:scale` runs two real instances, and kills the one that bowls while 20 fans watch.

### Commentary is checked

The AI gets the facts of a few balls and writes one line for each. Code then refuses a line that has a wrong result, a number or name that is not in that ball's data, or a detail the data does not hold, such as a shot name or the crowd. A refused ball is written again, up to 5 times. Until a line passes, the plain description stands.

An innings summary is checked in the same spirit. Each sentence must name the facts it came from, and every number and player in it must be in those facts or in the innings total and result. The check cannot catch a true number tied to the wrong player. Until a summary passes, one taken straight from the scorecard stands.

## AI models

Model names are set by environment variables and are checked against the providers' current lists when each part is built.

| Job | First choice | Backup |
|---|---|---|
| ✅ Commentary | Gemma 4 `gemma-4-26b-a4b-it` (Gemini API) | `gemini-3.1-flash-lite`, then the plain line and a retry |
| ✅ Ask the match | `gemini-3.5-flash-lite` | `openai/gpt-oss-120b`, `gemini-3.1-flash-lite`, `openai/gpt-oss-20b`, then common questions only |
| ✅ Innings summary | The same models as commentary | The summary taken from the scorecard, and a retry |
| ✅ Chat moderation | Groq `openai/gpt-oss-safeguard-20b` | Groq `openai/gpt-oss-20b`, then the word filter |

- Commentary is requested every 7.5 s for up to 8 waiting balls, newest first. That is about 11,500 requests a day. Google does not publish free limits; trackers report 14,400 a day for Gemma 4 and 500 for Flash-Lite. Gemma is sometimes overloaded (HTTP 503), and those balls simply wait for the next request.
- **Chat limits, measured on 2026-12-24:** the free Groq account allows each of the two chat models 100 requests a day. The first also allows only 3 requests and 2,000 tokens a minute. To live within that, clear abuse is caught by the word filter, messages that arrive together share a request (up to 20), repeated messages are remembered, and a model at its limit is skipped until it is free. A busy chat still outgrows about 200 requests a day, and the word filter then covers the gaps. A paid tier removes this limit.
- Google may use free-tier content to improve its products. Only match data, question text and chat text are sent, never a fan's name, email or ID.

## When things fail

| Failure | What happens |
|---|---|
| ✅ Server restarts | Play resumes from the stored scorecard, with no gap in `seq` |
| ✅ The server running the simulator dies | Another instance takes over, checking every 0.5 s |
| ✅ Database connection drops | The simulator retries. A half-finished ball is rolled back |
| ✅ Fan loses network | The client reconnects with its last `seq`, after a short random delay. The page says it is catching up until every missed ball is in |
| ✅ The app is opened without a network | It shows the last score seen, says when that was, and keeps trying |
| ✅ Connection goes silent without closing | After 10 s without a ball, the client reconnects |
| ✅ One fan's connection is slow | It is closed and recovers by replay, so others are not held up |
| ✅ Redis is down | Fans on every instance still get each ball, up to about a second later on those that did not bowl it. Chat reaches only fans of the same instance until Redis is back, and limits count per instance |
| ✅ A ball never reaches the hub | The hub sees the gap in `seq` and reads the ball from Postgres |
| ✅ Chat AI is slow, down or out of quota | The word filter decides within 2.5 s. The AI checks those messages again within about a minute of returning, and bad ones are removed from every page |
| ✅ A push service is slow or refuses | That alert is dropped and logged. The feed is not affected |
| ✅ Commentary AI is slow, down or out of quota | The plain line stands, and the AI catches up later. The score is not affected |
| ✅ Ask AI is slow, down or out of quota | A second provider takes over. After that, common questions still work, and others get an honest "not just now" |

If Postgres is down, play stops until it returns. That is deliberate: the alternative is sending balls that cannot be replayed.

## Security

- ✅ SQL is always parameterised. Server errors are logged, and clients see only a general message.
- ✅ Secrets live in environment variables. `.env` is never committed.
- ✅ Passwords are stored as argon2id hashes. A token holds only the user's id and expires after 7 days.
- ✅ Roles are checked on the server for every request, against the database, so a change applies at once.
- ✅ The admin account comes from environment variables. Signing up always creates a fan.
- ✅ Signup, login, predictions, chat and Ask are rate limited. Redis counts across all instances, and holds emails and addresses only as hashes.
- ✅ Push addresses come from browsers, and the server sends requests to them. Only known push services are accepted, so nobody can point the server at another address.
- ✅ Chat is shown as plain text. Text from fans is treated as data in AI prompts, not as instructions.

## Growing to 100,000 fans

These are estimates, not measurements.

1. **Chat breaks first.** Each message goes to every fan, so 100 messages a second would mean 10 million sends a second. It would need smaller rooms, batching or sampling.
2. **Sending balls** is next. One ball is about 0.5 KB, so about 50 MB per ball across all fans. More hub instances share this, linked by Redis.
3. **Mass reconnects** come third. After a network blip, everyone asks Postgres for replay at once. Random reconnect delays and an in-memory buffer of recent balls would absorb most of it.

The simulator and scoring do not change with audience size: it is still one ball every 2.5 s.

## Deployment 📝

On hold until the owner asks for it. The plan is one VPS running Docker Compose: Caddy, two app instances, Postgres and Redis.

- The server must always be on, because the simulator never stops. A host that sleeps when idle will not work.
- Web app and API share one address, which avoids cross-origin setup.
- The server must be told to trust Caddy's forwarded address, or every fan would share one rate limit.
- A domain name is required, since the offline app, push and voice need HTTPS.
- Alerts need one VAPID key pair for all instances, kept for good: with a new pair, every fan has to turn alerts on again. `VAPID_SUBJECT` must be a real contact.
- Images are built in CI. Only ports 22, 80 and 443 are open, logs are size-limited, and the database is backed up daily to another place.

## Code layout

| Path | Contents |
|---|---|
| `packages/shared` | Scoring engine, match types, prediction buckets |
| `apps/server/src/match` | Storing balls, match queries and routes |
| `apps/server/src/simulator` | Teams, ball generation, the loop that keeps the demo live |
| `apps/server/src/predictions` | Saving and scoring predictions, leaderboard |
| `apps/server/src/chat` | Chat, word filter, AI moderation and the later recheck |
| `apps/server/src/commentary` | Writing a line for every ball, and checking it |
| `apps/server/src/ask` | Understanding questions, and answering from the match |
| `apps/server/src/push` | Subscriptions, and alerts when a wicket falls |
| `apps/server/src/ai` | Asking AI models, with limits and backups |
| `apps/server/src/auth` | Accounts, passwords, tokens and role checks |
| `apps/server/src/realtime` | WebSocket hub: replay, live balls, heartbeats |
| `apps/server/src/db` | Connection and migrations |
| `apps/web` | React client, including the reconnecting feed |
| `tests/contract`, `tests/load`, `tests/e2e` | Tests that run against any server address |
