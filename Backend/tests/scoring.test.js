import { describe, expect, it } from 'vitest';
import { applyBall, createGame, formatOvers, runRate } from '../src/engine/scoring.js';
import { randomOutcome } from '../src/engine/simulator.js';

const team = (name) => ({
  name,
  players: Array.from({ length: 11 }, (_, i) => `${name}${i + 1}`),
  bowlers: [`${name}-bowler1`, `${name}-bowler2`],
});
const teams = [team('IND'), team('PAK')];
const newGame = (options = {}) => createGame({ game: 1, teams, maxOvers: 5, ...options });

const run = (runs) => ({ type: 'run', runs });
const wicket = { type: 'wicket' };
const wide = { type: 'wide' };

function play(state, outcomes) {
  const balls = [];
  for (const outcome of outcomes) {
    const next = applyBall(state, outcome);
    state = next.state;
    balls.push(next.ball);
  }
  return { state, balls, last: balls.at(-1) };
}

describe('scoring', () => {
  it('plays the IND vs PAK Super Over correctly', () => {
    const superOver = newGame({ maxOvers: 1, maxWickets: 2 });
    const first = play(superOver, [run(4), wide, run(1), wicket, run(6), run(0), run(2)]);
    expect(first.balls.map((b) => [b.score.runs, b.score.wickets, b.score.overs, b.score.runRate])).toEqual([
      [4, 0, '0.1', 24],
      [5, 0, '0.1', 30],
      [6, 0, '0.2', 18],
      [6, 1, '0.3', 12],
      [12, 1, '0.4', 18],
      [12, 1, '0.5', 14.4],
      [14, 1, '1.0', 14],
    ]);
    expect(first.last.inningsComplete).toBe(true);

    const second = play(first.state, [run(6), wicket, run(4), wicket]);
    expect(second.last.score).toMatchObject({ team: 'PAK', runs: 10, wickets: 2, overs: '0.4', target: 15 });
    expect(second.last.score.result).toBe('IND won by 4 runs');
  });

  it('counts only legal balls in the over', () => {
    const { state, balls } = play(newGame(), [wide, { type: 'noball', runs: 4 }, ...Array(6).fill(run(0))]);
    expect(state).toMatchObject({ runs: 6, legalBalls: 6 });
    expect(balls[1]).toMatchObject({ runs: 5, batRuns: 4, extras: 1, extraType: 'noball', legal: false });
    expect(balls.every((b) => b.over === 0)).toBe(true);
    expect(balls.filter((b) => b.overComplete)).toHaveLength(1);
  });

  it('gives byes to the team, not the batter', () => {
    const { last } = play(newGame(), [{ type: 'bye', runs: 1 }]);
    expect(last).toMatchObject({ runs: 1, batRuns: 0, extras: 1, extraType: 'bye', legal: true });
  });

  it('rotates strike on odd runs and at the end of the over', () => {
    const { balls } = play(newGame(), [run(1), run(2), run(0), run(0), run(0), run(0), run(0)]);
    expect(balls.map((b) => b.striker)).toEqual(['IND1', 'IND2', 'IND2', 'IND2', 'IND2', 'IND2', 'IND1']);
    // An odd run on the last ball keeps the same batter on strike.
    const keep = play(newGame(), [...Array(5).fill(run(0)), run(1), run(0)]);
    expect(keep.last.striker).toBe('IND1');
    expect(keep.last.bowler).toBe('PAK-bowler2');
  });

  it('brings in the next batter after a wicket', () => {
    const { balls } = play(newGame(), [wicket, run(0)]);
    expect(balls[1]).toMatchObject({ striker: 'IND3', nonStriker: 'IND2' });
  });

  it('ends the innings at 10 wickets and the chase at the target', () => {
    const first = play(newGame(), [run(3), ...Array(10).fill(wicket)]);
    expect(first.last).toMatchObject({ inningsComplete: true, matchComplete: false });
    const second = play(first.state, [run(4)]);
    expect(second.last.score.result).toBe('PAK won by 10 wickets');
    expect(() => applyBall(second.state, run(1))).toThrow('complete');
  });

  it('can end in a tie', () => {
    const over = Array(6).fill(run(1));
    expect(play(newGame({ maxOvers: 1 }), [...over, ...over]).state.result).toBe('Match tied');
  });

  it('rejects impossible balls', () => {
    expect(() => applyBall(newGame(), { type: 'magic' })).toThrow();
    expect(() => applyBall(newGame(), run(7))).toThrow();
    expect(() => applyBall(newGame(), { type: 'bye', runs: 0 })).toThrow();
  });

  it('formats overs and handles zero balls', () => {
    expect([0, 5, 6, 13].map(formatOvers)).toEqual(['0.0', '0.5', '1.0', '2.1']);
    expect(runRate(5, 0)).toBe(0);
  });

  it('stays consistent over 500 random matches', () => {
    // One plain check per ball: calling expect() 30,000+ times is slow.
    const problems = [];
    for (let game = 1; game <= 500; game += 1) {
      let state = newGame({ game });
      const totals = { 1: 0, 2: 0 };
      while (!state.matchComplete) {
        const next = applyBall(state, randomOutcome());
        const { ball } = next;
        state = next.state;
        totals[ball.innings] += ball.runs;
        const good =
          ball.score.runs === totals[ball.innings] &&
          Boolean(ball.striker) &&
          ball.striker !== ball.nonStriker &&
          state.legalBalls <= 30 &&
          state.wickets <= 10;
        if (!good) problems.push({ game, ball });
      }
      if (!state.result) problems.push({ game, result: state.result });
    }
    expect(problems).toEqual([]);
  });
});
