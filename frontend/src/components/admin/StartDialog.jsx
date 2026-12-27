import { Play } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../ui.jsx';
import { Dialog, FormButtons, useAction } from './parts.jsx';

/** Two buttons to pick the team that bats first. */
export function BatsFirst({ names, value, disabled, onChange }) {
  return (
    <fieldset disabled={disabled}>
      <legend className="mb-1 text-sm font-semibold">Who bats first?</legend>
      <div className="grid grid-cols-2 gap-2">
        {names.map((name, i) => (
          <Button
            key={i}
            look="quiet"
            aria-pressed={value === i}
            onClick={() => value !== i && onChange(i)}
            className={`min-w-0 break-words ${value === i ? 'border-brand-600! bg-brand-100!' : ''}`}
          >
            {name}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}

/** Asks for the toss result, then starts the match. */
export default function StartDialog({ match, onStarted, onClose }) {
  const [batsFirst, setBatsFirst] = useState(match.batsFirst);
  const { busy, error, run } = useAction();
  async function start(event) {
    event.preventDefault();
    if (await run(`/admin/matches/${match.id}/start`, 'POST', { batsFirst })) onStarted();
  }
  return (
    <Dialog title={`Start ${match.name}`} onClose={onClose}>
      <form onSubmit={start} className="grid gap-4">
        <BatsFirst names={[match.teamA, match.teamB]} value={batsFirst} onChange={setBatsFirst} />
        <p className="text-sm text-slate-600">
          {match.auto ? 'Automatic scoring is on, so the first ball is bowled right away.' : 'You can still change this until the first ball.'}
        </p>
        <FormButtons busy={busy} error={error} save={<><Play aria-hidden="true" className="size-4" /> Start match</>} onCancel={onClose} />
      </form>
    </Dialog>
  );
}
