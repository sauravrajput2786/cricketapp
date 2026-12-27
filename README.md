# Krikbuzz Live

A real-time cricket match centre: live score, ball-by-ball feed, predictions, leaderboard, fan chat and "Ask the match".
A simulator plays an endless demo match with id `demo`, one ball every 2.5 seconds.

**Stack:** React, Vite, Tailwind, Node.js, Express, `ws`, MongoDB, Groq or Gemini, optional Redis.

## Run it

Needs Node 22 or newer.

```bash
cd Backend && npm install && cp .env.example .env   # then set JWT_SECRET and ADMIN_PASSWORD
npm run dev
```

```bash
cd frontend && npm install && npm run dev           # http://localhost:5173
```

Without `MONGODB_URI` the backend runs its own local MongoDB and saves to `Backend/.data`. Without an AI key
everything still works, using built-in commentary, a word filter and keyword matching.

Offline mode and wicket alerts only work in the built app: run `npm run build` in `frontend`, then open
http://localhost:4000.

## Admin panel

Open `/admin` and sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD`. Admins also get a link to it in the menu under
their name.

- **Matches:** make a match from two teams and 1 to 50 overs. Pick who bats first, up to the first ball. Start it, end it early or delete it. Up to 5 can be live
  at once, next to the demo.
- **Scoring:** automatic, or ball by ball by hand. Switch between them at any time. By hand you can also
  pick the bowler, the openers and each new batter, and say how a batter got out. Nobody bowls two overs in a row, or
  more than a fifth of the overs (4 in a 20-over match). A run out can have runs and either batter out. You can take
  back the last ball. Its `seq` is not used again, so the `seq` of an admin match can skip a number. The demo never does.
- **Teams:** 11 players each. The last 5 bowl. A match keeps its own copy, so later team changes don't affect it.
- **Users:** search accounts, change a name or role, set a new password, suspend or delete. Suspending or a new password
  signs the person out everywhere. Admins can't do these to themselves, so one admin always remains.
- **Chat:** search, delete messages, block a fan, close or clear the chat of a match.

The `demo` match always runs, so only its chat can be changed. Each match has its own feed, predictions, leaderboard and
chat, and its own link: `/?match=<id>`. Without a link, fans see a live admin match first, or else the demo.

## Test it

```bash
cd Backend
npm test                                        # unit, contract and realtime tests
TEST_REDIS_URL=redis://localhost:6379 npm test  # also the two-server tests
npm run load-test -- http://localhost:4000      # 50 fans, 1-second rule, reconnect replay
```

## API

Errors are `{ "error": "message" }`. "Token" means `Authorization: Bearer <token>`.

| Request | Who | Notes |
|---|---|---|
| `GET /api/health` | all | `{ "status": "ok" }` |
| `POST /api/auth/signup`, `/login` | all | returns `{ token, user }` |
| `GET /api/matches` | all | includes `score`, `lastSeq`, `nextOver` |
| `GET /api/matches/:id/balls?since=` | all | every ball after `seq` |
| `GET /api/matches/:id/scorecard` | all | batting, bowling, innings summaries |
| `POST /api/matches/:id/predictions` | token | `{ innings, over, bucket }` |
| `GET /api/matches/:id/predictions/me` | token | your last 20 |
| `GET /api/matches/:id/leaderboard` | all | top 50 |
| `GET`, `POST /api/matches/:id/chat` | token to post | 422 for abuse, 429 for too many |
| `POST /api/matches/:id/ask` | all | `{ question }` returns `{ answer }` |
| `POST /api/matches/:id/simulate` | admin | `{ balls: 1-36 }` |
| `WS /ws?matchId=&since=` | all | `ball`, `commentary`, `chat`, `chat-deleted`, `chat-cleared`, `leaderboard`, `summary`, `matches`, `heartbeat` messages |

These are for admins only and start with `/api/admin`:

| Request | Notes |
|---|---|
| `GET /overview` | counts for the first page |
| `GET`, `POST /matches` | `{ teamA, teamB, batsFirst, overs, auto }`, with team ids; `batsFirst` is 0 or 1 |
| `PATCH /matches/:id` | `overs`, `teamA` and `teamB` before the start; `batsFirst` before the first ball; `auto`, `chatOpen` |
| `POST /matches/:id/start`, `/end` | start can take `{ batsFirst }` |
| `POST /matches/:id/undo` | `{ seq }` of the last ball |
| `POST /matches/:id/ball` | `{ type, runs }`, plus optional `bowler`, `striker`, `nonStriker` names, and for a wicket `kind` and `out`; type is `run`, `wicket`, `wide`, `noball`, `bye` or `legbye` |
| `DELETE /matches/:id` | also deletes its balls, predictions and chat |
| `GET`, `POST /teams`; `PUT`, `DELETE /teams/:id` | `{ name, players }` |
| `GET /chat?matchId=&search=&before=` | 50 at a time, newest first |
| `DELETE /chat/:messageId`, `DELETE /matches/:id/chat` | one message, or all of a match |
| `GET /users?search=&show=&before=` | `show` is empty, `admin` or `suspended` |
| `PATCH /users/:id` | any of `name`, `role`, `suspended`, `password` |
| `DELETE /users/:id` | also deletes their predictions and chat |
| `GET /blocked`; `PUT`, `DELETE /users/:id/chat-block` | |

- **Overs start at 0**, matching the score: ball 0.4 is in over `0`. `nextOver` in `/api/matches` is the next one to predict.
- Only the next over can be predicted. The current over, past overs and later overs get a 409. In the last over of a
  match, the next one is the first over of the next match.
- `game` is an optional prediction field. If sent, it must be the match number in `nextOver`.

## How it works

**Balls.** `engine/scoring.js` holds the cricket rules and nothing else. Each ball is saved with a unique `seq` before it
is sent. On restart the match is rebuilt by replaying its saved balls.

**How a returning fan gets missed balls.** The app reconnects with the last `seq` it saw. The server first adds the fan
to the match and holds new messages for them. It sends every saved ball after `seq`, then the held ones, and skips any
already sent. The last 500 balls are kept in memory, so most fans are caught up at once without the database. So there is no gap, no repeat, and old balls always come first. If a server misses an event, it sees the
jump in `seq` and loads the missing balls from the database.

**Predictions.** The lock is checked before saving and again after, so a ball bowled in between still locks the over. A
unique index allows one prediction per fan per over. Scoring can run twice without changing the result, and picks up
anything left over from a restart. If an innings ends mid-over, that over is scored on the runs made. Overs never bowled
are cancelled.

**How the AI is stopped from inventing stats.**
- *Ask:* the AI only picks a topic and a player. Code works out the answer from saved balls and writes the sentence, so
  the AI never writes a number. Anything else is refused.
- *Commentary and summaries:* every number and name in the AI's text must be in the facts it was given. Lines that fail
  are replaced with built-in text.
- *Phrase book:* AI free plans allow few requests (Groq: 100 a day for each model), and one match has more balls than
  that. So one request, at most every 2 hours and only while someone is watching, writes about 70 lines with gaps like
  `{striker}`. Code checks each line, then fills in the names and runs, so every ball can have an AI line. Wickets, fours
  and sixes in admin matches also get their own request while enough are left.
- The ball is always sent first. A slow or broken AI can't delay it.

**Chat.** Five messages per 10 seconds per fan, then a word filter, then the AI. If the AI is down, the word filter decides.

**More than one server.** Set `REDIS_URL`. Events go through Redis pub/sub. A lease in MongoDB lets only one server run
the simulators, and another takes over within seconds if it dies.

**What breaks first at 100,000 fans.**
1. *Sending.* One Node process can't send each ball to 100,000 sockets in a second. Run many servers behind a load
   balancer, all fed by Redis.
2. *Reconnect storms.* When a network drops, everyone returns at once. Retries are spread out and recent balls come from
   memory, but opening 100,000 secure connections together still needs many servers.
3. *Chat.* Every message goes to every fan. It would need rooms or sampling.
4. *Leaderboard.* It is added up from all predictions after each over. It would need running totals.

## Deploy on Render

1. Create a MongoDB Atlas cluster and copy its URL.
2. Push this repo to GitHub, then in Render choose **New > Blueprint** and pick the repo. It reads `render.yaml`.
3. Fill in the settings it asks for. For wicket alerts, make keys with `npx web-push generate-vapid-keys` in `Backend`.
4. Run the load test against the live link.

Render's free plan sleeps when idle, which pauses the match.
