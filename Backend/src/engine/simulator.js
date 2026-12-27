import { HttpError } from '../errors.js';
import { Ball } from '../models/Ball.js';
import { applyBall, checkOutcome, checkPlayers, createGame, scoreOf, upNext } from './scoring.js';

// [outcome, weight]. Weights add up to 100, so each one is a percentage.
const OUTCOMES = [
  [{ type: 'run', runs: 0 }, 28],
  [{ type: 'run', runs: 1 }, 31],
  [{ type: 'run', runs: 2 }, 8],
  [{ type: 'run', runs: 3 }, 1],
  [{ type: 'run', runs: 4 }, 12],
  [{ type: 'run', runs: 6 }, 7],
  [{ type: 'wicket', runs: 0, kind: 'caught' }, 3],
  [{ type: 'wicket', runs: 0, kind: 'bowled' }, 2],
  [{ type: 'wicket', runs: 0, kind: 'lbw' }, 1],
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

  /** `isLive` is asked before every ball. `undoneSeq` gives the highest seq that was undone, which is never used again. */
  constructor({ match, intervalMs = 2500, rng = Math.random, onBall = () => {}, isLive = () => true, undoneSeq = () => 0 }) {
    this.match = match;
    this.intervalMs = intervalMs;
    this.rng = rng;
    this.onBall = onBall;
    this.isLive = isLive;
    this.undoneSeq = undoneSeq;
  }

  #newGame(game) {
    const { teams, maxOvers, loops, batsFirst } = this.match;
    return createGame({ game, teams, maxOvers, loops, batsFirst });
  }

  /** Rebuild the current game by replaying its saved balls. */
  async load() {
    const last = await Ball.findOne({ matchId: this.match.id }).sort({ seq: -1 }).lean();
    let state = this.#newGame(last?.game ?? 1);
    if (last) {
      const balls = await Ball.find({ matchId: this.match.id, game: last.game }).sort({ seq: 1 }).lean();
      for (const ball of balls) state = applyBall(state, ball.outcome, ball).state;
    }
    this.#state = state;
    this.#lastSeq = Math.max(last?.seq ?? 0, await this.undoneSeq());
  }

  /** Run something between two balls. */
  exclusive(work) {
    const next = this.#queue.then(work);
    this.#queue = next.catch(() => {});
    return next;
  }

  /** Forget the score in memory, so it is worked out again from the saved balls. */
  reset(match = this.match) {
    this.match = match;
    this.#state = null;
  }

  /** Bowl one ball, random unless `outcome` is given. `picked` can name the bowler and batters. Calls are queued, so the timer and an admin can never clash. */
  async bowl(outcome, picked) {
    if (outcome) {
      try {
        checkOutcome(outcome);
      } catch (err) {
        throw new HttpError(400, err.message);
      }
    }
    return this.exclusive(() => this.#bowlNow(outcome, picked));
  }

  /** Called when another server has bowled, so this one reloads before it bowls or reports a score. */
  observe(ball) {
    if (ball.seq > this.#lastSeq) this.#state = null;
  }

  async #bowlNow(outcome, picked = {}, attempt = 1) {
    if (!(await this.isLive())) throw new HttpError(409, 'This match is not live');
    if (!this.#state) await this.load();
    if (this.#state.matchComplete && !this.match.loops) throw new HttpError(409, 'This match is over');
    const current = this.#state.matchComplete ? this.#newGame(this.#state.game + 1) : this.#state;
    try {
      checkPlayers(current, picked);
    } catch (err) {
      throw new HttpError(409, err.message);
    }
    const { state, ball } = applyBall(current, outcome ?? randomOutcome(this.rng), picked);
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
      if (err.code === 11000 && attempt < 4) return this.#bowlNow(outcome, picked, attempt + 1);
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
        const ball = await this.bowl();
        if (ball.matchComplete && !this.match.loops) this.#running = false;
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
    return this.exclusive(async () => {
      if (!this.#state) await this.load();
      return this.#describe();
    });
  }

  #describe() {
    const { id, name, teams, maxOvers } = this.match;
    return {
      id,
      name,
      teamA: teams[0].name,
      teamB: teams[1].name,
      maxOvers,
      game: this.#state.game,
      lastSeq: this.#lastSeq,
      score: scoreOf(this.#state),
      nextOver: this.#state.nextOver,
      next: upNext(this.#state),
      hasBalls: this.#state.innings > 1 || this.#state.bowler !== null,
    };
  }
}
