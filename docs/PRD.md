# Krikbuzz Live: Product Requirements

| | |
|---|---|
| Status | Draft v3, awaiting review |
| Last updated | 2026-12-24 |
| Next step | Agree the open questions (section 13), then scaffold (milestone 1) |

## 1. Summary

Krikbuzz Live is a mobile-first match centre that a fan keeps open for a whole match. Every ball reaches every connected fan within one second. A fan who loses network gets each missed ball, in order. Predictions, chat, and AI commentary and Q&A sit around the live score and never slow it down.

A built-in simulator keeps a match with id `demo` live at all times.

**The project brief wins.** If this document and the brief disagree, the brief is right and this document has a bug.

### Principles

1. **The ball comes first.** Nothing slow (AI, chat, leaderboard) sits between a delivery and the fans.
2. **The database is the truth.** A ball is stored before it is broadcast, so anything a fan saw can be replayed.
3. **The AI never supplies a number.** Code computes numbers. The AI picks a query or phrases a result, and code checks what it wrote.

## 2. Users

| User | Needs |
|---|---|
| Visitor (not logged in) | Watch the score, feed, chat and leaderboard |
| Fan | All of the above, plus predict, chat and ask questions |
| Admin | All of the above, plus control the simulator |

## 3. Scope

| ID | Requirement | Priority |
|---|---|---|
| M1 | Auth, with fan and admin roles enforced on the server | Must |
| M2 | Sequenced ball feed and a correct scoreboard | Must |
| M3 | WebSocket fan-out within 1 s, with replay on reconnect | Must |
| M4 | Over predictions, locking, scoring, live leaderboard | Must |
| M5 | Realtime chat, rate limit, AI moderation | Must |
| M6 | AI commentary per ball, and "Ask the match" | Must |
| M7 | Responsive, accessible UI with loading, empty and error states | Must |
| G1 | Hub across 2 instances using Redis pub/sub | Good to have |
| G2 | AI innings summary with 3 highlights | Good to have |
| B1 | PWA with an offline scorecard | Bonus, first pick |
| B2 | Push notifications for wickets | Bonus, second |
| B3 | Voice "Ask the match" | Bonus, third |

**Out of scope:** real match data feeds, native apps, payments, betting, social login, Tests and ODIs, DLS, super overs, private messages.

## 4. API contract

Paths and required fields come from the project brief and must not change. Extra response fields are allowed.

| Method and path | Access | Success | Main errors |
|---|---|---|---|
| `GET /api/health` | Public | `{ "status": "ok" }` | |
| `POST /api/auth/signup` `{email,password,name}` | Public | `{ token, user }` | 400, 409 email taken |
| `POST /api/auth/login` `{email,password}` | Public | `{ token, user }` | 400, 401 |
| `GET /api/matches` | Public | `{ matches: [...] }` | |
| `GET /api/matches/:id/balls?since=<seq>` | Public | `{ balls: [...] }`, every ball after `seq`, ascending | 400, 404 |
| `POST /api/matches/:id/predictions` `{innings,over,bucket}` | Fan | The prediction | 400, 401, 404, 409 locked or duplicate |
| `GET /api/matches/:id/leaderboard` | Public | `{ leaderboard: [...] }` | 404 |
| `POST /api/matches/:id/chat` `{text}` | Fan | The message | 400, 401, 422 blocked, 429 |
| `POST /api/matches/:id/ask` `{question}` | Fan | `{ "answer": "..." }` | 400, 401, 429 |
| `POST /api/matches/:id/simulate` | Admin | Simulator status | 401, 403 for fans, 404 |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Message stream (below) | Closed with a reason if invalid |

Additional endpoints the UI needs:

- `GET /api/matches/:id`: scoreboard and scorecard snapshot, including the latest `seq`
- `GET /api/matches/:id/chat`: recent messages
- `GET /api/matches/:id/predictions/me`: my picks and results

Errors share one shape: `{ "error": { "code": "PREDICTION_LOCKED", "message": "..." } }`.

### WebSocket messages

