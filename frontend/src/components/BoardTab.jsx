import { ArrowRight, Medal, Trophy } from 'lucide-react';
import { Card, Loaded, Note } from './ui.jsx';

const MEDALS = { 1: 'text-amber-500', 2: 'text-slate-400', 3: 'text-orange-700' };
const TOP = 5;

function Row({ row, isMe, compact }) {
  return (
    <tr className={`border-t border-slate-200 ${isMe ? 'bg-brand-100' : ''}`}>
      <td className="w-8 py-2.5 pl-2">{row.rank}</td>
      <td className="w-8">{MEDALS[row.rank] && <Medal aria-hidden="true" className={`size-5 ${MEDALS[row.rank]}`} />}</td>
      <th scope="row" className="py-2.5 text-left font-medium break-all">
        {row.name}
        {isMe && <span className="ml-2 inline-block rounded-full bg-brand-600 px-2 py-0.5 text-xs font-semibold text-white">You</span>}
      </th>
      {!compact && (
        <td className="py-2.5 text-right">
          {row.correct}/{row.predictions}
        </td>
      )}
      <td className="py-2.5 pr-2 pl-3 text-right font-bold">{row.points}</td>
    </tr>
  );
}

/** `compact` is the side column version: the top 5, plus you if you are further down. */
export default function BoardTab({ user, rows, error, onRetry, compact, onViewAll }) {
  return (
    <Card
      id="board"
      title={compact ? 'Top Predictors' : 'Leaderboard'}
      icon={<Trophy aria-hidden="true" className="size-6 text-amber-500" />}
      action={
        compact && (
          <button type="button" onClick={onViewAll} className="flex min-h-11 items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
            View all <ArrowRight aria-hidden="true" className="size-4" />
          </button>
        )
      }
    >
      <Loaded data={rows} error={error} onRetry={onRetry}>
        {(list) => {
          if (list.length === 0) return <Note>No scores yet. Predict the next over to be first.</Note>;
          const shown = compact ? list.filter((row) => row.rank <= TOP || row.userId === user?.id) : list;
          return (
            <table className="w-full text-sm tabular-nums">
              <caption className="sr-only">Prediction points</caption>
              <thead>
                <tr className="text-left">
                  <th scope="col" colSpan={2} className="py-2 pl-2 font-semibold">#</th>
                  <th scope="col" className="py-2 font-semibold">Fan</th>
                  {!compact && <th scope="col" className="py-2 text-right font-semibold">Correct</th>}
                  <th scope="col" className="py-2 pr-2 pl-3 text-right font-semibold">Points</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((row) => (
                  <Row key={row.userId} row={row} isMe={row.userId === user?.id} compact={compact} />
                ))}
              </tbody>
            </table>
          );
        }}
      </Loaded>
    </Card>
  );
}
