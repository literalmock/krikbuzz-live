# API design

The reference for the HTTP and WebSocket API. Paths and required fields come from the project brief and must not change. Extra response fields are allowed.

**Status:** ✅ built and tested. 📝 designed, not built yet, so details may still change.

## Overview

| Status | Method and path | Access | Purpose |
|---|---|---|---|
| ✅ | [`GET /api/health`](#health) | Public | Is the server running? |
| ✅ | [`GET /api/ready`](#health) | Public | Can it reach the database? |
| ✅ | [`POST /api/auth/signup`](#auth) | Public | Create a fan account |
| ✅ | [`POST /api/auth/login`](#auth) | Public | Get a token |
| ✅ | [`GET /api/auth/me`](#auth) | Logged in | Who am I? |
| ✅ | [`GET /api/matches`](#matches) | Public | List matches with scores |
| ✅ | [`GET /api/matches/:id`](#matches) | Public | One match with its full scorecard |
| ✅ | [`GET /api/matches/:id/balls?since=<seq>`](#balls) | Public | Every ball after `seq` |
| ✅ | [`WS /ws?matchId=<id>&since=<seq>`](#websocket) | Public | Missed balls, then live ones |
| ✅ | [`POST /api/matches/:id/predictions`](#predictions) | Logged in | Predict an over |
| ✅ | [`GET /api/matches/:id/predictions/me`](#predictions) | Logged in | My predictions |
| ✅ | [`GET /api/matches/:id/leaderboard`](#leaderboard) | Public | Top predictors |
| ✅ | [`GET /api/matches/:id/chat`](#chat) | Public | Recent messages |
| ✅ | [`POST /api/matches/:id/chat`](#chat) | Logged in | Send a message |
| ✅ | [`POST /api/matches/:id/ask`](#ask-the-match) | Logged in | Ask about the match |
| ✅ | [`GET /api/push/key`](#wicket-alerts) | Public | The key to subscribe with |
| ✅ | [`POST /api/matches/:id/push`](#wicket-alerts) | Public | Send this device wicket alerts |
| ✅ | [`DELETE /api/matches/:id/push`](#wicket-alerts) | Public | Stop sending them |
| ✅ | [`POST /api/matches/:id/simulate`](#simulator-control) | Admin | Control the simulator |

`ready`, `auth/me`, `matches/:id`, `predictions/me` and `GET chat` are additions to the brief that the UI or operations need.

## Conventions

- Requests and responses are JSON. Times are ISO 8601 in UTC.
- Logged-in requests send `Authorization: Bearer <token>`.
- The demo match has the id `demo`.
- Overs and innings are numbered from 1 everywhere.

Every error has the same shape. `code` is for programs and does not change; `message` is for people.

```json
{ "error": { "code": "MATCH_NOT_FOUND", "message": "Match not found" } }
```

| HTTP | Meaning | Codes |
|---|---|---|
| 400 | Invalid input | ✅ `INVALID_SINCE`, `INVALID_INPUT` |
| 401 | Missing or invalid login | ✅ `UNAUTHENTICATED`, `INVALID_CREDENTIALS` |
| 403 | Not allowed for this role | ✅ `FORBIDDEN` |
| 404 | Does not exist | ✅ `NOT_FOUND`, `MATCH_NOT_FOUND` |
| 409 | Conflicts with current state | ✅ `EMAIL_TAKEN`, `PREDICTION_LOCKED`, `ALREADY_PREDICTED` |
| 422 | Blocked by moderation | ✅ `MESSAGE_BLOCKED` |
| 429 | Too many requests, with a `Retry-After` header | ✅ `RATE_LIMITED` |
| 500 | Server fault. Details are logged, never returned | ✅ `INTERNAL` |
| 503 | Database unreachable, or alerts not set up | ✅ `DATABASE_UNAVAILABLE`, `PUSH_UNAVAILABLE` |

Requests the web framework rejects itself, such as malformed JSON, return 400 with a code starting `FST_`.

## Health

✅ `GET /api/health` always returns exactly `{ "status": "ok" }` while the process runs.

✅ `GET /api/ready` returns the same, or 503 if the database cannot be reached.

## Auth

✅ `POST /api/auth/signup` returns 201

```json
{ "email": "fan@example.com", "password": "at least 8 characters", "name": "Asha" }
```

✅ `POST /api/auth/login` takes `email` and `password`, and returns 200. Both respond with:

```json
{ "token": "...", "user": { "id": "...", "email": "fan@example.com", "name": "Asha", "role": "fan" } }
```

- Signup always creates a `fan`. A `role` in the request is ignored.
- A failed login gives the same 401 whether or not the email exists.
- Passwords are 8 to 200 characters and names 1 to 50. Emails ignore case.
- Tokens last 7 days.
- Limits: 300 signups and logins per address in 10 minutes, and 10 failed logins per address and account in 15 minutes.
- Errors: 400, 401 (login), 409 `EMAIL_TAKEN` (signup), 429.

✅ `GET /api/auth/me` returns `{ "user": {...} }` for the token sent, so the app can restore a session.

## Matches

✅ `GET /api/matches`

```json
{
  "matches": [
    {
      "id": "demo",
      "homeTeam": "Mumbai Monsoons",
      "awayTeam": "Chennai Comets",
      "status": "live",
      "seq": 7,
      "run": 1,
      "innings": 1,
      "battingTeam": "Mumbai Monsoons",
      "score": { "runs": 11, "wickets": 1, "overs": "1.1", "runRate": 9.43, "target": null },
      "result": null
    }
  ]
}
```

| Field | Meaning |
|---|---|
| `seq` | The latest ball included in this response |
| `run` | Which playing of the match this is. The demo starts a new run when a match ends |
| `score.overs` | Cricket notation: `"6.3"` is 6 completed overs and 3 legal balls |
| `score.target` | Runs needed to win in the second innings, otherwise `null` |
| `result` | `{ "winner": "...", "text": "... won by 5 runs" }` when finished. `winner` is `null` for a tie |

`run`, `innings`, `battingTeam` and `score` are `null` until the first ball.

✅ `GET /api/matches/:id` returns `{ "match": {...} }` with the same fields plus `state`, the full scorecard: teams, and for each innings the batters, bowlers, extras, over totals and who is at the crease. It also has `previousResult`, the `result` of the match played before this one, or `null`. The type is `MatchState` in [`packages/shared/src/match.ts`](../packages/shared/src/match.ts).

`state` and `seq` always belong together. A client can load this once, then connect with that `seq` and apply each new ball using the shared `applyBall` function. When a ball arrives with a different `run`, a new match has begun and the client loads the match again.

## Balls

✅ `GET /api/matches/:id/balls?since=<seq>` returns `{ "balls": [...] }`: every stored ball with a higher `seq`, oldest first.

- `since` defaults to 0, which returns every ball since launch. The response is streamed, so its size does not affect server memory.
- A `since` at or beyond the latest ball returns an empty list.
- Errors: 400 `INVALID_SINCE`, 404 `MATCH_NOT_FOUND`.

### Ball

The same object is stored, returned here and sent over the WebSocket.

```json
{
  "type": "ball",
  "seq": 7,
  "matchId": "demo",
  "run": 1,
  "innings": 1,
  "over": 2,
  "ballInOver": 1,
  "legal": true,
  "battingTeam": "Mumbai Monsoons",
  "striker": "Devrat Solane",
  "nonStriker": "Ishan Varekar",
  "bowler": "Dinesh Oviyan",
  "runs": { "batter": 1, "extras": 0, "total": 1 },
  "extraType": null,
  "wicket": null,
  "score": { "runs": 11, "wickets": 1, "overs": "1.1", "runRate": 9.43, "target": null },
  "ts": "2026-12-24T03:10:01.847Z"
}
```

| Field | Meaning |
|---|---|
| `seq` | Rises by exactly 1 per ball and never resets, even when a new match starts |
| `over` | From 1. The same number the predictions API uses |
| `ballInOver` | From 1. A ball bowled again after a wide or no-ball keeps its number |
| `legal` | `false` for wides and no-balls, which do not count towards the over |
| `extraType` | `wide`, `noball`, `bye`, `legbye` or `null` |
| `wicket` | `null`, or `{ kind, playerOut, fielder }`. `kind` is `bowled`, `caught`, `lbw`, `stumped` or `runout` |
| `score` | The score after this ball |

## Innings summaries

✅ `GET /api/matches/:id/summaries` returns the latest two finished innings, newest first. They can be from this match or the one before.

```json
{
  "summaries": [
    {
      "run": 1,
      "innings": 1,
      "battingTeam": "Mumbai Monsoons",
      "score": "182/4",
      "summary": "Mumbai Monsoons reached 182/4 in their 20 overs. ...",
      "highlights": ["...", "...", "..."],
      "source": "ai"
    }
  ]
}
```

There are always 3 highlights. `source` is `template` for the summary taken from the scorecard, which stands until the AI has written one.

## WebSocket

✅ `/ws?matchId=<id>&since=<seq>`

1. The server sends every stored ball after `since`, in order.
2. It sends one `ready` message, which means you have caught up.
3. It then sends live balls as they happen, with no gap or repeat between the two.

To reconnect, use the `seq` of the last ball received. Without `since`, only live balls are sent.

Each message is one JSON object with a `type`. Clients must ignore types they do not know.

| `type` | Content |
|---|---|
| `ball` | A [ball](#ball) |
| `ready` | Nothing else. Sent once per connection, after the stored balls. It has no `seq`, so only balls are numbered |
| `commentary` | `{ seq, text, source }`: the AI's line for that ball, some seconds after it. `source` is `ai` |
| `chat` | `{ id, user: { name }, text, ball, ts }` |
| `chat_removed` | `{ id }`: hide this message, which a later AI check blocked |
| `leaderboard` | `{ run, leaderboard: [...] }`, after an over is scored |
| `innings_summary` | An [innings summary](#innings-summaries): once when the innings ends, and again when the AI has written a better one |
| `reload` | Nothing else. Messages other than balls may have been missed, so load them again over HTTP |

Only balls have a match `seq` that is replayed. After reconnecting, a client reloads chat, commentary, the innings summary and the leaderboard over HTTP.

The server pings idle connections. A connection is closed with 4400 for bad parameters, 4404 for an unknown match, 1013 when the client is too slow or a replay failed, or 1001 when the server is restarting. After 1013 or 1001, reconnect with the last `seq`. Fans send chat over HTTP; anything sent on the socket is ignored.

## Predictions

✅ `POST /api/matches/:id/predictions`

```json
{ "innings": 1, "over": 8, "bucket": "6-10" }
```

`bucket` is `0-5`, `6-10` or `11+`: all runs in the over, extras included. Returns 201:

```json
{ "prediction": { "run": 1, "innings": 1, "over": 8, "bucket": "6-10", "status": "pending", "points": null } }
```

- An over locks when its first delivery is stored, even if that is a wide: 409 `PREDICTION_LOCKED`.
- One prediction per fan per over, which cannot be changed: 409 `ALREADY_PREDICTED`.
- 10 points for the right bucket, 3 for a neighbouring one, otherwise 0. An over never bowled becomes `void`.
- At most 60 attempts a minute per fan: 429.
- Other errors: 400, 401, 404.

`run` is optional. Without it, the prediction is for the match being played, or for the next one once that has ended. Send the current `run` plus 1 to predict the next match early. The next match starts within seconds, so this is how its first over can be predicted in time.

✅ `GET /api/matches/:id/predictions/me` returns `{ "predictions": [...] }` for the current run, and any already made for the next one. Newest over first.

## Leaderboard

✅ `GET /api/matches/:id/leaderboard` covers the current run and lists the best 50 fans. Equal points are ordered by exact hits. If those are equal too, the fans share a rank. `predictions` counts those scored so far.

```json
{ "run": 1, "leaderboard": [{ "rank": 1, "name": "Asha", "points": 43, "exact": 4, "predictions": 6 }] }
```

## Chat

✅ `POST /api/matches/:id/chat` with `{ "text": "What a catch!" }`, 1 to 300 characters. Returns 201 `{ "message": { "id": "...", "user": { "name": "Asha" }, "text": "...", "ball": "18.4", "ts": "..." } }` and sends it to everyone watching. `ball` is the latest ball at that moment, or null before the first one.

- More than 5 messages in 10 seconds: 429. Blocked messages count too.
- Abuse, links and phone numbers: 422 `MESSAGE_BLOCKED`.
- The answer can take up to 2.5 s, while the AI checks the message.
- Other errors: 400, 401, 404.

✅ `GET /api/matches/:id/chat` returns `{ "messages": [...] }`: the latest 50, oldest first.

## Ask the match

✅ `POST /api/matches/:id/ask` with `{ "question": "Who is the top scorer?" }`, 1 to 300 characters:

```json
{ "answer": "Aarav Kulmi is the top scorer with 10 runs from 4 balls." }
```

The answer is specific to the question, such as "Kulmi and Solane batted in over 1." For follow-up questions, `history` can hold up to 5 earlier ones, oldest first: `[{ "question": "...", "answer": "..." }]`.

A question the match data cannot answer still returns 200, with an answer that says so. A fan can ask 10 questions a minute. Errors: 400, 401, 404, 429.

## Commentary

✅ `GET /api/matches/:id/commentary?since=<seq>` returns `{ "commentary": [{ "seq": 120, "text": "...", "source": "ai" }] }`: the lines for balls after `since`, oldest first, at most the latest 500. Every ball has a line from the moment it is stored. `source` is `template` for a plain description, until the AI has written a better one.

## Wicket alerts

Alerts use the Web Push standard and belong to a device, not to an account.

✅ `GET /api/push/key` returns `{ "publicKey": "..." }`, or `null` if this server does not send alerts.

✅ `POST /api/matches/:id/push` takes the browser's `PushSubscription` as it is, and returns 201 `{ "subscribed": true }`. Sending the same one again changes nothing.

```json
{ "endpoint": "https://fcm.googleapis.com/fcm/send/...", "keys": { "p256dh": "...", "auth": "..." } }
```

✅ `DELETE /api/matches/:id/push` with `{ "endpoint": "..." }` returns `{ "subscribed": false }`, also if it was not subscribed.

- `endpoint` must be at the push service of Chrome, Edge, Firefox or Safari. Any other address gets 400.
- Limit: 60 requests per address in a minute.
- Errors: 400, 404 (`POST`), 429, 503 `PUSH_UNAVAILABLE` (`POST`).

The push message holds `{ "title": "Wicket! Chennai Comets 24/2", "body": "Aarav Kulmi caught by Devrat Solane. 1.3 overs." }`.

## Simulator control

✅ `POST /api/matches/:id/simulate`, admin only, no body needed. Returns `{ "matchId": "demo", "status": "running", "seq": 1112 }`. The demo always plays and restarts itself after a failure, so this only reports on it: `status` is `starting` if no ball was bowled in the last 5 seconds. It never stops the demo. Errors: 401 without a token, 403 for fans, 404.
