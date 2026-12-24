# Database design

PostgreSQL 18. The database is the source of truth: anything a fan has seen can be read back from it.

**Status:** ✅ built. 📝 designed, not built yet, so details may still change.

Tables are created by numbered SQL files in [`apps/server/src/db/migrations`](../apps/server/src/db/migrations), which run when the server starts. A migration that has been pushed is never edited; changes go in a new file.

## Diagram

```mermaid
erDiagram
  matches ||--o{ match_runs : "is played as"
  matches ||--o{ balls : has
  match_runs ||--o{ balls : contains
  balls ||--o| commentary : "is described by"
  match_runs ||--o{ innings_summaries : has
  match_runs ||--o{ predictions : "is predicted in"
  users ||--o{ predictions : makes
  users ||--o{ chat_messages : sends
  matches ||--o{ chat_messages : has
  matches ||--o{ push_subscriptions : "alerts"

  matches {
    text id PK
    text home_team
    text away_team
    text status
    bigint last_seq
    bigint current_run_id FK
  }
  match_runs {
    bigint id PK
    text match_id FK
    int run_no
    jsonb state
    timestamptz completed_at
  }
  balls {
    text match_id PK, FK
    bigint seq PK
    bigint run_id FK
    smallint innings
    smallint over
    jsonb data
  }
  users {
    uuid id PK
    text email UK
    text password_hash
    text name
    text role
  }
  predictions {
    bigint id PK
    uuid user_id FK
    bigint run_id FK
    smallint innings
    smallint over
    text bucket
    text status
    smallint points
  }
  chat_messages {
    bigint id PK
    text match_id FK
    uuid user_id FK
    text body
    bigint ball_seq FK
    text status
  }
  commentary {
    text match_id PK, FK
    bigint seq PK, FK
    text body
    text source
  }
  push_subscriptions {
    bigint id PK
    text match_id FK
    text endpoint
    text p256dh
    text auth
  }
  innings_summaries {
    bigint run_id PK, FK
    smallint innings PK
    text summary
    jsonb highlights
    text source
  }
```

## Tables

### ✅ `matches`

One row per match. The demo is the row with id `demo`.

| Column | Type | Notes |
|---|---|---|
| `id` | text | Primary key |
| `home_team`, `away_team` | text | |
| `status` | text | `upcoming`, `live` or `completed` |
| `last_seq` | bigint | `seq` of the latest ball. Never decreases |
| `current_run_id` | bigint | The run being played. Null before the first ball |
| `created_at` | timestamptz | |

This row is also the match's lock. See [Consistency](#consistency).

### ✅ `match_runs`

One playing of a match. The demo adds a run each time a match ends.

| Column | Type | Notes |
|---|---|---|
| `id` | bigint | Primary key, generated |
| `match_id` | text | → `matches` |
| `run_no` | integer | 1, 2, 3… Unique per match |
| `state` | jsonb | The full scorecard after the latest ball |
| `started_at`, `completed_at` | timestamptz | `completed_at` is null while in play |

Without runs, a fan who predicted over 5 once could never predict over 5 of the demo again.

### ✅ `balls`

One row per delivery. Rows are only ever added.

