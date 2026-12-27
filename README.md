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
| `WS /ws?matchId=&since=` | all | `ball`, `commentary`, `chat`, `leaderboard`, `summary` messages |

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
- The ball is always sent first. A slow or broken AI can't delay it.

**Chat.** Five messages per 10 seconds per fan, then a word filter, then the AI. If the AI is down, the word filter decides.

**More than one server.** Set `REDIS_URL`. Events go through Redis pub/sub. A lease in MongoDB lets only one server run
the simulator, and another takes over within seconds if it dies.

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
