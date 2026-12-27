import { ballColour, ballLabel, ballName } from '../lib/cricket.js';

const STATUS = {
  live: ['bg-emerald-400', 'Live'],
  connecting: ['bg-amber-400', 'Connecting'],
  reconnecting: ['bg-amber-400', 'Reconnecting'],
};

function need(score, maxOvers) {
  if (!score.target || score.result) return null;
  const [overs, balls] = score.overs.split('.').map(Number);
  const left = maxOvers * 6 - overs * 6 - balls;
  return `Need ${score.target - score.runs} from ${left}`;
}

export default function Scoreboard({ match, score, last, balls, connection }) {
  const over = last ? balls.filter((b) => b.game === last.game && b.innings === last.innings && b.over === last.over) : [];
  const [dot, label] = STATUS[connection];
  return (
    <section aria-label="Live score" className="rounded-xl bg-emerald-950 p-4 text-white">
      <div className="flex items-center justify-between gap-3 text-sm text-emerald-100">
        <h2 className="truncate">{match.name}</h2>
        <span role="status" className="flex shrink-0 items-center gap-1.5 font-semibold">
          <span aria-hidden="true" className={`size-2 rounded-full ${dot}`} />
          {label}
        </span>
      </div>

      <div className="mt-3 flex items-end justify-between gap-3">
        <div>
          <p className="font-semibold">{score.team}</p>
          <p className="text-5xl font-extrabold tracking-tight text-amber-300 tabular-nums">
            {score.runs}/{score.wickets}
          </p>
        </div>
        <dl className="grid grid-cols-[auto_auto] gap-x-3 text-right tabular-nums">
          <dt className="text-emerald-200">Overs</dt>
          <dd className="font-semibold">
            {score.overs}/{match.maxOvers}
          </dd>
          <dt className="text-emerald-200">Run rate</dt>
          <dd className="font-semibold">{score.runRate.toFixed(2)}</dd>
          {score.target && (
            <>
              <dt className="text-emerald-200">Target</dt>
              <dd className="font-semibold">{score.target}</dd>
            </>
          )}
        </dl>
      </div>
      {(score.result || need(score, match.maxOvers)) && (
        <p className="mt-2 font-semibold text-amber-200">{score.result ?? need(score, match.maxOvers)}</p>
      )}

      {last && (
        <>
          <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-emerald-800 pt-3 text-sm">
            {[['Facing', last.striker], ['Other end', last.nonStriker], ['Bowling', last.bowler]].map(([term, name]) => (
              <div key={term} className="min-w-0">
                <dt className="text-emerald-200">{term}</dt>
                <dd className="font-medium break-words">{name}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-3 flex items-center gap-2">
            <h3 className="shrink-0 text-sm text-emerald-200">This over</h3>
            <ol className="flex flex-wrap gap-1.5">
              {over.map((ball) => (
                <li key={ball.seq} className={`grid h-7 min-w-7 place-items-center rounded-full px-1.5 text-xs font-bold ${ballColour(ball)}`}>
                  <span aria-hidden="true">{ballLabel(ball)}</span>
                  <span className="sr-only">{ballName(ball)}</span>
                </li>
              ))}
            </ol>
          </div>
        </>
      )}
    </section>
  );
}
