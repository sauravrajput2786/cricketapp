import { formatOvers, runRate } from '../engine/scoring.js';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** How a batter got out, like on a paper scorecard. */
function howOut({ wicketKind, bowler }) {
  return {
    bowled: `b ${bowler}`, caught: `caught, b ${bowler}`, lbw: `lbw b ${bowler}`, stumped: `stumped, b ${bowler}`,
    hitwicket: `hit wicket b ${bowler}`, runout: 'run out',
  }[wicketKind] ?? `out, b ${bowler}`;
}

/** Build the full scorecard of one game from its balls. All stats in the app come from here. */
export function scorecard(balls) {
  const innings = [];
  for (const ball of balls) {
    let inn = innings.find((i) => i.innings === ball.innings);
    if (!inn) {
      inn = {
        innings: ball.innings, team: ball.battingTeam, bowlingTeam: ball.bowlingTeam,
        batting: [], bowling: [], extras: 0, overs: [], lastWicket: null,
      };
      innings.push(inn);
    }
    const batter = (name) => {
      let entry = inn.batting.find((b) => b.name === name);
      if (!entry) inn.batting.push((entry = { name, runs: 0, balls: 0, fours: 0, sixes: 0, out: false }));
      return entry;
    };
    const striker = batter(ball.striker);
    batter(ball.nonStriker);
    striker.runs += ball.batRuns;
    if (ball.extraType !== 'wide') striker.balls += 1;
    if (ball.batRuns === 4) striker.fours += 1;
    if (ball.batRuns === 6) striker.sixes += 1;

    let bowler = inn.bowling.find((b) => b.name === ball.bowler);
    if (!bowler) inn.bowling.push((bowler = { name: ball.bowler, legalBalls: 0, runs: 0, wickets: 0 }));
    if (ball.legal) bowler.legalBalls += 1;
    // Byes and leg byes don't count against the bowler.
    if (ball.extraType !== 'bye' && ball.extraType !== 'legbye') bowler.runs += ball.runs;

    let over = inn.overs.find((o) => o.over === ball.over);
    if (!over) inn.overs.push((over = { over: ball.over, runs: 0, wickets: 0 }));
    over.runs += ball.runs;
    inn.extras += ball.extras;

    if (ball.wicket) {
      const gone = batter(ball.playerOut ?? ball.striker);
      gone.out = true;
      gone.howOut = howOut(ball);
      if (ball.wicketKind !== 'runout') bowler.wickets += 1;
      over.wickets += 1;
      inn.lastWicket = {
        batter: gone.name, runs: gone.runs, balls: gone.balls, bowler: ball.bowler, kind: ball.wicketKind, overs: ball.score.overs,
      };
    }
    inn.score = ball.score;
    inn.complete = ball.inningsComplete;
  }

  for (const inn of innings) {
    for (const b of inn.batting) b.strikeRate = b.balls ? Math.round((b.runs / b.balls) * 1000) / 10 : 0;
    for (const b of inn.bowling) {
      b.overs = formatOvers(b.legalBalls);
      b.economy = runRate(b.runs, b.legalBalls);
    }
  }
  return innings;
}

export const batText = (b) => `${b.name} with ${plural(b.runs, 'run')} off ${plural(b.balls, 'ball')}`;
export const bowlText = (b) => `${b.name} with ${plural(b.wickets, 'wicket')} for ${plural(b.runs, 'run')}`;

export function topScorers(batting) {
  const best = Math.max(0, ...batting.map((b) => b.runs));
  return best === 0 ? [] : batting.filter((b) => b.runs === best);
}

export function topBowlers(bowling) {
  const [best] = [...bowling].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs);
  if (!best?.wickets) return [];
  return bowling.filter((b) => b.wickets === best.wickets && b.runs === best.runs);
}

export { plural };
