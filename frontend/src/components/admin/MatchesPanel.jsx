import { Pencil, Play, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { plural } from '../../lib/cricket.js';
import { StatusPill } from '../MatchPicker.jsx';
import { Button, Card, ErrorText, Loaded, Note } from '../ui.jsx';
import ManageMatch from './ManageMatch.jsx';
import StartDialog, { BatsFirst } from './StartDialog.jsx';
import { Confirm, Dialog, Field, FormButtons, Switch, fieldLook, useAction, useLoad } from './parts.jsx';

const QUICK_OVERS = [1, 5, 10, 20, 50];

/** Makes a match, or changes one that has not started. */
function MatchForm({ match, teams, onSaved, onClose }) {
  const known = (id) => (teams.some((t) => t.id === id) ? id : '');
  const [teamA, setTeamA] = useState(known(match?.teamIds[0]));
  const [teamB, setTeamB] = useState(known(match?.teamIds[1]));
  const [overs, setOvers] = useState(String(match?.maxOvers ?? 5));
  const [batsFirst, setBatsFirst] = useState(match?.batsFirst ?? 0);
  const [auto, setAuto] = useState(match?.auto ?? true);
  const { busy, error, run } = useAction();

  async function save(event) {
    event.preventDefault();
    const body = { teamA, teamB, batsFirst, overs: Number(overs), auto };
    if (await run(match ? `/admin/matches/${match.id}` : '/admin/matches', match ? 'PATCH' : 'POST', body)) onSaved();
  }

  const nameOf = (id, fallback) => teams.find((t) => t.id === id)?.name ?? fallback;
  const teamPicker = (label, value, set, other) => (
    <Field label={label}>
      <select required value={value} onChange={(e) => set(e.target.value)} className={fieldLook}>
        <option value="">Pick a team</option>
        {teams.map((t) => (
          <option key={t.id} value={t.id} disabled={t.id === other}>{t.name}</option>
        ))}
      </select>
    </Field>
  );
  return (
    <Dialog title={match ? 'Edit match' : 'New match'} onClose={onClose}>
      <form onSubmit={save} className="grid gap-4">
        {teamPicker('Team 1', teamA, setTeamA, teamB)}
        {teamPicker('Team 2', teamB, setTeamB, teamA)}
        <BatsFirst names={[nameOf(teamA, 'Team 1'), nameOf(teamB, 'Team 2')]} value={batsFirst} onChange={setBatsFirst} />
        <div className="grid gap-2">
          <Field label="Overs for each team (1 to 50)">
            <input type="number" required min={1} max={50} step={1} value={overs} onChange={(e) => setOvers(e.target.value)} className={fieldLook} />
          </Field>
          <div className="flex flex-wrap gap-2">
            {QUICK_OVERS.map((n) => (
              <Button key={n} look="quiet" aria-pressed={overs === String(n)} onClick={() => setOvers(String(n))} className={overs === String(n) ? 'border-brand-600! bg-brand-100!' : ''}>
                {n}
              </Button>
            ))}
          </div>
        </div>
        <Switch
          label="Automatic scoring"
          hint={auto ? 'Balls are played for you, one every 2.5 seconds.' : 'You add every ball yourself.'}
          on={auto}
          onChange={setAuto}
        />
        <FormButtons busy={busy} error={error} save={match ? 'Save' : 'Create match'} onCancel={onClose} />
      </form>
    </Dialog>
  );
}

function MatchRow({ match, busy, go, onStart, onEdit, onDelete }) {
  const { score } = match;
  const line = {
    upcoming: `Not started. ${score.team} bat first.`,
    live: `${score.team} ${score.runs}/${score.wickets} (${score.overs} overs)`,
    finished: score.result ?? 'Ended early, no result',
  }[match.status];
  return (
    <li className="grid gap-3 py-4 md:grid-cols-[1fr_auto] md:items-center">
      <div className="min-w-0">
        <h3 className="flex flex-wrap items-center gap-2 font-bold">
          <span className="min-w-0 break-words">{match.name}</span>
          <StatusPill status={match.status} />
        </h3>
        <p className="tabular-nums">{line}</p>
        <p className="text-sm text-slate-600">
          {[
            plural(match.maxOvers, 'over'),
            match.isDemo ? 'Demo, always on' : match.status !== 'finished' && (match.auto ? 'Automatic scoring' : 'You score'),
            `${plural(match.watching, 'fan')} watching`,
            !match.chatOpen && 'Chat closed',
          ].filter(Boolean).join(' · ')}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {match.status === 'upcoming' && (
          <>
            <Button disabled={busy} aria-label={`Start ${match.name}`} onClick={onStart}>
              <Play aria-hidden="true" className="size-4" /> Start
            </Button>
            <Button look="quiet" aria-label={`Edit ${match.name}`} onClick={onEdit}>
              <Pencil aria-hidden="true" className="size-4" /> Edit
            </Button>
          </>
        )}
        <Button look="quiet" aria-label={`Manage ${match.name}`} onClick={() => go('matches', match.id)}>Manage</Button>
        {!match.isDemo && match.status !== 'live' && (
          <Button look="quiet" aria-label={`Delete ${match.name}`} onClick={onDelete}>
            <Trash2 aria-hidden="true" className="size-4 text-red-700" />
          </Button>
        )}
      </div>
    </li>
  );
}

export default function MatchesPanel({ id, go }) {
  const matches = useLoad('/admin/matches', 5000);
  const teams = useLoad('/admin/teams');
  const { busy, error, run } = useAction(matches.reload);
  const [form, setForm] = useState(null); // {} for a new match
  const [ask, setAsk] = useState(null);
  const [starting, setStarting] = useState(null);

  if (id) {
    return (
      <Loaded data={matches.data} error={matches.error} onRetry={matches.reload}>
        {({ matches: list }) => {
          const match = list.find((m) => m.id === id);
          return match ? (
            <ManageMatch key={id} match={match} onChanged={matches.reload} go={go} />
          ) : (
            <Card id="gone" title="Match not found">
              <Button onClick={() => go('matches')}>All matches</Button>
            </Card>
          );
        }}
      </Loaded>
    );
  }

  const enoughTeams = teams.data?.teams.length >= 2;
  return (
    <Card
      id="matches"
      title="Matches"
      action={
        <Button disabled={!enoughTeams} onClick={() => setForm({})}>
          <Plus aria-hidden="true" className="size-5" /> New match
        </Button>
      }
    >
      <ErrorText>{error || (matches.data && matches.error) || teams.error}</ErrorText>
      {teams.data && !enoughTeams && <Note>Add at least two teams first.</Note>}
      <Loaded data={matches.data} error={matches.error} onRetry={matches.reload}>
        {({ matches: list }) => (
          <ul className="divide-y divide-slate-200">
            {list.map((m) => (
              <MatchRow
                key={m.id}
                match={m}
                busy={busy}
                go={go}
                onStart={() => setStarting(m)}
                onEdit={() => setForm({ match: m })}
                onDelete={() =>
                  setAsk({
                    title: 'Delete this match?',
                    text: `${m.name}: its score, predictions and chat will be deleted for good.`,
                    yes: 'Delete match',
                    act: () => run(`/admin/matches/${m.id}`, 'DELETE'),
                  })
                }
              />
            ))}
          </ul>
        )}
      </Loaded>
      {form && teams.data && (
        <MatchForm
          match={form.match}
          teams={teams.data.teams}
          onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null);
            matches.reload();
          }}
        />
      )}
      {starting && (
        <StartDialog
          match={starting}
          onClose={() => setStarting(null)}
          onStarted={() => {
            matches.reload();
            go('matches', starting.id);
          }}
        />
      )}
      <Confirm ask={ask} busy={busy} onClose={() => setAsk(null)} />
    </Card>
  );
}