| `type` | Content |
|---|---|
| `ball` | One delivery with its `seq`, plus the score after it |
| `commentary` | Commentary line for an earlier ball, matched by `seq` |
| `chat` | New message, or removal of one |
| `leaderboard` | Updated top entries after an over is scored |
| `innings_summary` | G2 output |

Only `ball` messages use the match `seq`. It rises by exactly 1 each time, so a client can detect a gap.

```json
{
  "type": "ball",
  "seq": 4182,
  "matchId": "demo",
  "run": 12,
  "innings": 1,
  "over": 7,
  "ballInOver": 3,
  "legal": true,
  "battingTeam": "...",
  "striker": "...", "nonStriker": "...", "bowler": "...",
  "runs": { "batter": 4, "extras": 0, "total": 4 },
  "extraType": null,
  "wicket": null,
  "score": { "runs": 58, "wickets": 2, "overs": "6.3", "runRate": 8.92, "target": null },
  "ts": "2026-12-24T07:36:00.000Z"
}
```

`over` starts at 1 and means the same thing here and in the predictions API. `score.overs` uses normal cricket notation (completed overs, then legal balls).

## 5. Functional requirements

### M1: Auth and roles

- Passwords are hashed with argon2id. Login failures give the same message whether or not the email exists.
- Signup always creates a `fan`. A `role` field in the request is ignored.
- The admin account is seeded from environment variables.
- Tokens are signed and expire. Admin routes check the role in the database, not only in the token.
- Login and signup are rate limited by IP and by account, with limits high enough for a 50-client test from one address.

**Done when:** no token gives 401, a fan on `/simulate` gets 403, and a signup sending `role: "admin"` creates a fan.

### M2: Feed and scoreboard

- One pure scoring function, `(state, ball) → state`, is shared by server and client. The scoreboard is always the result of applying stored balls.
- Scoring rules:
  - Wides and no-balls add runs but are not legal balls.
  - A wide does not count as a ball faced. A no-ball does.
  - Byes and leg byes go to the team, not to the batter or the bowler's figures.
  - Run outs are not credited to the bowler.
  - Strike changes on odd runs and at the end of an over.
  - An innings ends at 10 wickets, 20 overs, or when the target is passed.
- Run rate = runs ÷ (legal balls ÷ 6), and is 0 before the first legal ball.

**Done when:** for any simulated match, replaying the balls gives the stored scoreboard, and batter runs plus extras equal the team total.

### M3: Realtime and reconnect

Publishing a ball:

1. In one transaction, assign the next `seq`, insert the ball and update match state.
2. After commit, publish to the hub, which sends it to every socket.

Connecting with `since=N`:

1. Register the socket and start buffering live balls for it.
2. Read every ball after `N` from storage and send them in order.
3. Send the buffered balls, skipping any `seq` already sent, then switch to live.

Registering **before** reading closes the gap in which a ball could be missed. If a hub sees a jump in `seq`, it fills the hole from storage before sending more.

- The client keeps its last `seq`, reconnects with exponential backoff and jitter, and ignores duplicates.
- Heartbeats close dead sockets. A socket that cannot keep up is closed and recovers through replay, so it cannot slow the others.

**Done when:** 50 clients each receive every ball within 1 s on the deployed link, and a client that drops and returns has no gap, duplicate or misordering.

### M4: Predictions

- The buckets are `0-5`, `6-10` and `11+`: total runs in the over, including extras.
- Fans may predict any over that has not started. The UI offers only the next one, which opens while the current over is being bowled.
- An over locks when its first delivery, legal or not, is committed. The prediction insert and the ball insert lock the same match row, so a late prediction cannot slip in.
- One prediction per fan per over is enforced by a unique database constraint. A second attempt gets 409, including when both arrive together.
- Scoring: 10 for the right bucket, 3 for an adjacent bucket, otherwise 0. `0-5` and `11+` are not adjacent.
- An over cut short by the end of an innings is scored on the runs made. An over that is never bowled is void.
- Scoring runs once per over and is safe to retry. The leaderboard covers the current run of the match, with ties broken by number of exact hits.

**Done when:** tests cover every bucket pair, the lock race, simultaneous duplicates and repeated scoring.

### M5: Chat

