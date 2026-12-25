# Architecture

How Krikbuzz Live works, what it stores, and what was given up for what. Details are in the [system design](docs/SYSTEM_DESIGN.md), [database design](docs/DATABASE.md) and [API design](docs/API.md).

## Diagram

```mermaid
flowchart TB
  web["&nbsp;&nbsp;&nbsp;Web app (React)&nbsp;&nbsp;&nbsp;"]

  subgraph server["Node server, 1 or more instances"]
    api["&nbsp;&nbsp;&nbsp;HTTP API&nbsp;&nbsp;&nbsp;"]
    hub["&nbsp;&nbsp;&nbsp;WebSocket hub&nbsp;&nbsp;&nbsp;"]
    sim["&nbsp;&nbsp;&nbsp;Ball simulator&nbsp;&nbsp;&nbsp;"]
    ai["&nbsp;&nbsp;&nbsp;AI worker&nbsp;&nbsp;&nbsp;"]
  end

  pg[("&nbsp;&nbsp;&nbsp;Postgres&nbsp;&nbsp;&nbsp;")]
  redis[("&nbsp;&nbsp;&nbsp;Redis&nbsp;&nbsp;&nbsp;")]
  llm["&nbsp;&nbsp;&nbsp;Gemini, Groq&nbsp;&nbsp;&nbsp;"]

  web -->|HTTP| api
  web -->|WebSocket| hub
  api --> pg
  api -->|ask, moderation| llm
  api -->|chat, rate limits| redis
  hub -->|replay| pg
  sim -->|1. store ball| pg
  sim -->|2. own fans| hub
  sim -->|2. other instances| redis
  redis --> hub
  ai --> pg
  ai --> llm
```

It is one application whose parts are separate modules. However many instances run, a Postgres advisory lock lets only one of them bowl.

## The main flows

- **A ball:** the simulator stores the ball and the new scorecard in one transaction, and only then sends it to fans. Anything a fan has seen can therefore be replayed.
- **A reconnect:** the client sends its last `seq`. The hub first starts holding live balls for that fan, then sends the stored balls after `seq`, then the held ones without repeats. Holding first closes the gap in which a ball could be lost.
- **A prediction:** saving one locks the same match row as storing a ball. It is saved before the over starts or refused with 409, never in between.
- **A chat message:** rate limit, then word filter, then AI, then it is stored and sent. If the AI does not answer within 2.5 s, the word filter decides, and the AI checks the message later.
- **Ask and commentary:** code works out the facts from stored balls and the AI only phrases them. Code then checks the numbers and player names it wrote. A commentary line that fails is not used, and a failed answer is replaced by the facts themselves.

## Data model

```mermaid
erDiagram
  matches ||--o{ match_runs : "is played as"
  match_runs ||--o{ balls : contains
  balls ||--o| commentary : "is described by"
  match_runs ||--o{ innings_summaries : has
  matches ||--o{ predictions : "is predicted in"
  users ||--o{ predictions : makes
  users ||--o{ chat_messages : sends
  matches ||--o{ chat_messages : has
  matches ||--o{ push_subscriptions : alerts
```

| Table | Holds | Key rule |
|---|---|---|
| `matches` | One row per match, with the latest `seq` | This row is the lock for balls and predictions |
| `match_runs` | Each playing of the looping demo, with its full scorecard | Unique `run_no` per match |
| `balls` | Every delivery, exactly as fans receive it | Primary key `(match_id, seq)`. `seq` rises by 1 and never resets |
| `users` | Accounts, with an argon2id password hash and a role | Unique email. Signing up always creates a `fan` |
| `predictions` | Bucket, status and points | Unique per fan, run, innings and over |
| `chat_messages` | Allowed messages, and whether the AI has checked them | Blocked messages are not stored |
| `commentary` | One line per ball | Separate from the ball, so a slow AI never delays it |
| `innings_summaries` | A summary and 3 highlights | One per innings of a run |
| `push_subscriptions` | Devices that want wicket alerts | Unique per match and device |

## Trade-offs

| Choice | Gained | Given up |
|---|---|---|
| Store a ball before sending it | No fan sees a ball that cannot be replayed | If Postgres is down, play stops |
| Plain `ws`, not Socket.IO | Any WebSocket client works, as the brief requires | Reconnect and heartbeats are our own code |
| One application, not services | Simple to run and to test | The parts cannot be scaled separately |
| Redis only as a shortcut | Losing Redis loses no ball | Without it, balls reach other instances up to about a second later, and chat stays on its own instance |
| Store the scorecard as well as the balls | A match loads from one row | The same facts are stored twice. Tests check that they agree |
| Keep every ball forever | `since=0` returns every ball | Roughly 1 GB a month |
| Commentary after the ball, in batches | The feed never waits, and free AI limits are enough | The AI's line comes some seconds later. A plain one stands until then |
| Check the AI's words with code | An invented number or name is caught | Some good lines are refused. A true number tied to the wrong player can still pass |
| Let chat through when the AI is away | An AI failure does not stop the chat | Subtle abuse can be visible until the later check |
| Free AI tiers | No cost | About 200 chat checks a day. After that, the word filter works alone |
| Login tokens that last 7 days, with no session table | Any instance can check a login | A stolen token cannot be cancelled on its own. Roles are still read from the database on every request |

## What breaks first at 100,000 fans

These are estimates, not measurements. **Chat** breaks first, because 100 messages a second would mean 10 million sends a second. It would need smaller rooms or batching. Next is **sending balls**, about 50 MB per ball, which more hub instances can share. Third are **mass reconnects**, which all read from Postgres at once. Random delays already spread them, and a buffer of recent balls in memory would absorb most of the rest.
