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
    bowler: null, // of the latest over
    lastBowler: null, // of the over before it
    inningsComplete: false,
    matchComplete: false,
    result: null,
    // The next over fans can predict.
    nextOver: { game: base.game, innings, over: 0 },
  };
}

/** The first over after `over` that has not started yet, or null when the match has no more. */
function overAfter({ game, innings, maxOvers, inningsComplete, loops }, over) {
  if (!inningsComplete && over + 1 < maxOvers) return { game, innings, over: over + 1 };
  if (innings === 1) return { game, innings: 2, over: 0 };
  return loops ? { game: game + 1, innings: 1, over: 0 } : null;
}

/** `teams` is [{ name, players: [...], bowlers: [...] }, ...]. Teams take turns batting first. */
export function createGame({ game, teams, maxOvers, maxWickets = 10, loops = true, batsFirst = 0 }) {
  return startInnings({ game, teams, maxOvers, maxWickets, loops }, 1, (game - 1 + batsFirst) % 2, null);
}

/** Throws when a ball result is not possible. */
export function checkOutcome({ type, runs = 0 }) {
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

/** The state for the next ball: the same innings, or a new one if the last has ended. */
function readyForBall(prev) {
  if (!prev.inningsComplete) return { ...prev };
  const { game, teams, maxOvers, maxWickets, loops } = prev;
  return startInnings({ game, teams, maxOvers, maxWickets, loops }, 2, 1 - prev.battingIndex, prev.runs + 1);
}

/** Who can bowl the next ball, and who will unless someone else is picked. Expects a state from readyForBall. */
function bowling(state) {
  const { players, bowlers } = state.teams[1 - state.battingIndex];
  const newOver = state.legalBalls % BALLS_PER_OVER === 0 && state.overDone !== false;
  // Nobody can bowl two overs in a row.
  const resting = newOver ? state.bowler : state.lastBowler;
  if (!newOver) return { players, resting, bowler: state.bowler };
  const turn = Math.floor(state.legalBalls / BALLS_PER_OVER);
  const inTurn = bowlers[turn % bowlers.length];
  return { players, resting, bowler: inTurn === resting ? bowlers[(turn + 1) % bowlers.length] : inTurn };
}

/** The players for the next ball, or null when the match is over. */
export function upNext(prev) {
  if (prev.matchComplete) return null;
  const state = readyForBall(prev);
  const batting = state.teams[state.battingIndex];
  const { resting, bowler } = bowling(state);
  return {
    battingTeam: batting.name,
    bowlingTeam: state.teams[1 - state.battingIndex].name,
    striker: batting.players[state.striker],
    nonStriker: batting.players[state.nonStriker],
    bowler,
    resting,
  };
}

/** Throws when this player can't bowl the next ball. */
export function checkBowler(prev, name) {
  const { players, resting } = bowling(readyForBall(prev));
  if (!players.includes(name)) throw new Error('This player is not in the bowling team');
  if (name === resting) throw new Error(`${name} bowled the last over, so someone else must bowl this one`);
}

/**
 * Apply one delivery. Returns the new state and the ball record; the input is not changed.
 * Outcome `runs` means: runs off the bat (run, noball), runs taken (bye, legbye),
 * or extra runs taken on top of the 1-run penalty (wide).
 * Without a `bowler`, the bowlers take turns.
 */
export function applyBall(prev, outcome, bowler) {
  if (prev.matchComplete) throw new Error('Match is complete');
  checkOutcome(outcome);

  const state = readyForBall(prev);
  const { resting, bowler: inTurn } = bowling(state);
  state.lastBowler = resting;
  state.bowler = bowler ?? inTurn;

  const { type, runs: taken = 0 } = outcome;
  const batting = state.teams[state.battingIndex];
  const fielding = state.teams[1 - state.battingIndex];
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
    bowlingTeam: fielding.name,
    striker: batting.players[state.striker],
    nonStriker: batting.players[state.nonStriker],
    bowler: state.bowler,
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
  state.overDone = overComplete; // false even after a wide on the first ball of an over
  const crossed = taken % 2 === 1;
  // Batters swap ends on odd runs, and again when the over ends.
  if (crossed !== overComplete) {
    [state.striker, state.nonStriker] = [state.nonStriker, state.striker];
  }

  const chased = state.target !== null && state.runs >= state.target;
  state.inningsComplete =
    chased || state.wickets >= state.maxWickets || state.legalBalls >= state.maxOvers * BALLS_PER_OVER;
  state.matchComplete = state.inningsComplete && state.innings === 2;
  if (state.matchComplete) state.result = resultText(state, batting, fielding);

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
