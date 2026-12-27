import { createServer } from 'node:http';
import { createApp } from './app.js';
import { Simulator } from './engine/simulator.js';
import { Ball, publicBall } from './models/Ball.js';
import { InningsSummary } from './models/index.js';
import { Bus } from './realtime/bus.js';
import { Hub } from './realtime/hub.js';
import { Leader } from './realtime/leader.js';
import { Commentator } from './services/commentary.js';
import { Llm } from './services/llm.js';
import { leaderboard, settle } from './services/predictions.js';
import { Push } from './services/push.js';
import { scorecard } from './services/stats.js';
import { writeSummary } from './services/summary.js';

// About 5 days of matches. Older balls are deleted so the database doesn't fill up.
const KEEP_GAMES = 3000;

/** Builds one server: API, WebSocket hub, simulator and the jobs that follow each ball. */
export function createMatchCentre({ config, match, intervalMs, llm = new Llm(config.llm) }) {
  const bus = new Bus({ redisUrl: config.redisUrl, channel: config.redisChannel });
  const hub = new Hub({ matchIds: [match.id] });
  const push = new Push(config.push);
  const commentator = new Commentator({ llm, match });
  const jobs = new Set();
  let settling = Promise.resolve();

  /** Run something in the background, so it can never delay the live feed. */
  function inBackground(name, work) {
    const job = work()
      .catch((err) => console.error(`${name} failed:`, err.message))
      .finally(() => jobs.delete(job));
    jobs.add(job);
  }

  /** Don't spend AI requests when nobody is watching. With Redis, fans may be on another server. */
  const someoneIsWatching = () => hub.viewers(match.id) > 0 || Boolean(bus.redis);

  async function commentate(ball) {
    const text = await commentator.write(ball, { useAi: someoneIsWatching() });
    await Ball.updateOne({ matchId: ball.matchId, seq: ball.seq }, { commentary: text });
    bus.publish({ type: 'commentary', matchId: ball.matchId, ballSeq: ball.seq, text });
  }

  function settlePredictions() {
    settling = settling.catch(() => {}).then(async () => {
      if (await settle(match.id)) {
        bus.publish({ type: 'leaderboard', matchId: match.id, leaderboard: await leaderboard(match.id) });
      }
    });
    return settling;
  }

  async function summarise({ matchId, game, innings }) {
    const balls = await Ball.find({ matchId, game, innings }).sort({ seq: 1 }).lean();
    const [card] = scorecard(balls);
    const text = await writeSummary({ innings: card, llm, match, useAi: someoneIsWatching() });
    const summary = { matchId, game, innings, team: card.team, ...text };
    await InningsSummary.create(summary);
    bus.publish({ type: 'summary', ...summary });
  }

  // Runs on the server that bowled the ball. The ball goes to fans first, everything else follows.
  function onBall(ball) {
    bus.publish(publicBall(ball));
    inBackground('Commentary', () => commentate(ball));
    if (ball.overComplete || ball.inningsComplete) inBackground('Scoring predictions', settlePredictions);
    if (ball.inningsComplete) inBackground('Innings summary', () => summarise(ball));
    if (ball.wicket) inBackground('Wicket notification', () => push.wicket(ball));
    if (ball.matchComplete) {
      inBackground('Cleanup', () => Ball.deleteMany({ matchId: ball.matchId, game: { $lt: ball.game - KEEP_GAMES } }));
    }
  }

  const simulator = new Simulator({ match, intervalMs, onBall });
  const leader = new Leader({
    name: `simulator:${match.id}`,
    onStart() {
      inBackground('Scoring predictions', settlePredictions); // anything left from before a restart
      simulator.start();
    },
    onStop: () => simulator.stop(),
  });

  bus.subscribe((event, isLocal) => {
    hub.send(event);
    if (!isLocal && event.type === 'ball') simulator.observe(event);
  });

  const app = createApp({ config, simulators: new Map([[match.id, simulator]]), bus, llm, push });
  const server = createServer(app);
  hub.attach(server);

  return {
    app, server, hub, simulator, leader, bus,
    async idle() {
      while (jobs.size) await Promise.all(jobs);
    },
    async close() {
      await leader.stop();
      await simulator.stop();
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
