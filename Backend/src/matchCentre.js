import { createServer } from 'node:http';
import { createApp } from './app.js';
import { Simulator } from './engine/simulator.js';
import { Ball, publicBall } from './models/Ball.js';
import { Match } from './models/Match.js';
import { InningsSummary } from './models/index.js';
import { Bus } from './realtime/bus.js';
import { Hub } from './realtime/hub.js';
import { Leader } from './realtime/leader.js';
import { Commentator } from './services/commentary.js';
import { Llm } from './services/llm.js';
import { Matches } from './services/matches.js';
import { PhraseBook } from './services/phraseBook.js';
import { leaderboard, settle } from './services/predictions.js';
import { Push } from './services/push.js';
import { scorecard } from './services/stats.js';
import { writeSummary } from './services/summary.js';

// About 5 days of demo games. Older balls are deleted so the database doesn't fill up.
const KEEP_GAMES = 3000;

/** Builds one server: API, WebSocket hub, simulator and the jobs that follow each ball. */
export function createMatchCentre({ config, match, intervalMs, llm = new Llm(config.llm) }) {
  const bus = new Bus({ redisUrl: config.redisUrl, channel: config.redisChannel });
  const hub = new Hub();
  const push = new Push(config.push);
  const phraseBook = new PhraseBook({ llm });
  const jobs = new Set();
  const settling = new Map(); // match id -> the scoring that is running

  /** Run something in the background, so it can never delay the live feed. */
  function inBackground(name, work) {
    const job = work()
      .catch((err) => console.error(`${name} failed:`, err.message))
      .finally(() => jobs.delete(job));
    jobs.add(job);
  }

  /** Don't spend AI requests when nobody is watching. With Redis, fans may be on another server. */
  const someoneIsWatching = (matchId) => hub.viewers(matchId) > 0 || Boolean(bus.redis);

  async function commentate(ball) {
    const { commentator } = matches.get(ball.matchId) ?? {};
    if (!commentator) return; // the match was deleted
    const text = await commentator.write(ball, { useAi: someoneIsWatching(ball.matchId) });
    await Ball.updateOne({ matchId: ball.matchId, seq: ball.seq }, { commentary: text });
    bus.publish({ type: 'commentary', matchId: ball.matchId, ballSeq: ball.seq, text });
  }

  function settlePredictions(matchId) {
    const next = (settling.get(matchId) ?? Promise.resolve()).catch(() => {}).then(async () => {
      if (await settle(matchId)) bus.publish({ type: 'leaderboard', matchId, leaderboard: await leaderboard(matchId) });
    });
    settling.set(matchId, next);
    return next;
  }

  async function summarise({ matchId, game, innings, seq }) {
    const entry = matches.get(matchId);
    const balls = await Ball.find({ matchId, game, innings }).sort({ seq: 1 }).lean();
    if (!entry || !balls.length) return; // the match was deleted
    const [card] = scorecard(balls);
    const text = await writeSummary({ innings: card, llm, match: entry.match, useAi: someoneIsWatching(matchId) });
    if (!(await Ball.exists({ matchId, seq }))) return; // the admin took this ball back
    const summary = { matchId, game, innings, team: card.team, ...text };
    await InningsSummary.create(summary);
    bus.publish({ type: 'summary', ...summary });
  }

  // Runs on the server that bowled the ball. The ball goes to fans first, everything else follows.
  function onBall(ball) {
    bus.publish(publicBall(ball));
    inBackground('Commentary', () => commentate(ball));
    if (someoneIsWatching(ball.matchId)) inBackground('Commentary lines', () => phraseBook.refresh());
    if (ball.overComplete || ball.inningsComplete) inBackground('Scoring predictions', () => settlePredictions(ball.matchId));
    if (ball.inningsComplete) inBackground('Innings summary', () => summarise(ball));
    if (ball.wicket) inBackground('Wicket notification', () => push.wicket(ball));
    if (ball.matchComplete && ball.matchId !== match.id) inBackground('Finishing the match', () => matches.finish(ball.matchId));
    else if (ball.matchComplete) {
      inBackground('Cleanup', () => Ball.deleteMany({ matchId: ball.matchId, game: { $lt: ball.game - KEEP_GAMES } }));
    }
  }

  const matches = new Matches({
    demo: match,
    hub,
    bus,
    createEntry: (each) => ({
      simulator: new Simulator({
        match: each,
        intervalMs,
        onBall,
        undoneSeq: each.loops ? undefined : async () => Math.max(0, ...((await Match.findById(each.id, 'undone').lean())?.undone ?? [])),
        isLive: each.loops ? undefined : async () => Boolean(await Match.exists({ _id: each.id, status: 'live' })),
      }),
      commentator: new Commentator({ llm, match: each, phraseBook }),
    }),
    scoringDone: settlePredictions,
  });
  const { simulator } = matches.get(match.id);
  const leader = new Leader({
    name: `simulator:${match.id}`,
    onStart() {
      inBackground('Starting matches', async () => {
        await matches.lead(true);
        // Anything left from before a restart.
        for (const { id } of await matches.list()) await settlePredictions(id);
      });
    },
    onStop: () => inBackground('Stopping matches', () => matches.lead(false)),
  });

  bus.subscribe((event, isLocal) => {
    if (event.type === 'matches-changed') {
      if (!isLocal) inBackground('Match sync', () => matches.sync());
      return;
    }
    hub.send(event);
    if (!isLocal && event.type === 'ball') matches.get(event.matchId)?.simulator.observe(event);
  });

  const app = createApp({ config, matches, hub, bus, llm, phraseBook, push });
  const server = createServer(app);
  hub.attach(server);

  return {
    app, server, hub, matches, simulator, leader, bus,
    async idle() {
      while (jobs.size) await Promise.all(jobs);
    },
    async close() {
      await leader.stop();
      await this.idle();
      await matches.close();
      await this.idle();
      hub.close();
      bus.close();
      if (server.listening) {
        server.closeAllConnections();
        await new Promise((resolve) => server.close(resolve));
      }
    },
  };
}
