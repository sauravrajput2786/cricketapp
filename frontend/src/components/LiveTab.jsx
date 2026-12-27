import { ChevronDown, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { ballLabel, ballLook, ballName, ballNumber, commentaryParts } from '../lib/cricket.js';
import InningsSummary from './InningsSummary.jsx';
import WicketAlerts from './WicketAlerts.jsx';
import { Button, Card, Note } from './ui.jsx';

const PAGE = 16;
const time = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

function BallRow({ ball }) {
  const look = ballLook(ball);
  const { lead, text } = commentaryParts(ball);
  return (
    <li className="py-2">
      <div className="grid grid-cols-[2.75rem_2rem_1fr_auto] items-center gap-2 sm:grid-cols-[4rem_2.5rem_1fr_auto] sm:gap-3">
        <span className="rounded-lg bg-slate-100 py-1 text-center text-sm font-medium tabular-nums">{ballNumber(ball)}</span>
        <span aria-hidden="true" className={`mx-auto grid h-7 min-w-7 place-items-center rounded-full px-1 text-sm font-bold ${look.circle}`}>
          {ballLabel(ball)}
        </span>
        <p className="min-w-0">
          {lead && <strong>{lead} </strong>}
          {text}
        </p>
        <span className={`rounded-lg px-2.5 py-1 text-sm font-semibold whitespace-nowrap ${look.pill}`}>{ballName(ball)}</span>
      </div>
      {ball.inningsComplete && (
        <p className="mt-2 rounded-lg bg-navy-900 px-3 py-2 text-sm font-semibold text-white tabular-nums">
          End of innings: {ball.battingTeam} {ball.score.runs}/{ball.score.wickets}
          {ball.score.result && `. ${ball.score.result}`}
        </p>
      )}
    </li>
  );
}

export default function LiveTab({ matchId, balls, last, summary, user, onSignIn, onRefresh, onScorecard }) {
  const [shown, setShown] = useState(PAGE);
  return (
    <>
      <Card
        id="feed"
        title="Live Commentary"
        icon={<span aria-hidden="true" className="size-3.5 rounded-full bg-brand-600" />}
        action={
          last && (
            <button
              type="button"
              onClick={onRefresh}
              className="flex min-h-11 items-center gap-2 rounded-xl bg-brand-50 px-3 text-sm font-medium text-brand-700 hover:bg-brand-100"
            >
              <span className="hidden sm:inline">Last updated:</span> {time.format(new Date(last.createdAt))}
              <RefreshCw aria-hidden="true" className="size-4" />
              <span className="sr-only">Refresh</span>
            </button>
          )
        }
      >
        {balls.length === 0 ? (
          <Note>No balls to show yet. New ones appear here as they are bowled.</Note>
        ) : (
          <ol className="divide-y divide-slate-200 border-y border-slate-200">
            {balls.slice(-shown).reverse().map((ball) => (
              <BallRow key={ball.seq} ball={ball} />
            ))}
          </ol>
        )}
        <div className="mt-3 grid gap-2">
          {balls.length > shown && (
            <button
              type="button"
              onClick={() => setShown(shown + PAGE)}
              className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-slate-100 text-sm font-semibold hover:bg-slate-200"
            >
              Load more balls <ChevronDown aria-hidden="true" className="size-4" />
            </button>
          )}
          <Button look="quiet" className="lg:hidden" onClick={onScorecard}>
            Full scorecard
          </Button>
        </div>
      </Card>
      <InningsSummary summary={summary} />
      <WicketAlerts matchId={matchId} user={user} onSignIn={onSignIn} />
    </>
  );
}
