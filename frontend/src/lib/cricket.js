export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const overLabel = ({ innings, over }) => `Over ${over + 1}, innings ${innings}`;
export const sameOver = (a, b) => a.game === b.game && a.innings === b.innings && a.over === b.over;

const EXTRAS = { wide: 'Wd', noball: 'Nb', bye: 'B', legbye: 'Lb' };

/** Short label for a ball, like "4", "W" or "Wd". */
export function ballLabel(ball) {
  if (ball.wicket) return 'W';
  if (ball.extraType) return `${ball.runs > 1 ? ball.runs : ''}${EXTRAS[ball.extraType]}`;
  return String(ball.runs);
}

export function ballName(ball) {
  if (ball.wicket) return 'wicket';
  const extra = { wide: 'wide', noball: 'no-ball', bye: 'bye', legbye: 'leg bye' }[ball.extraType];
  return extra ? `${extra}, ${plural(ball.runs, 'run')}` : plural(ball.runs, 'run');
}

export function ballColour(ball) {
  if (ball.wicket) return 'bg-red-700 text-white';
  if (ball.batRuns === 6) return 'bg-violet-700 text-white';
  if (ball.batRuns === 4) return 'bg-sky-700 text-white';
  if (ball.extraType) return 'bg-amber-200 text-stone-900';
  return 'bg-stone-200 text-stone-900';
}