| Column | Type | Notes |
|---|---|---|
| `match_id`, `seq` | text, bigint | Primary key |
| `run_id` | bigint | → `match_runs` |
| `innings`, `over` | smallint | Copied out of `data` for lookups |
| `data` | jsonb | The complete [ball message](API.md#ball) |
| `created_at` | timestamptz | |

Indexes: the primary key serves replay (`seq > since`, in order). `(run_id, innings, over)` finds the balls of one over.

### ✅ `users`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid | Primary key |
| `email` | text | Unique. Always stored in lowercase |
| `password_hash` | text | argon2id |
| `name` | text | Shown in chat and on the leaderboard |
| `role` | text | `fan` or `admin`, default `fan` |
| `created_at` | timestamptz | |

### ✅ `predictions`

| Column | Type | Notes |
|---|---|---|
| `id` | bigint | Primary key |
| `user_id`, `match_id` | uuid, text | → `users`, → `matches` |
| `run_no` | integer | Which playing of the match. Not a link to `match_runs`, because the next run can be predicted before it exists |
| `innings`, `over` | smallint | |
| `bucket` | text | `0-5`, `6-10` or `11+` |
| `status` | text | `pending`, `scored` or `void` |
| `points` | smallint | 10, 3 or 0. Null until scored |
| `created_at` | timestamptz | |

Unique on `(user_id, match_id, run_no, innings, over)`. Two partial indexes: waiting predictions, for scoring, and scored ones, for the leaderboard. The leaderboard is a query over this table, so it cannot disagree with it.

### ✅ `chat_messages`

| Column | Type | Notes |
|---|---|---|
| `id` | bigint | Primary key |
| `match_id`, `user_id` | text, uuid | → `matches`, → `users` |
| `body` | text | 1 to 300 characters |
| `ball_seq` | bigint | → `balls`. The latest ball when it was sent |
| `status` | text | `visible` or `removed` |
| `moderated_by` | text | `ai`, or `local` if the AI was down. `local` rows are checked again later |
| `created_at` | timestamptz | |

Two partial indexes: visible messages by match, and those waiting for an AI check. Blocked messages are not stored.

### ✅ `commentary`

Primary key `(match_id, seq)`, which also references the ball. Holds `body`, `source` (`ai` or `template`) and `refused`, the number of AI lines that did not match the ball. It is separate from `balls` because a line may be replaced, while a ball never changes.

The plain line is stored in the same transaction as its ball. The `template` rows are therefore the list of balls still waiting for the AI, which survives restarts and outages. A partial index covers them.

### ✅ `innings_summaries`

Primary key `(run_id, innings)`. Holds `summary`, `highlights` (a list of 3, enforced by a check), `source` and `refused`, which work as in `commentary`. The plain version is stored in the same transaction as the last ball of the innings.

### ✅ `push_subscriptions`

Devices that want wicket alerts. `endpoint` is the device's address at its browser's push service, and `p256dh` and `auth` encrypt what is sent there. Unique on `(match_id, endpoint)`. There is no link to `users`, because alerts need no login. A row is deleted when the push service says that the device is gone.

### ✅ `schema_migrations`

The migration files already applied.

## Consistency

**Storing a ball** is one transaction:

1. Lock the `matches` row (`SELECT ... FOR UPDATE`).
2. Take `last_seq + 1`, and score the ball against `match_runs.state`.
3. Insert the ball and its plain line of commentary, then update `state` and `last_seq`.
4. Commit. Only then is the ball broadcast.

The lock allows one ball at a time, so `seq` has no gaps or repeats. If anything fails, nothing is saved and the number is used by the next attempt.

**Storing a prediction** takes the same lock, then reads the scorecard, checks that the over has not started, and inserts. A prediction is therefore saved either before the over's first ball or not at all. The scorecard is read in a second statement, because a statement that waited for the lock would still see the version from before the wait. The lock is not a shared one: a steady stream of shared locks could keep a ball waiting.

**Scoring predictions** happens after a ball has been sent, never in its transaction. Each pass settles every waiting prediction whose over is done, so a pass that fails is made good by the next, and running it twice changes nothing.

**Rules the database enforces**

| Rule | How |
|---|---|
| ✅ No two balls share a `seq` | Primary key |
| ✅ One simulator across all servers | Advisory lock, released if its connection drops |
| ✅ Each migration runs once | Advisory lock and `schema_migrations` |
| ✅ One prediction per fan per over | Unique constraint |
| ✅ One account per email | Unique constraint, and a check that it is lowercase |

## Design decisions

- **The ball is stored as the exact JSON fans receive.** Replay needs no conversion, so a replayed ball cannot differ from the live one. The few columns needed for lookups are stored beside it.
- **The scorecard is stored as well as the balls.** Loading a match reads one row instead of replaying up to 240 or more. Tests replay the balls and check they give the same scorecard.
- **`bigint` for `seq`,** because it never resets.

## Size

A ball is about 440 bytes of JSON, or about 625 bytes as a stored row (measured on a small sample). At one ball every 2.5 s, that is about 34,500 balls and roughly 25 MB a day with indexes. Allowing for commentary, plan for about 1 GB a month.

Every ball is kept, because `since=0` must return them all. `match_runs.state` is rewritten on every ball, which leaves old row versions behind for Postgres's autovacuum to clear. Watch this once deployed.