Each message is checked in this order:

1. Login and length (1 to 300 characters)
2. Rate limit: 5 messages per 10 seconds per fan, else 429 with `Retry-After`
3. Local filter for known abuse, including Hinglish and disguised spellings, else 422
4. AI moderation with a short timeout, else 422
5. Store, then broadcast

If the AI is unavailable, the local filter decides. The message is queued for a later AI check and removed if it fails. Blocked messages count towards the rate limit. Text is always rendered as plain text.

**Done when:** the sixth message in 10 s gets 429, a labelled set of abusive messages gets 422, and ordinary cricket talk ("what a killer ball", "he got smashed") gets through.

### M6a: Commentary

- The ball is broadcast first. A background worker then produces the line and sends it as a `commentary` message.
- The AI receives only that ball's stored fields. Output is rejected if it contains a number or player name that is not in the input.
- Every ball gets an AI line, whether or not anyone is watching.
- A template line appears only while the AI is failing or its output was rejected. That ball stays queued, and the AI line replaces the template once it succeeds. Each line is stored with its source, `ai` or `template`.
- **Quota:** a ball every 2.5 s is about 34,500 balls a day. The worker sends about 4 balls per request, which is about 8,600 requests a day. This fits the free Gemma 4 limits reported for the Gemini API (14,400 requests a day, 30 a minute, 16,000 tokens a minute). An AI line therefore arrives roughly 10 to 15 s after its ball. The batch size is configurable.

### M6b: Ask the match

