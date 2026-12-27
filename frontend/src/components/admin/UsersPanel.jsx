import { Pencil } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { plural } from '../../lib/cricket.js';
import { Button, Card, ErrorText, Loaded, Note } from '../ui.jsx';
import { Dialog, Field, FormButtons, Switch, fieldLook, useAction, useLoad } from './parts.jsx';

const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

function Pill({ look, children }) {
  return <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${look}`}>{children}</span>;
}

/** Changes one account. Only what was changed is sent. */
function UserForm({ user, isMe, onSaved, onClose }) {
  const [name, setName] = useState(user.name);
  const [role, setRole] = useState(user.role);
  const [suspended, setSuspended] = useState(user.suspended);
  const [chatBlocked, setChatBlocked] = useState(user.chatBlocked);
  const [password, setPassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const { busy, error, run } = useAction();
  const url = `/admin/users/${user.id}`;

  async function save(event) {
    event.preventDefault();
    const body = {
      ...(name.trim() !== user.name && { name }),
      ...(role !== user.role && { role }),
      ...(suspended !== user.suspended && { suspended }),
      ...(password && { password }),
    };
    if (Object.keys(body).length && !(await run(url, 'PATCH', body))) return;
    // Admins can't be blocked from the chat, and becoming one lifts the block.
    if (role === 'fan' && chatBlocked !== user.chatBlocked && !(await run(`${url}/chat-block`, chatBlocked ? 'PUT' : 'DELETE'))) return;
    onSaved();
  }

  if (deleting) {
    return (
      <Dialog title={`Delete ${user.name}?`} onClose={onClose}>
        <p className="mb-4">The account, its predictions, points and chat messages will be deleted for good. To only stop them signing in, suspend the account.</p>
        <ErrorText>{error}</ErrorText>
        <div className="flex flex-wrap justify-end gap-2">
          <Button look="quiet" onClick={() => setDeleting(false)}>Back</Button>
          <Button look="danger" disabled={busy} onClick={async () => (await run(url, 'DELETE')) && onSaved()}>Delete account</Button>
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog title="Edit account" onClose={onClose}>
      <form onSubmit={save} className="grid gap-4">
        <p className="text-sm break-all text-slate-600">
          {user.email}, joined {date.format(new Date(user.createdAt))}
        </p>
        <Field label="Name">
          <input required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" className={fieldLook} />
        </Field>
        {isMe ? (
          <p className="text-sm text-slate-600">This is your account, so you can only change its name here.</p>
        ) : (
          <>
            <Field label="Role">
              <select value={role} onChange={(e) => setRole(e.target.value)} className={fieldLook}>
                <option value="fan">Fan</option>
                <option value="admin">Admin: can do everything in this panel</option>
              </select>
            </Field>
            <Field label="New password (optional, 8 or more characters)">
              <input type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" className={fieldLook} />
            </Field>
            <Switch label="Suspended" hint="They are signed out and can't sign in." on={suspended} onChange={setSuspended} />
            {role === 'fan' && <Switch label="Blocked from chat" hint="They can still watch and predict." on={chatBlocked} onChange={setChatBlocked} />}
            <button type="button" onClick={() => setDeleting(true)} className="min-h-11 justify-self-start font-semibold text-red-700 underline">
              Delete this account
            </button>
          </>
        )}
        <FormButtons busy={busy} error={error} save="Save" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

export default function UsersPanel({ me, onMe }) {
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [show, setShow] = useState('');
  const [older, setOlder] = useState(null); // { key, users, more } after "Load more"
  const [olderError, setOlderError] = useState('');
  const [editing, setEditing] = useState(null);
  const key = new URLSearchParams({ search, show }).toString();
  const { data, error, reload } = useLoad(`/admin/users?${key}`);

  // Search a moment after the last key press.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), 300);
    return () => clearTimeout(timer);
  }, [typed]);

  const extra = older?.key === key ? older : null;
  const users = [...(data?.users ?? []), ...(extra?.users ?? [])];
  const more = extra ? extra.more : data?.more;

  async function loadMore() {
    setOlderError('');
    try {
      const next = await api(`/admin/users?${key}&before=${users.at(-1).id}`);
      setOlder({ key, users: [...(extra?.users ?? []), ...next.users], more: next.more });
    } catch (err) {
      setOlderError(err.message);
    }
  }

  function saved() {
    if (editing.id === me.id) onMe();
    setEditing(null);
    setOlder(null);
    reload();
  }

  return (
    <Card id="users" title="Users" action={data && <span className="text-slate-600 tabular-nums">{plural(data.total, 'account')}</span>}>
      <div className="mb-3 grid gap-3 sm:grid-cols-2">
        <Field label="Search names or emails">
          <input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={100} className={fieldLook} />
        </Field>
        <Field label="Show">
          <select value={show} onChange={(e) => setShow(e.target.value)} className={fieldLook}>
            <option value="">Everyone</option>
            <option value="admin">Admins</option>
            <option value="suspended">Suspended accounts</option>
          </select>
        </Field>
      </div>
      <ErrorText>{olderError || (data && error)}</ErrorText>
      <Loaded data={data} error={error} onRetry={reload}>
        {() =>
          users.length === 0 ? (
            <Note>No accounts found.</Note>
          ) : (
            <ul className="divide-y divide-slate-200">
              {users.map((user) => (
                <li key={user.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <h3 className="flex flex-wrap items-center gap-2 font-bold">
                      <span className="min-w-0 break-all">{user.name}</span>
                      {user.id === me.id && <Pill look="bg-brand-600 text-white">You</Pill>}
                      {user.role === 'admin' && <Pill look="bg-violet-100 text-violet-900">Admin</Pill>}
                      {user.suspended && <Pill look="bg-red-100 text-red-800">Suspended</Pill>}
                      {user.chatBlocked && <Pill look="bg-amber-100 text-amber-900">Chat blocked</Pill>}
                    </h3>
                    <p className="text-sm break-all text-slate-600">{user.email}</p>
                    <p className="text-sm text-slate-600">Joined {date.format(new Date(user.createdAt))}</p>
                  </div>
                  <Button look="quiet" aria-label={`Edit ${user.name}`} onClick={() => setEditing(user)}>
                    <Pencil aria-hidden="true" className="size-4" /> Edit
                  </Button>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      {more && (
        <Button look="quiet" className="mt-3 w-full" onClick={loadMore}>
          Load more accounts
        </Button>
      )}
      {editing && <UserForm user={editing} isMe={editing.id === me.id} onSaved={saved} onClose={() => setEditing(null)} />}
    </Card>
  );
}
