import { plural } from '../../lib/cricket.js';
import { StatusPill } from '../MatchPicker.jsx';
import { Button, Card, Loaded, Note } from '../ui.jsx';
import { useLoad } from './parts.jsx';

export default function Overview({ go }) {
  const stats = useLoad('/admin/overview', 10_000);
  const matches = useLoad('/admin/matches', 5000);
  const open = matches.data?.matches.filter((m) => m.status !== 'finished') ?? [];
  return (
    <>
      <Card id="numbers" title="Right now">
        <Loaded data={stats.data} error={stats.error} onRetry={stats.reload}>
          {(s) => (
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[
                ['Fans watching', s.watching], ['Fan accounts', s.fans], ['Predictions', s.predictions],
                ['Chat messages', s.messages], ['Blocked fans', s.blocked], ['AI', s.ai ? 'Working' : 'Off or resting'], ['AI commentary lines', s.aiLines],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl bg-slate-100 p-3">
                  <dt className="text-sm text-slate-600">{label}</dt>
                  <dd className="text-2xl font-extrabold tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </Loaded>
      </Card>
      <Card id="current" title="Live and upcoming" action={<Button onClick={() => go('matches')}>All matches</Button>}>
        <Loaded data={matches.data} error={matches.error} onRetry={matches.reload}>
          {() =>
            open.length === 0 ? (
              <Note>No matches yet.</Note>
            ) : (
              <ul className="divide-y divide-slate-200">
                {open.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="font-semibold break-words">{m.name}</p>
                      <p className="flex flex-wrap items-center gap-2 text-sm text-slate-600 tabular-nums">
                        <StatusPill status={m.status} />
                        {m.status === 'live' && `${m.score.team} ${m.score.runs}/${m.score.wickets} (${m.score.overs}) · `}
                        {plural(m.watching, 'fan')} watching
                      </p>
                    </div>
                    <Button look="quiet" aria-label={`Manage ${m.name}`} onClick={() => go('matches', m.id)}>Manage</Button>
                  </li>
                ))}
              </ul>
            )
          }
        </Loaded>
      </Card>
    </>
  );
}
