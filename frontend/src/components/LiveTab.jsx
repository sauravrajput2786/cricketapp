import { useState } from 'react';
import { api } from '../api.js';
import { ballColour, ballLabel, ballName } from '../lib/cricket.js';
import Scorecard from './Scorecard.jsx';
import WicketAlerts from './WicketAlerts.jsx';
import { Button, Card, ErrorText, Note } from './ui.jsx';

function Feed({ balls }) {
  if (!balls.length) return <Note>No balls to show yet. New ones appear here as they are bowled.</Note>;
  return (
    <ol className="divide-y divide-stone-200">
      {[...balls].reverse().slice(0, 60).map((ball) => (
        <li key={ball.seq} className="flex gap-3 py-3">
          <span className="w-8 shrink-0 pt-1 text-sm text-stone-600 tabular-nums">{ball.score.overs}</span>
          <span aria-hidden="true" className={`grid h-8 min-w-8 shrink-0 place-items-center self-start rounded-full px-1.5 text-sm font-bold ${ballColour(ball)}`}>
            {ballLabel(ball)}
          </span>
          <div className="min-w-0">
            <p className={ball.wicket || ball.batRuns >= 4 ? 'font-semibold' : ''}>
              {ball.commentary ?? `${ball.bowler} to ${ball.striker}, ${ballName(ball)}.`}
            </p>
            <p className="text-sm text-stone-600 tabular-nums">
              {ball.battingTeam} {ball.score.runs}/{ball.score.wickets}
            </p>
            {ball.inningsComplete && <p className="mt-1 text-sm font-semibold">{ball.score.result ?? 'End of innings'}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

function AdminControls() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function bowl(balls) {
    setBusy(true);
    setError('');
    try {
      await api('/matches/demo/simulate', { method: 'POST', body: { balls } });
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }
  return (
    <Card id="admin" title="Admin">
      <div className="flex flex-wrap gap-2">
        <Button quiet disabled={busy} onClick={() => bowl(1)}>Bowl 1 ball</Button>
        <Button quiet disabled={busy} onClick={() => bowl(6)}>Bowl 6 balls</Button>
      </div>
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

export default function LiveTab({ balls, last, summary, user, onSignIn }) {
  const [view, setView] = useState('balls');
  return (
    <>
      {summary && (
        <Card id="summary" title={`${summary.team} innings`}>
          <p>{summary.headline}</p>
          <ul className="mt-2 list-disc pl-5 text-stone-700">
            {summary.highlights.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </Card>
      )}
      <section aria-label="Match details" className="rounded-xl border border-stone-200 bg-white p-4">
        <div className="mb-2 grid grid-cols-2 gap-1 rounded-lg bg-stone-100 p-1">
          {[['balls', 'Ball by ball'], ['card', 'Scorecard']].map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={view === key}
              onClick={() => setView(key)}
              className={`min-h-10 rounded-md font-semibold ${view === key ? 'bg-white shadow-sm' : 'text-stone-600'}`}
            >
              {label}
            </button>
          ))}
        </div>
        {view === 'balls' ? <Feed balls={balls} /> : <Scorecard lastSeq={last?.seq} />}
      </section>
      <WicketAlerts user={user} onSignIn={onSignIn} />
      {user?.role === 'admin' && <AdminControls />}
    </>
  );
}
