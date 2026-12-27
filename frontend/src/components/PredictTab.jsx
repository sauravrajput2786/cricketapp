import { Lock, Trophy, Zap } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { overLabel, plural, sameOver } from '../lib/cricket.js';
import { Button, Card, ErrorText, Loaded, Note, SignInPrompt } from './ui.jsx';

const BUCKETS = [
  { value: '0-5', name: 'Low', look: 'bg-green-800' },
  { value: '6-10', name: 'Medium', look: 'bg-blue-800' },
  { value: '11+', name: 'High', look: 'bg-orange-800' },
];

function outcome({ status, points, overRuns }) {
  if (status === 'pending') return 'Waiting for the over';
  if (status === 'void') return 'Over not bowled';
  return `${plural(overRuns, 'run')} · +${points}`;
}

/** `compact` is the side column version, without the list of past predictions. */
export default function PredictTab({ matchId, user, onSignIn, current, nextOver, refresh, compact }) {
  const [mine, setMine] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [bucket, setBucket] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    if (!user) return;
    api(`/matches/${matchId}/predictions/me`)
      .then((data) => (setMine(data.predictions), setLoadError('')))
      .catch((err) => setLoadError(err.message));
  }, [matchId, user]);
  useEffect(load, [load, refresh]);

  const slot = nextOver ? `${nextOver.game}-${nextOver.innings}-${nextOver.over}` : '';
  // A new over is open: start with a clean form.
  useEffect(() => {
    setBucket('');
    setError('');
  }, [slot]);

  async function submit(event) {
    event.preventDefault();
    if (!user) return onSignIn();
    if (!bucket) return setError('Pick how many runs first.');
    setBusy(true);
    setError('');
    try {
      const { prediction } = await api(`/matches/${matchId}/predictions`, { method: 'POST', body: { ...nextOver, bucket } });
      setMine((old) => [prediction, ...(old ?? [])]);
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  const locked = nextOver && mine?.find((p) => sameOver(p, nextOver));
  return (
    <>
      <Card
        id="predict"
        tone="navy"
        title="Predict the Next Over"
        icon={<Trophy aria-hidden="true" className="size-7 text-violet-400" />}
      >
        {!nextOver ? (
          <p className="text-slate-200">There are no more overs to predict in this match.</p>
        ) : (
          <>
          <p className="mb-3 text-slate-200">
            {current && !current.overComplete && !current.inningsComplete && (
              <span className="mb-1 flex items-center gap-1.5 text-sm">
                <Lock aria-hidden="true" className="size-4 shrink-0" />
                Over {current.over + 1} is being bowled, so it is locked.
              </span>
            )}
            How many runs in the next over, <strong className="text-white">{overLabel(nextOver).toLowerCase()}</strong>?
          </p>
          <form onSubmit={submit} className="grid grid-cols-1 gap-3">
            <fieldset disabled={Boolean(locked)}>
              <legend className="sr-only">Runs in the over</legend>
              <div className="grid grid-cols-3 gap-2">
                {BUCKETS.map(({ value, name, look }) => (
                  <label
                    key={value}
                    className={`grid min-h-16 cursor-pointer place-content-center rounded-xl border-2 border-white/20 text-center has-checked:border-white has-checked:ring-2 has-checked:ring-white has-focus-visible:outline-2 has-focus-visible:outline-offset-4 has-focus-visible:outline-white has-disabled:cursor-default has-disabled:not-has-checked:opacity-50 ${look}`}
                  >
                    <input
                      type="radio"
                      name="bucket"
                      value={value}
                      checked={(locked?.bucket ?? bucket) === value}
                      onChange={() => setBucket(value)}
                      className="sr-only"
                    />
                    <span className="text-lg leading-tight font-bold tabular-nums">{value}</span>
                    <span className="text-sm font-medium">{name}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <ErrorText dark>{error}</ErrorText>
            {locked ? (
              <p role="status" className="text-center font-semibold text-lime">
                You picked {locked.bucket} runs for this over.
              </p>
            ) : (
              <Button type="submit" disabled={busy}>
                {!user ? 'Sign in to predict' : busy ? 'Saving…' : 'Lock in prediction'}
              </Button>
            )}
          </form>
          <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-sm text-slate-200">
            <Zap aria-hidden="true" className="size-4 shrink-0 fill-amber-400 text-amber-400" />
            {compact ? '1 prediction per over' : 'Locks at the first ball. Right answer 10 points, the one next to it 3.'}
          </p>
          </>
        )}
      </Card>
      {!compact && user && (
        <Card id="mine" title="Your predictions">
          <Loaded data={mine} error={loadError} onRetry={load}>
            {(rows) =>
              rows.length === 0 ? (
                <Note>Your picks and points will show here.</Note>
              ) : (
                <ul className="divide-y divide-slate-200">
                  {rows.map((p) => (
                    <li key={`${p.game}-${p.innings}-${p.over}`} className="flex items-center justify-between gap-3 py-2.5">
                      <span>
                        <span className="font-semibold tabular-nums">{p.bucket} runs</span>
                        <span className="block text-sm text-slate-600">
                          Match {p.game}, {overLabel(p).toLowerCase()}
                        </span>
                      </span>
                      <span className={`text-right text-sm tabular-nums ${p.points ? 'font-bold text-brand-700' : 'text-slate-600'}`}>
                        {outcome(p)}
                      </span>
                    </li>
                  ))}
                </ul>
              )
            }
          </Loaded>
        </Card>
      )}
      {!compact && !user && (
        <Card id="mine" title="Your predictions">
          <SignInPrompt onSignIn={onSignIn}>Sign in to save your picks and join the leaderboard.</SignInPrompt>
        </Card>
      )}
    </>
  );
}
