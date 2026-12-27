import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { overLabel, plural, sameOver } from '../lib/cricket.js';
import { Button, Card, ErrorText, Loaded, Note, SignInPrompt } from './ui.jsx';

const BUCKETS = ['0-5', '6-10', '11+'];

function outcome({ status, points, overRuns }) {
  if (status === 'pending') return 'Waiting for the over';
  if (status === 'void') return 'Over not bowled';
  return `${plural(overRuns, 'run')} · +${points}`;
}

export default function PredictTab({ user, onSignIn, nextOver, refresh }) {
  const [mine, setMine] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [bucket, setBucket] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    if (!user) return;
    api('/matches/demo/predictions/me')
      .then((data) => (setMine(data.predictions), setLoadError('')))
      .catch((err) => setLoadError(err.message));
  }, [user]);
  useEffect(load, [load, refresh]);

  const slot = `${nextOver.game}-${nextOver.innings}-${nextOver.over}`;
  // A new over is open: start with a clean form.
  useEffect(() => {
    setBucket('');
    setError('');
  }, [slot]);

  async function submit(event) {
    event.preventDefault();
    if (!bucket) return setError('Pick how many runs first.');
    setBusy(true);
    setError('');
    try {
      const { prediction } = await api('/matches/demo/predictions', { method: 'POST', body: { ...nextOver, bucket } });
      setMine((old) => [prediction, ...(old ?? [])]);
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  const locked = mine?.find((p) => sameOver(p, nextOver));
  return (
    <>
      <Card id="predict" title="Predict the next over">
        <p className="mb-3 text-stone-600">
          <strong className="text-stone-900">{overLabel(nextOver)}.</strong> Locks when its first ball is bowled. The right
          answer scores 10, the one next to it scores 3.
        </p>
        {!user && <SignInPrompt onSignIn={onSignIn}>Sign in to predict and join the leaderboard.</SignInPrompt>}
        {user && locked && (
          <p role="status" className="rounded-lg bg-emerald-100 p-3 font-semibold text-emerald-950">
            You picked {locked.bucket} runs for this over.
          </p>
        )}
        {user && !locked && (
          <form onSubmit={submit} className="grid grid-cols-1 gap-3">
            <fieldset>
              <legend className="mb-2 text-sm font-medium">Runs in the over</legend>
              <div className="grid grid-cols-3 gap-2">
                {BUCKETS.map((value) => (
                  <label
                    key={value}
                    className="grid min-h-16 cursor-pointer place-items-center rounded-lg border-2 border-stone-300 text-xl font-bold tabular-nums has-checked:border-emerald-800 has-checked:bg-emerald-100 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-emerald-800"
                  >
                    <input type="radio" name="bucket" value={value} checked={bucket === value} onChange={() => setBucket(value)} className="sr-only" />
                    {value}
                  </label>
                ))}
              </div>
            </fieldset>
            <ErrorText>{error}</ErrorText>
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving…' : 'Lock in prediction'}
            </Button>
          </form>
        )}
      </Card>
      {user && (
        <Card id="mine" title="Your predictions">
          <Loaded data={mine} error={loadError} onRetry={load}>
            {(rows) =>
              rows.length === 0 ? (
                <Note>Your picks and points will show here.</Note>
              ) : (
                <ul className="divide-y divide-stone-200">
                  {rows.map((p) => (
                    <li key={`${p.game}-${p.innings}-${p.over}`} className="flex items-center justify-between gap-3 py-2.5">
                      <span>
                        <span className="font-semibold tabular-nums">{p.bucket} runs</span>
                        <span className="block text-sm text-stone-600">
                          Match {p.game}, {overLabel(p).toLowerCase()}
                        </span>
                      </span>
                      <span className={`text-right text-sm tabular-nums ${p.points ? 'font-bold text-emerald-800' : 'text-stone-600'}`}>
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
    </>
  );
}
