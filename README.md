# Krikbuzz Live

A real-time cricket match centre: live scoreboard, ball-by-ball feed, over predictions, fan chat, and AI commentary and Q&A grounded in the match data.

**Live link:** not deployed yet.

- [Architecture](ARCHITECTURE.md): diagram, data model and trade-offs
- [Product requirements](docs/PRD.md): scope, milestones and open questions
- [System design](docs/SYSTEM_DESIGN.md): architecture, tech stack and key flows
- [API design](docs/API.md): HTTP endpoints and WebSocket messages
- [Database design](docs/DATABASE.md): tables, constraints and locking
- [Design system](apps/web/DESIGN.md): colours, type, layout and components

## Run it locally

You need Node 26 and Docker.

```sh
npm install
cp .env.example .env
# Fill in AUTH_SECRET in .env (the file says how), then:
npm run db:up     # Postgres and Redis in Docker
npm run dev       # API on :4000, web on http://localhost:5173
```

For wicket alerts, also create a key pair with `npx web-push generate-vapid-keys` and put it in `.env`. They only work in the built app.

Migrations run when the server starts. If port 4000 is taken, change `PORT` in `.env`; the web app follows it. Redis is optional: without `REDIS_URL` one server works on its own.

## Test logins

| Role | Email | Password |
|---|---|---|
| Fan | `demo.fan@example.com` | `demo-fan-password` |
| Admin | Sent privately with the submission | |

The fan account is public on purpose and has no special rights. The server creates it at startup from `DEMO_FAN_EMAIL` and `DEMO_FAN_PASSWORD`. Everyone who uses it shares its limits and predictions, so sign up for an account of your own to test those.

This repository is public, so the admin password is not in it. When you run the app yourself, choose one with `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env`.

## Feature status

| | Feature | Status |
|---|---|---|
| M1 | Sign up, login, and fan and admin roles checked on the server | Built |
| M2 | Every ball stored with a sequence number, and a full scorecard | Built |
| M3 | Live balls over WebSocket, with replay after a reconnect | Built. The 50-fan test passes in CI, and still has to be run on a live link |
| M4 | Over predictions with locking, scoring and a live leaderboard | Built |
| M5 | Fan chat with a rate limit and AI moderation | Built. The free AI tier allows about 200 checks a day, then the word filter works alone |
| M6 | AI commentary for every ball, and Ask the match | Built. A plain line stands until the AI's is ready, or if it fails the fact check |
| M7 | Phone and desktop layouts, light and dark, loading, empty and error states, keyboard and screen reader support | Built |
| G1 | Several servers linked by Redis | Built |
| G2 | AI innings summary with 3 highlights | Built |
| Bonus | Offline scorecard in an installable app | Built. Needs HTTPS or localhost |
| Bonus | Notifications for wickets | Built. Needs HTTPS or localhost, and a browser with web push |
| Bonus | Ask the match by voice | Built. Needs a browser with speech recognition, such as Chrome |
| | Public deployment | Not done yet |

## Commands

| Command                           | What it does                                                                    |
| --------------------------------- | ------------------------------------------------------------------------------- |
| `npm run lint` / `npm run format` | Check / fix style                                                               |
| `npm run typecheck`               | Type-check every package                                                        |
| `npm test`                        | Unit and integration tests (integration needs `db:up`)                          |
| `npm run test:contract`           | API contract tests against a running server. Set `TARGET_URL` to test another one, and `ADMIN_EMAIL` and `ADMIN_PASSWORD` to include the admin test |
| `npm run test:load` | 50 fans on a running server: speed, order and reconnects. Also uses `TARGET_URL` |
| `npm run test:e2e` | Browser and accessibility tests on a running server that serves the built web app. Needs Chrome. Also uses `TARGET_URL` |
| `npm run test:moderation` | Tries labelled chat messages on the real AI. Needs `GROQ_API_KEY` and uses about 4 of its daily requests |
| `npm run test:commentary` | Has the real AI describe 24 balls, and shows which lines pass the fact check. Needs `GEMINI_API_KEY` |
| `npm run test:ask` | Tries labelled questions on the real AI, including ones it must refuse. Takes a minute |
| `npm run test:scale` | Runs two linked servers and kills one while fans watch. Needs `db:up`, uses ports 4101 and 4102 and a database of its own |
| `npm run test:summary` | Has the real AI sum up 6 innings. Needs `GEMINI_API_KEY` |
| `npm run build` then `npm start`  | Serve web and API together on :4000                                             |

## Layout

| Path              | Contents                                    |
| ----------------- | ------------------------------------------- |
| `apps/server`     | Fastify API, database access and migrations |
| `apps/web`        | React client                                |
| `packages/shared` | Rules and types used by both                |
| `tests/contract`  | Black-box API tests                         |
| `tests/load`      | 50 connected fans                           |
| `tests/scale`     | Two servers linked by Redis                 |
| `tests/e2e`       | Browser tests                               |

The offline app needs the built version (`npm run build`), because `npm run dev` has no service worker.

Node runs the server's TypeScript directly, so only the web app has a build step.

## AI usage log

### Used to build it

| Tool | Used for |
|---|---|
| Claude Code with Claude Opus 5.6 | Wrote the code, tests and documents in this repository, working from the project brief and the owner's instructions. Its commits carry a `Co-Authored-By` line |
| Impeccable, a design plugin for Claude Code | Design guidance, two design reviews and `DESIGN.md` |
| Google Stitch | The owner's prototype, which the web app's design is built on |

| Date | Work done with AI | Decided or reported by the owner |
|---|---|---|
| 24 Dec 2026 | Requirements, repository, and API, database and system design | The brief outranks the PRD. Free AI tiers only. Separate design documents |
| 24 Dec 2026 | Scoring, simulator, WebSocket hub, login and roles | Asked how balls are stored, and why one comes every 2.5 s, before going on |
| 24 Dec 2026 | Web app, first version and then a rebuild | Replaced the first design with their own Stitch prototype. Asked for the theme button |
| 24 Dec 2026 | Predictions, chat, commentary and Ask | Found that Ask kept repeating the same answer. It was redesigned to answer from facts |
| 24 Dec 2026 | Redis link, innings summaries, offline app, alerts and voice | Questioned how two simulators avoid contradicting each other |
| 25 Dec 2026 | Clear messages where a browser lacks voice or alerts | Found both missing in the Helium browser |
| 25 Dec 2026 | Check before submission, `ARCHITECTURE.md`, this log and the demo fan account | Supplied the submission checklist |

### Used by the app

| Job | Models, in order | What keeps it honest |
|---|---|---|
| Commentary and innings summaries | `gemma-4-26b-a4b-it`, `gemini-3.1-flash-lite` | Code refuses numbers and names that are not in the match data |
| Ask the match | `gemini-3.5-flash-lite`, `openai/gpt-oss-120b`, `gemini-3.1-flash-lite`, `openai/gpt-oss-20b` | The same check. A failed answer is replaced by the facts |
| Chat moderation | `openai/gpt-oss-safeguard-20b`, `openai/gpt-oss-20b` | A word filter runs first, and decides alone when the AI is away |

The AI gets match data, questions and chat text, but no account names, emails or IDs. The tests that use real models are in [`tests/ai`](tests/ai).
