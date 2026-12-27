import { plural } from '../lib/cricket.js';

const STATUS = {
  live: ['Live', 'bg-red-700 text-white'],
  upcoming: ['Upcoming', 'bg-amber-300 text-navy-950'],
  finished: ['Finished', 'bg-slate-300 text-navy-950'],
};

export function StatusPill({ status }) {
  const [label, look] = STATUS[status];
  return <span className={`rounded-md px-2 py-0.5 text-xs font-bold uppercase ${look}`}>{label}</span>;
}

/** Lets fans switch match. Hidden while there is only one. */
export default function MatchPicker({ matches, matchId, onPick }) {
  if (matches.length < 2) return null;
  // Live matches made by the admin first, then the demo.
  const rank = (m) => (m.isDemo ? 1 : m.status === 'live' ? 0 : 2);
  const sorted = [...matches].sort((a, b) => rank(a) - rank(b));
  return (
    <nav aria-label="Matches" className="min-w-0">
      <ul className="flex gap-2 overflow-x-auto p-1">
        {sorted.map((m) => (
          <li key={m.id} className="shrink-0">
            <button
              type="button"
              aria-current={m.id === matchId ? 'true' : undefined}
              onClick={() => m.id !== matchId && onPick(m.id)}
              className={`grid min-h-14 justify-items-start gap-1 rounded-xl border px-3 py-2 text-left text-white ${m.id === matchId ? 'border-lime bg-navy-800' : 'border-white/25 bg-navy-950/80 hover:bg-navy-800'}`}
            >
              <span className="flex items-center gap-2 text-sm">
                <StatusPill status={m.status} />
                {plural(m.maxOvers, 'over')}
                {m.isDemo && ' · Demo'}
              </span>
              <span className="max-w-60 truncate font-semibold">{m.name}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
