import { useState } from 'react';
import { WICKETS, plural } from '../../lib/cricket.js';
import { Button } from '../ui.jsx';
import { Dialog, Field, fieldLook } from './parts.jsx';

/** Asks how the batter got out. `onAdd` gets the extra details for the ball. */
export default function WicketDialog({ striker, nonStriker, onAdd, onClose }) {
  const [kind, setKind] = useState('bowled');
  const [out, setOut] = useState('striker');
  const [runs, setRuns] = useState(0);
  const isRunOut = kind === 'runout';
  const choice = (on) => (on ? 'border-brand-600! bg-brand-100!' : '');
  return (
    <Dialog title="Wicket" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onAdd(isRunOut ? { kind, out, runs } : { kind });
        }}
        className="grid gap-4"
      >
        <fieldset>
          <legend className="mb-1 text-sm font-semibold">How is the batter out?</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {Object.entries(WICKETS).map(([key, label]) => (
              <Button key={key} look="quiet" aria-pressed={kind === key} onClick={() => setKind(key)} className={choice(kind === key)}>
                {label}
              </Button>
            ))}
          </div>
        </fieldset>
        {isRunOut ? (
          <>
            <fieldset>
              <legend className="mb-1 text-sm font-semibold">Who is out?</legend>
              <div className="grid grid-cols-2 gap-2">
                {[['striker', striker], ['nonStriker', nonStriker]].map(([key, name]) => (
                  <Button key={key} look="quiet" aria-pressed={out === key} onClick={() => setOut(key)} className={`min-w-0 break-words ${choice(out === key)}`}>
                    {name}
                  </Button>
                ))}
              </div>
            </fieldset>
            <Field label="Runs completed before the run out">
              <select value={runs} onChange={(e) => setRuns(Number(e.target.value))} className={fieldLook}>
                {[0, 1, 2, 3].map((n) => (
                  <option key={n} value={n}>{plural(n, 'run')}</option>
                ))}
              </select>
            </Field>
          </>
        ) : (
          <p><strong>{striker}</strong> is out.</p>
        )}
        <div className="flex justify-end gap-2">
          <Button look="quiet" onClick={onClose}>Cancel</Button>
          <Button look="danger" type="submit">Add wicket</Button>
        </div>
      </form>
    </Dialog>
  );
}