1. The AI turns the question into one of a fixed set of typed queries (top scorer, a batter's score, bowling figures, current score, run rate, a specific over, last wicket, extras, target, and so on) or `unsupported`.
2. The server validates the arguments and runs the query on stored balls.
3. The answer is phrased from the result. Every number and name in it must appear in the result, otherwise a template answer is used.
4. `unsupported` gets a clear refusal with examples of what can be asked.

The AI never writes SQL and never answers from its own knowledge. Text in a question that tries to give instructions is treated only as a question. If the AI is down, keyword matching covers the common questions.

**Done when:** an evaluation set of answerable, unanswerable and prompt-injection questions passes with no number that is not in the data.

### M7: Product quality

- The layout works from 360 px wide. The score stays visible while the fan moves between Feed, Predict, Chat and Ask.
- Every panel has loading, empty and error states. A connection indicator shows live, reconnecting or catching up.
- Everything works by keyboard with visible focus, and contrast meets WCAG AA.
- Screen readers hear wickets, boundaries and over summaries, not every ball. Reduced-motion settings are respected.

## 6. Demo match simulator

- Two fictional T20 teams. Outcomes are drawn from weighted probabilities that vary with batter, bowler and phase of the innings.
- A ball every 2.5 s, which leaves room under the 3 s limit. The limit also applies between overs, innings and matches, so there is **no long break** in play.
- When a match ends, a new **run** of `demo` starts with fresh random outcomes. Repeating a script would let fans look up the next over.
- `seq` continues rising across runs and never resets. A reset would break every client's `since`.
- After a restart, the simulator resumes from the stored state.
- With several instances, a database lock ensures only one simulator runs.

**History:** every ball is kept and stays replayable, so `since=0` returns every ball since launch, as the brief requires. Storage is an estimated 1 GB a month. Long replays are read and sent in pages so they do not fill memory or delay live balls for others. The UI never needs a long replay: it loads the snapshot and connects from its `seq`.

## 7. Architecture

```
          Browser (React PWA)
           |  HTTPS     |  WebSocket
   +-------v------------v--------+
   |  Node server (1..n)         |
   |  API | WS hub | web assets  |
   |  Simulator (one leader)     |
   |  AI worker (background)     |
   +---+-----------+----------+--+
       |           |          |
   Postgres      Redis     Gemini, Groq
   (truth)    (pub/sub,    (LLM)
              limits)
```

| Area | Choice | Reason |
|---|---|---|
| Language | TypeScript throughout | One scoring function and one set of types for server and client |
| Web | React and Vite | The app is one live screen, so server rendering adds little |
| API | Fastify | Schema validation built in, easy to test |
| Realtime | `ws` | The contract is plain WebSocket. Socket.IO uses its own protocol |
| Database | Postgres | Transactions and unique constraints enforce seq, locking and no duplicates |
| Pub/sub | Redis, behind an interface | In-memory for local development, Redis for 2 instances |
| AI | Free tiers of Gemini API and Groq, behind an interface | No cost, separate quotas, and each can cover for the other |
| Hosting | One VPS (4 GB RAM, 32 GB disk) with Docker Compose | Always on, and enough for two app instances, Postgres, Redis and Caddy |
| Tests | Vitest, Playwright | Unit, contract and browser tests |

The server must run as an **always-on process**: the simulator never stops and sockets stay open. A host that sleeps when idle will not work. Serving the web app and API from one origin avoids CORS and gives the evaluator a single link.

**AI models** (set by environment variables, checked against Groq's current list when the AI work starts):

| Job | First choice | Backup |
|---|---|---|
| Commentary | Gemma 4 (Gemini API) | Template, then retry |
| Ask the match, innings summary | Gemini Flash-Lite | Groq `openai/gpt-oss-20b` |
| Chat moderation | Groq `openai/gpt-oss-safeguard-20b` | Gemma 4, then the local filter |

OpenRouter's free models are an optional last backup. They allow 50 requests a day, or 1,000 after buying 10 credits, which is too few for commentary.

Google may use free-tier content to improve its products, so only match data, question text and chat text are sent, never a fan's name, email or ID.

**VPS setup:** Caddy provides HTTPS and passes WebSockets through. HTTPS on a domain name is needed for the PWA, push and voice. Images are built in CI, not on the server. Only ports 22, 80 and 443 are open, log size is capped, and Postgres is backed up daily to somewhere off the server.

### Repository layout (created in milestone 1)

```
apps/server       API, hub, simulator, AI worker
apps/web          React client
packages/shared   scoring function, message types, schemas
tests/contract    black-box tests that run against any URL
tests/load        50-client latency and replay test
docs/             PRD, architecture notes, walkthrough
```

## 8. Data model

| Table | Key fields | Constraints |
|---|---|---|
| `users` | email, password_hash, name, role | unique email (case-insensitive) |
| `matches` | id, teams, status, current_run_id, last_seq | locked for each ball |
| `match_runs` | match_id, run_no, state (full scorecard) | unique (match, run_no) |
| `balls` | match_id, seq, run_id, innings, over, data (the full ball message) | primary key (match_id, seq) |
| `commentary` | match_id, seq, text, source | primary key (match_id, seq) |
| `predictions` | user_id, run_id, innings, over, bucket, points | unique (user_id, run_id, innings, over) |
| `chat_messages` | match_id, user_id, text, status | index (match_id, id) |
| `innings_summaries` | run_id, innings, summary, highlights | unique (run_id, innings) |

`run_id` separates loops of the demo. Without it, a fan who predicted over 5 once could never predict over 5 again.

## 9. Non-functional requirements

| Area | Target |
|---|---|
| Ball latency | Under 1 s to all 50 clients on the deployed link. Internal goal: p99 under 300 ms from commit to receipt |
| Ball interval | Never more than 3 s |
| Replay | A full run sent in under 2 s |
| Security | Validated input, parameterised queries, security headers, secrets only in environment variables |
| Privacy | Email is never shown to other users or sent to the AI provider |
| Observability | Structured logs. Metrics for ball interval, fan-out latency, sockets, and AI failures and fallbacks |

## 10. Testing

| Layer | Covers |
|---|---|
| Unit | Scoring rules, bucket scoring, rate limiter, AI output checks |
| Property | Thousands of random matches: totals always reconcile |
| Integration | Lock race, duplicate predictions, replay while balls are arriving |
| Contract | Every row in section 4, runnable locally and against the live link |
| Load | 50 clients: completeness, order, latency, forced reconnects |
| AI evaluation | Moderation and Ask question sets, run with the AI on and off |
| Browser | Main journeys at mobile size, plus accessibility checks |

Unit, integration and contract tests run in GitHub Actions on every push.

## 11. Milestones

Each milestone ends in working software, passing tests and pushed commits.

| # | Milestone | Covers |
|---|---|---|
| 0 | PRD and repository | This document |
| 1 | Scaffold: workspaces, local database, health check, CI | Engineering |
| 2 | Scoring function, simulator, ball storage and REST replay | M2 |
| 3 | WebSocket hub, reconnect, 50-client test run locally | M3 |
| 4 | Auth and roles | M1 |
| 5 | Match centre UI: scoreboard and feed | M7 |
| 6 | Predictions and leaderboard | M4 |
| 7 | Chat and moderation | M5 |
| 8 | Commentary and Ask the match | M6 |
| 9 | Redis across 2 instances, innings summary | G1, G2 |
| 10 | PWA offline scorecard, then push, then voice | Bonus |
| 11 | Accessibility pass, docs, walkthrough preparation | M7, Engineering |

**Deployment is on hold** until the owner asks for it. Until then, work is only committed and pushed to GitHub. It is still needed before evaluation, because the 20 realtime points are measured on a live link. The 50-client test must be repeated there.

### Evaluation coverage

| Area | Points | Milestones |
|---|---|---|
| Auth and roles | 10 | 4 |
| Live feed and data model | 12 | 2 |
| Realtime | 20 | 3, 9 |
| Predictions and leaderboard | 15 | 6 |
| Fan chat | 10 | 7 |
| AI features | 18 | 8, 9 |
| Engineering | 15 | 1, 11, and tests throughout |
| Bonus | +30 | 10 |

### Working agreement

- Small commits with conventional messages (`feat:`, `fix:`, `test:`, `docs:`), pushed to GitHub as work progresses.
- `main` always passes CI. Secrets are never committed.
- A change in scope or behaviour updates this document in the same commit.

## 12. Risks and walkthrough answers

| Risk | Mitigation |
|---|---|
| Host sleeps, or drops idle sockets | Always-on host, heartbeats, checked at first deployment |
| AI quota runs out during evaluation | Batching, two free providers with separate quotas, queued retries, templates as a stopgap |
| Slow AI delays chat | Short timeout, local filter first |
| Over-strict moderation blocks cricket slang | Labelled test set with cricket phrases |
| Evaluators' tests read the brief differently | Open questions below, tolerant inputs, extra fields only |

**How does a reconnecting fan get missed balls?** The client sends its last `seq`. The server buffers live balls for that socket, sends the stored balls after `seq`, then sends the buffer without duplicates.

**How do you stop the AI from inventing stats?** It never produces them. It selects a typed query, code computes the result, and any answer with a number or name outside that result is discarded for a template.

**What breaks first at 100,000 fans?** Fan-out, and chat before balls. One ball at about 500 bytes is roughly 50 MB per delivery across all sockets, which can be spread over more hub instances. Chat multiplies its message rate by the audience: 100 messages a second would be 10 million sends a second. Chat needs sampling, batching or smaller rooms. Next is a reconnect storm, when a network blip sends everyone to the database for replay. Jittered backoff and an in-memory buffer of recent balls absorb it. These are estimates to be tested, not measurements.

## 13. Open questions

Work can start on the proposed defaults. Question 1 needs an answer before the first deployment, and question 2 before the AI work.

| # | Question | Proposed default |
|---|---|---|
| 1 | VPS details: provider, region, CPU count, operating system, domain name? | Region in or near India, Ubuntu LTS, at least 2 CPUs |
| 2 | What limits do the owner's Gemini and Groq accounts show? Published figures disagree | Use the free tiers above, confirm limits in both consoles before the AI work, and adjust the batch size |
| 3 | Should "Ask the match" need a login? The brief does not say | Yes, to protect the AI quota |
| 4 | Does "3 for the next one" mean either neighbour, or only the next bucket up? | Either neighbour |
| 5 | Are over numbers 0-based or 1-based in the tests? | 1-based, and the same in ball messages and predictions |
| 6 | What should `/simulate` do on `demo`, which is always live? | Make sure it is running and return its status. It never stops the demo |
| 7 | How will evaluators test admin access? | Give them a seeded admin account privately, not in the repository |
