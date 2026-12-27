import { Ball } from '../models/Ball.js';
import { applyBall, createGame, scoreOf } from './scoring.js';

// [outcome, weight]. Weights add up to 100, so each one is a percentage.
const OUTCOMES = [
  [{ type: 'run', runs: 0 }, 28],
  [{ type: 'run', runs: 1 }, 31],
  [{ type: 'run', runs: 2 }, 8],
  [{ type: 'run', runs: 3 }, 1],
  [{ type: 'run', runs: 4 }, 12],
  [{ type: 'run', runs: 6 }, 7],
  [{ type: 'wicket', runs: 0 }, 6],
  [{ type: 'wide', runs: 0 }, 4],
  [{ type: 'noball', runs: 0 }, 1],
  [{ type: 'bye', runs: 1 }, 1],
  [{ type: 'legbye', runs: 1 }, 1],
];

export function randomOutcome(rng = Math.random) {
  let pick = rng() * 100;
  for (const [outcome, weight] of OUTCOMES) {
    pick -= weight;
    if (pick < 0) return outcome;
  }
  return OUTCOMES[0][0];
}

/** Bowls balls for one match. Saved balls are the only source of truth. */
export class Simulator {
  #timer = null;
  #running = false;
  #queue = Promise.resolve();
  #state = null; // null means "load from the database before the next ball"
  #lastSeq = 0;

  constructor({ match, intervalMs = 2500, rng = Math.random, onBall = () => {} }) {
    this.match = match;
    this.intervalMs = intervalMs;
    this.rng = rng;
    this.onBall = onBall;
  }

  #newGame(game) {
    const { teams, maxOvers } = this.match;
    return createGame({ game, teams, maxOvers });
  }

  /** Rebuild the current game by replaying its saved balls. */
  async load() {
    const last = await Ball.findOne({ matchId: this.match.id }).sort({ seq: -1 }).lean();
    let state = this.#newGame(last?.game ?? 1);
    if (last) {
      const balls = await Ball.find({ matchId: this.match.id, game: last.game }).sort({ seq: 1 }).lean();
      for (const ball of balls) state = applyBall(state, ball.outcome).state;
    }
    this.#state = state;
    this.#lastSeq = last?.seq ?? 0;
  }

  /** Bowl one ball. Calls are queued, so the timer and an admin can never clash. */
  bowl() {
    const next = this.#queue.then(() => this.#bowlNow());
    this.#queue = next.catch(() => {});
    return next;
  }

  /** Called when another server has bowled, so this one reloads before it bowls or reports a score. */
  observe(ball) {
    if (ball.seq > this.#lastSeq) this.#state = null;
  }

  async #bowlNow(attempt = 1) {
    if (!this.#state) await this.load();
    const current = this.#state.matchComplete ? this.#newGame(this.#state.game + 1) : this.#state;
    const { state, ball } = applyBall(current, randomOutcome(this.rng));
    const record = {
      matchId: this.match.id,
      seq: this.#lastSeq + 1,
      ...ball,
      createdAt: new Date(),
    };

    try {
      await Ball.create(record);
    } catch (err) {
      // We can't be sure whether it was saved, so reload before the next ball.
      this.#state = null;
      // Another server took this seq first: catch up and bowl the next one.
      if (err.code === 11000 && attempt < 4) return this.#bowlNow(attempt + 1);
      throw err;
    }

    this.#state = state;
    this.#lastSeq = record.seq;
    try {
      this.onBall(record);
    } catch (err) {
      console.error('onBall failed:', err);
    }
    return record;
  }

  start() {
    if (this.#running) return;
    this.#running = true;
    const tick = async () => {
      const startedAt = Date.now();
      try {
        await this.bowl();
      } catch (err) {
        console.error('Simulator ball failed, will retry:', err.message);
      }
      if (!this.#running) return;
      // Take the save time off the wait, so a slow save doesn't slow the match.
      this.#timer = setTimeout(tick, Math.max(0, this.intervalMs - (Date.now() - startedAt)));
    };
    tick();
  }

  async stop() {
    this.#running = false;
    clearTimeout(this.#timer);
    await this.#queue;
  }

  async summary() {
    // In the queue, so it never reads a half-loaded match.
    const read = this.#queue.then(async () => {
      if (!this.#state) await this.load();
      return this.#describe();
    });
    this.#queue = read.catch(() => {});
    return read;
  }

  #describe() {
    const { id, name, teams, maxOvers } = this.match;
    return {
      id,
      name,
      teamA: teams[0].name,
      teamB: teams[1].name,
      maxOvers,
      status: 'live',
      game: this.#state.game,
      lastSeq: this.#lastSeq,
      score: scoreOf(this.#state),
      nextOver: this.#state.nextOver,
    };
  }
}
