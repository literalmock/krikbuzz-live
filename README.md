# Krikbuzz Live

A real-time cricket match centre: live scoreboard, ball-by-ball feed, over predictions, fan chat, and AI commentary and Q&A grounded in the match data.

**Status:** the `demo` match plays non-stop. Every ball is scored, stored and sent live over WebSocket, with replay after a reconnect. The web app has the live score, ball-by-ball feed, full scorecard, over predictions with a live leaderboard, fan chat with AI moderation, AI commentary for every ball, Ask the match by text or voice, an AI summary with three highlights when an innings ends, sign up and login, on phones and desktops, in light and dark. Several servers can share the load, linked by Redis. The app can be installed, and shows the last score without a network, and can send a notification when a wicket falls.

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
