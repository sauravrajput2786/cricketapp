import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button, Card, ErrorText, Loaded, Note } from '../ui.jsx';
import { Confirm, Dialog, Field, FormButtons, fieldLook, useAction, useLoad } from './parts.jsx';

const PLAYERS = 11;
const readPlayers = (text) => text.split('\n').map((line) => line.trim()).filter(Boolean);

function TeamForm({ team, onSaved, onClose }) {
  const [name, setName] = useState(team?.name ?? '');
  const [players, setPlayers] = useState(team?.players.join('\n') ?? '');
  const { busy, error, run } = useAction();
  const count = readPlayers(players).length;

  async function save(event) {
    event.preventDefault();
    const body = { name, players: readPlayers(players) };
    if (await run(team ? `/admin/teams/${team.id}` : '/admin/teams', team ? 'PUT' : 'POST', body)) onSaved();
  }
  return (
    <Dialog title={team ? 'Edit team' : 'New team'} onClose={onClose}>
      <form onSubmit={save} className="grid gap-4">
        <Field label="Team name">
          <input required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" className={fieldLook} />
        </Field>
        <Field label={`Players, one on each line, in batting order (${count} of ${PLAYERS})`}>
          <textarea required rows={11} value={players} onChange={(e) => setPlayers(e.target.value)} className={`${fieldLook} py-2`} />
        </Field>
        <p className="text-sm text-slate-600">The last 5 players are the bowlers. Matches already made keep their old players.</p>
        <FormButtons busy={busy} error={error} save={team ? 'Save' : 'Add team'} onCancel={onClose} />
      </form>
    </Dialog>
  );
}

export default function TeamsPanel() {
  const { data, error, reload } = useLoad('/admin/teams');
  const action = useAction(reload);
  const [form, setForm] = useState(null); // {} for a new team
  const [ask, setAsk] = useState(null);
  return (
    <Card
      id="teams"
      title="Teams"
      action={
        <Button onClick={() => setForm({})}>
          <Plus aria-hidden="true" className="size-5" /> New team
        </Button>
      }
    >
      <ErrorText>{action.error}</ErrorText>
      <Loaded data={data} error={error} onRetry={reload}>
        {({ teams }) =>
          teams.length === 0 ? (
            <Note>No teams yet. Add two to make a match.</Note>
          ) : (
            <ul className="divide-y divide-slate-200">
              {teams.map((team) => (
                <li key={team.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1 basis-64">
                    <h3 className="font-bold break-words">{team.name}</h3>
                    <p className="text-sm break-words text-slate-600">{team.players.join(', ')}</p>
                  </div>
                  <div className="flex gap-2">
                    <Button look="quiet" aria-label={`Edit ${team.name}`} onClick={() => setForm({ team })}>
                      <Pencil aria-hidden="true" className="size-4" /> Edit
                    </Button>
                    <Button
                      look="quiet"
                      aria-label={`Delete ${team.name}`}
                      onClick={() =>
                        setAsk({
                          title: `Delete ${team.name}?`,
                          text: 'Matches already made with this team are not changed.',
                          yes: 'Delete team',
                          act: () => action.run(`/admin/teams/${team.id}`, 'DELETE'),
                        })
                      }
                    >
                      <Trash2 aria-hidden="true" className="size-4 text-red-700" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      {form && (
        <TeamForm
          team={form.team}
          onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null);
            reload();
          }}
        />
      )}
      <Confirm ask={ask} busy={action.busy} onClose={() => setAsk(null)} />
    </Card>
  );
}
