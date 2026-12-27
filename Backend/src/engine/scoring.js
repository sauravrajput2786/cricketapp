// Pure cricket rules: no database, no timers, no randomness.
// The same balls always give the same score, so a match can be rebuilt by replaying them.

export const BALLS_PER_OVER = 6;

/** Ways to get out. A run out is not credited to the bowler. */
export const WICKET_KINDS = ['bowled', 'caught', 'lbw', 'runout', 'stumped', 'hitwicket'];
const MAX_RUN_OUT_RUNS = 3;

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
    batted: [], // everyone who has batted, out or not
    settled: [], // those of them who are still batting
    bowler: null, // of the latest over
    lastBowler: null, // of the over before it
    oversBowled: {}, // bowler -> overs started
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
export function checkOutcome({ type, runs = 0, kind, out }) {
  if (!OUTCOME_TYPES.includes(type)) throw new Error(`Unknown ball type: ${type}`);
  if (!Number.isInteger(runs) || runs < 0 || runs > 6) throw new Error(`Invalid runs: ${runs}`);
  if ((type === 'bye' || type === 'legbye') && runs === 0) throw new Error(`${type} needs at least 1 run`);
  if (type !== 'wicket') {
    if (kind || out) throw new Error('kind and out are only for a wicket');
    return;
  }
  if (kind && !WICKET_KINDS.includes(kind)) throw new Error(`Unknown kind of wicket: ${kind}`);
  if (out && !['striker', 'nonStriker'].includes(out)) throw new Error('out must be striker or nonStriker');
  if (kind === 'runout') {
    if (runs > MAX_RUN_OUT_RUNS) throw new Error(`A run out can have at most ${MAX_RUN_OUT_RUNS} runs`);
    return;
  }
  if (runs !== 0) throw new Error('Only a run out can have runs on a wicket ball');
  if (out === 'nonStriker') throw new Error('The batter at the other end can only be run out');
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

/** In a 20-over match nobody bowls more than 4 overs. */
export const maxBowlerOvers = (maxOvers) => Math.ceil(maxOvers / 5);

/** Who can bowl the next ball, and who will unless someone else is picked. Expects a state from readyForBall. */
function bowling(state) {
  const { players, bowlers } = state.teams[1 - state.battingIndex];
  const newOver = state.legalBalls % BALLS_PER_OVER === 0 && state.overDone !== false;
  // Nobody can bowl two overs in a row.
  const resting = newOver ? state.bowler : state.lastBowler;
  const current = newOver ? null : state.bowler;
  const limit = maxBowlerOvers(state.maxOvers);
  const spent = Object.keys(state.oversBowled).filter((name) => name !== current && state.oversBowled[name] >= limit);
  if (current) return { players, resting, spent, newOver, bowler: current };
  const turn = Math.floor(state.legalBalls / BALLS_PER_OVER) % bowlers.length;
  const inTurn = [...bowlers.slice(turn), ...bowlers.slice(0, turn), ...players];
  const bowler = inTurn.find((name) => name !== resting && !spent.includes(name)) ?? inTurn[0];
  return { players, resting, spent, newOver, bowler };
}

/** The two batters for the next ball. Picking the player at the other end swaps the ends. */
function batters(state, { striker, nonStriker }) {
  const { players } = state.teams[state.battingIndex];
  const find = (name, usual) => (name === undefined || !players.includes(name) ? usual : players.indexOf(name));
  const pair = { striker: find(striker, state.striker), nonStriker: find(nonStriker, state.nonStriker) };
  if (pair.striker === pair.nonStriker) {
    if (nonStriker === undefined) pair.nonStriker = state.striker;
    else if (striker === undefined) pair.striker = state.nonStriker;
  }
  return pair;
}

/** The players for the next ball, or null when the match is over. */
export function upNext(prev) {
  if (prev.matchComplete) return null;
  const state = readyForBall(prev);
  const { name, players } = state.teams[state.battingIndex];
  const { resting, spent, bowler } = bowling(state);
  return {
    battingTeam: name,
    bowlingTeam: state.teams[1 - state.battingIndex].name,
    striker: players[state.striker],
    nonStriker: players[state.nonStriker],
    bowler,
    resting, // bowled the last over
    spent, // have bowled all their overs
    batted: state.batted.map((i) => players[i]), // out or batting now, so they can't come in
    settled: state.settled.map((i) => players[i]), // batting now, so they must stay
  };
}

/** Throws when these players can't take the next ball. Each one is optional. */
export function checkPlayers(prev, picked) {
  const state = readyForBall(prev);
  if (picked.bowler !== undefined) {
    const { players, resting, spent } = bowling(state);
    const name = picked.bowler;
    if (!players.includes(name)) throw new Error('This player is not in the bowling team');
    if (name === resting) throw new Error(`${name} bowled the last over, so someone else must bowl this one`);
    if (spent.includes(name)) throw new Error(`${name} has bowled all ${maxBowlerOvers(state.maxOvers)} of their overs`);
  }
  const { players } = state.teams[state.battingIndex];
  for (const name of [picked.striker, picked.nonStriker]) {
    if (name !== undefined && !players.includes(name)) throw new Error('This player is not in the batting team');
  }
  const pair = Object.values(batters(state, picked));
  if (pair[0] === pair[1]) throw new Error('Pick two different batters');
  const gone = pair.find((i) => state.batted.includes(i) && !state.settled.includes(i));
  if (gone !== undefined) throw new Error(`${players[gone]} is already out`);
  const missing = state.settled.find((i) => !pair.includes(i));
  if (missing !== undefined) throw new Error(`${players[missing]} is still batting`);
}

/**
 * Apply one delivery. Returns the new state and the ball record; the input is not changed.
 * Outcome `runs` means: runs off the bat (run, noball), runs taken (bye, legbye),
 * or extra runs taken on top of the 1-run penalty (wide).
 * A wicket can also have `kind`, and for a run out the completed `runs` and who is `out`.
 * `picked` can name the bowler, striker and nonStriker. Otherwise players come in the order of the team list.
 */
export function applyBall(prev, outcome, picked = {}) {
  if (prev.matchComplete) throw new Error('Match is complete');
  checkOutcome(outcome);

  const state = readyForBall(prev);
  Object.assign(state, batters(state, picked));
  const { resting, newOver, bowler: inTurn } = bowling(state);
  const bowler = picked.bowler ?? inTurn;
  if (newOver || bowler !== state.bowler) {
    state.oversBowled = { ...state.oversBowled, [bowler]: (state.oversBowled[bowler] ?? 0) + 1 };
  }
  state.lastBowler = resting;
  state.bowler = bowler;

  const { type, runs: taken = 0, kind = null } = outcome;
  const batting = state.teams[state.battingIndex];
  const fielding = state.teams[1 - state.battingIndex];
  const legal = type !== 'wide' && type !== 'noball';
  const penalty = legal ? 0 : 1;
  const offTheBat = type === 'run' || type === 'noball' || type === 'wicket';
  const batRuns = offTheBat ? taken : 0;
  const extras = penalty + (offTheBat ? 0 : taken);
  const wicket = type === 'wicket';
  const outEnd = wicket ? (outcome.out ?? 'striker') : null;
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
    outcome: { type, runs: taken, ...(kind && { kind }), ...(outEnd === 'nonStriker' && { out: outEnd }) },
    runs: batRuns + extras,
    batRuns,
    extras,
    extraType: extras > 0 ? type : null,
    legal,
    wicket,
    wicketKind: kind,
    playerOut: wicket ? batting.players[state[outEnd]] : null,
  };

  state.runs += ball.runs;
  if (legal) state.legalBalls += 1;
  const pair = [state.striker, state.nonStriker];
  state.batted = [...new Set([...state.batted, ...pair])];
  state.settled = pair;
  if (wicket) {
    state.wickets += 1;
    state.settled = pair.filter((i) => i !== state[outEnd]);
    // At all out there is nobody left to come in.
    if (state.wickets < state.maxWickets) state[outEnd] = batting.players.findIndex((_, i) => !state.batted.includes(i));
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
