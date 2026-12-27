export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const overLabel = ({ innings, over }) => `Over ${over + 1}, innings ${innings}`;
export const sameOver = (a, b) => a.game === b.game && a.innings === b.innings && a.over === b.over;

export const WICKETS = { bowled: 'Bowled', caught: 'Caught', lbw: 'LBW', runout: 'Run out', stumped: 'Stumped', hitwicket: 'Hit wicket' };
const EXTRAS = { wide: 'Wd', noball: 'Nb', bye: 'B', legbye: 'Lb' };

/** Short label for a ball, like "4", "W" or "Wd". */
export function ballLabel(ball) {
  if (ball.wicket) return `${ball.runs || ''}W`;
  if (ball.extraType) return `${ball.runs > 1 ? ball.runs : ''}${EXTRAS[ball.extraType]}`;
  return String(ball.runs);
}

export function ballName(ball) {
  if (ball.wicket) return `${WICKETS[ball.wicketKind] ?? 'Wicket'}${ball.runs ? ` + ${plural(ball.runs, 'run')}` : ''}`;
  const extra = { wide: 'Wide', noball: 'No-ball', bye: 'Bye', legbye: 'Leg bye' }[ball.extraType];
  return extra ?? plural(ball.runs, 'run');
}

/** The last ball of an over reads 0.6 in the feed, not 1.0. */
export const ballNumber = (ball) => (ball.overComplete ? `${ball.over}.6` : ball.score.overs);

/** Circle and result colours for a ball. */
export function ballLook(ball) {
  if (ball.wicket) return { circle: 'bg-red-700 text-white', pill: 'bg-red-100 text-red-800' };
  if (ball.batRuns === 6) return { circle: 'bg-violet-700 text-white', pill: 'bg-brand-100 text-brand-700' };
  if (ball.batRuns === 4) return { circle: 'bg-blue-800 text-white', pill: 'bg-brand-100 text-brand-700' };
  if (ball.extraType) return { circle: 'bg-amber-300 text-navy-950', pill: 'bg-amber-100 text-amber-900' };
  if (ball.runs === 0) return { circle: 'bg-neutral-500 text-white', pill: 'bg-slate-100 text-slate-700' };
  return { circle: 'bg-blue-700 text-white', pill: 'bg-blue-100 text-blue-900' };
}

/** A bold word for big moments, and the rest of the line without repeating that word. */
export function commentaryParts(ball) {
  const text = ball.commentary ?? `${ball.bowler} to ${ball.striker}.`;
  const lead = ball.wicket ? 'WICKET!' : { 4: 'FOUR!', 6: 'SIX!' }[ball.batRuns];
  if (!lead) return { lead: null, text };
  const rest = text.replace(/^(wicket|out|four|six)\s*[!:.,]+\s*/i, '').replace(/ for (a )?(four|six)[!.]*$/i, '!');
  return { lead, text: rest };
}

/** Numbers for the scoreboard, worked out from the balls of the current innings. */
export function currentStats(balls, last) {
  const innings = balls.filter((b) => b.game === last.game && b.innings === last.innings);
  const bowled = innings.filter((b) => b.bowler === last.bowler);
  const legal = bowled.filter((b) => b.legal).length;
  const sum = (list, key) => list.reduce((total, b) => total + b[key], 0);
  const batter = (name) => {
    const faced = innings.filter((b) => b.striker === name);
    return { runs: sum(faced, 'batRuns'), balls: faced.filter((b) => b.extraType !== 'wide').length };
  };
  const overs = [];
  for (const b of innings) overs[b.over] = (overs[b.over] ?? 0) + b.runs;
  return {
    batter: batter(last.striker),
    otherEnd: batter(last.nonStriker),
    bowler: {
      wickets: bowled.filter((b) => b.wicket && b.wicketKind !== 'runout').length,
      runs: sum(bowled.filter((b) => b.extraType !== 'bye' && b.extraType !== 'legbye'), 'runs'),
      overs: `${Math.floor(legal / 6)}.${legal % 6}`,
    },
    overs: Array.from(overs, (runs) => runs ?? 0),
  };
}
