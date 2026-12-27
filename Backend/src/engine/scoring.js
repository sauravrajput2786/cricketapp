// Pure cricket rules: no database, no timers, no randomness.
// The same balls always give the same score, so a match can be rebuilt by replaying them.

export const BALLS_PER_OVER = 6;

export const OUTCOME_TYPES = ['run', 'wide', 'noball', 'bye', 'legbye', 'wicket'];

/** Legal balls -> cricket notation, e.g. 5 -> "0.5", 6 -> "1.0". */
export function formatOvers(legalBalls) {
  return `${Math.floor(legalBalls / BALLS_PER_OVER)}.${legalBalls % BALLS_PER_OVER}`;
}

export function runRate(runs, legalBalls) {
  if (legalBalls === 0) return 0;
  return Math.round((runs / legalBalls) * BALLS_PER_OVER * 100) / 100;
}

function startInnings(base, innings, battingIndex, target) {
  return {
    ...base,
    innings,
    battingIndex,
    target,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    // Indexes into the batting team's player list.
    striker: 0,
    nonStriker: 1,
    nextBatter: 2,
    inningsComplete: false,
    matchComplete: false,
    result: null,
    // The next over fans can predict.
    nextOver: { game: base.game, innings, over: 0 },
  };
}

/** The first over after `over` that has not started yet. */
function overAfter({ game, innings, maxOvers, inningsComplete }, over) {
  if (!inningsComplete && over + 1 < maxOvers) return { game, innings, over: over + 1 };
  return innings === 1 ? { game, innings: 2, over: 0 } : { game: game + 1, innings: 1, over: 0 };
}

/** `teams` is [{ name, players: [...], bowlers: [...] }, ...]. Teams take turns batting first. */
export function createGame({ game, teams, maxOvers, maxWickets = 10 }) {
  return startInnings({ game, teams, maxOvers, maxWickets }, 1, (game - 1) % 2, null);
}

function checkOutcome({ type, runs = 0 }) {
  if (!OUTCOME_TYPES.includes(type)) throw new Error(`Unknown ball type: ${type}`);
  if (!Number.isInteger(runs) || runs < 0 || runs > 6) throw new Error(`Invalid runs: ${runs}`);
  if ((type === 'bye' || type === 'legbye') && runs === 0) throw new Error(`${type} needs at least 1 run`);
  if (type === 'wicket' && runs !== 0) throw new Error('A wicket ball cannot score runs');
}

function resultText(state, battingTeam, bowlingTeam) {
  if (state.runs >= state.target) {
    const left = state.maxWickets - state.wickets;
    return `${battingTeam.name} won by ${left} wicket${left === 1 ? '' : 's'}`;
  }
  const margin = state.target - 1 - state.runs;
  if (margin === 0) return 'Match tied';
  return `${bowlingTeam.name} won by ${margin} run${margin === 1 ? '' : 's'}`;
}

/**
 * Apply one delivery. Returns the new state and the ball record; the input is not changed.
 * Outcome `runs` means: runs off the bat (run, noball), runs taken (bye, legbye),
 * or extra runs taken on top of the 1-run penalty (wide).
 */
export function applyBall(prev, outcome) {
  if (prev.matchComplete) throw new Error('Match is complete');
  checkOutcome(outcome);

  let state = prev.inningsComplete
    ? startInnings(
        { game: prev.game, teams: prev.teams, maxOvers: prev.maxOvers, maxWickets: prev.maxWickets },
        2,
        1 - prev.battingIndex,
        prev.runs + 1,
      )
    : { ...prev };

  const { type, runs: taken = 0 } = outcome;
  const batting = state.teams[state.battingIndex];
  const bowling = state.teams[1 - state.battingIndex];
  const legal = type !== 'wide' && type !== 'noball';
  const penalty = legal ? 0 : 1;
  const batRuns = type === 'run' || type === 'noball' ? taken : 0;
  const extras = penalty + (type === 'run' || type === 'noball' ? 0 : taken);
  const wicket = type === 'wicket';
  const over = Math.floor(state.legalBalls / BALLS_PER_OVER);

  const ball = {
    game: state.game,
    innings: state.innings,
    over,
    battingTeam: batting.name,
    bowlingTeam: bowling.name,
    striker: batting.players[state.striker],
    nonStriker: batting.players[state.nonStriker],
    bowler: bowling.bowlers[over % bowling.bowlers.length],
    outcome: { type, runs: taken },
    runs: batRuns + extras,
    batRuns,
    extras,
    extraType: extras > 0 ? type : null,
    legal,
    wicket,
  };

  state.runs += ball.runs;
  if (legal) state.legalBalls += 1;
  if (wicket) {
    state.wickets += 1;
    // At all out there is nobody left to come in.
    if (state.wickets < state.maxWickets) {
      state.striker = state.nextBatter;
      state.nextBatter += 1;
    }
  }

  const overComplete = legal && state.legalBalls % BALLS_PER_OVER === 0;
  const crossed = taken % 2 === 1;
  // Batters swap ends on odd runs, and again when the over ends.
  if (crossed !== overComplete) {
    [state.striker, state.nonStriker] = [state.nonStriker, state.striker];
  }

  const chased = state.target !== null && state.runs >= state.target;
  state.inningsComplete =
    chased || state.wickets >= state.maxWickets || state.legalBalls >= state.maxOvers * BALLS_PER_OVER;
  state.matchComplete = state.inningsComplete && state.innings === 2;
  if (state.matchComplete) state.result = resultText(state, batting, bowling);

  state.nextOver = overAfter(state, over);

  ball.overComplete = overComplete;
  ball.inningsComplete = state.inningsComplete;
  ball.matchComplete = state.matchComplete;
  ball.score = scoreOf(state);
  ball.nextOver = state.nextOver;
  return { state, ball };
}

/** The public scoreboard for a state. */
export function scoreOf(state) {
  return {
    team: state.teams[state.battingIndex].name,
    innings: state.innings,
    runs: state.runs,
    wickets: state.wickets,
    overs: formatOvers(state.legalBalls),
    runRate: runRate(state.runs, state.legalBalls),
    target: state.target,
    result: state.result,
  };
}
