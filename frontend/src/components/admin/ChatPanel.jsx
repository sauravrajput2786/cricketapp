import { Ban, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { Button, Card, ErrorText, Loaded, Note } from '../ui.jsx';
import { Confirm, Field, Switch, fieldLook, useAction, useLoad } from './parts.jsx';

const time = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export default function ChatPanel({ matchId, go }) {
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [older, setOlder] = useState(null); // { key, messages, more } after "Load older"
  const [ask, setAsk] = useState(null);
  const matches = useLoad('/admin/matches', 10_000);
  const blocked = useLoad('/admin/blocked');
  const key = new URLSearchParams({ matchId, search }).toString();
  const chat = useLoad(`/admin/chat?${key}`, 5000);
  const extra = older?.key === key ? older : null;

  // Search a moment after the last key press.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), 300);
    return () => clearTimeout(timer);
  }, [typed]);

  const refresh = () => Promise.all([chat.reload(), blocked.reload(), matches.reload()]);
  const { busy, error, run } = useAction(refresh);
  const [olderError, setOlderError] = useState('');

  const newest = chat.data?.messages ?? [];
  const known = new Set(newest.map((m) => m.id));
  const messages = [...newest, ...(extra?.messages.filter((m) => !known.has(m.id)) ?? [])];
  const more = extra ? extra.more : chat.data?.more;

  async function loadOlder() {
    setOlderError('');
    try {
      const data = await api(`/admin/chat?${key}&before=${messages.at(-1).id}`);
      // Keep everything shown so far, so no message is lost when new ones push the first page along.
      setOlder({ key, messages: [...messages, ...data.messages], more: data.more });
    } catch (err) {
      setOlderError(err.message);
    }
  }

  async function remove(message) {
    if (await run(`/admin/chat/${message.id}`, 'DELETE')) {
      setOlder((old) => old && { ...old, messages: old.messages.filter((m) => m.id !== message.id) });
    }
  }
  async function block(id, on) {
    if (await run(`/admin/users/${id}/chat-block`, on ? 'PUT' : 'DELETE')) {
      setOlder((old) => old && { ...old, messages: old.messages.map((m) => (m.userId === id ? { ...m, blocked: on } : m)) });
    }
  }

  const list = matches.data?.matches ?? [];
  const match = list.find((m) => m.id === matchId);
  const nameOf = (id) => list.find((m) => m.id === id)?.name ?? 'Deleted match';
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      <Card id="messages" title="Chat messages">
        <div className="mb-3 grid gap-3 sm:grid-cols-2">
          <Field label="Match">
            <select value={matchId} onChange={(e) => go('chat', e.target.value)} className={fieldLook}>
              <option value="">All matches</option>
              {list.map((m) => (
                <option key={m.id} value={m.id}>{m.name}{m.isDemo ? ' (demo)' : ''}</option>
              ))}
            </select>
          </Field>
          <Field label="Search messages or names">
            <input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={100} className={fieldLook} />
          </Field>
        </div>
        <ErrorText>{error || olderError}</ErrorText>
        <Loaded data={chat.data} error={chat.error} onRetry={chat.reload}>
          {() =>
            messages.length === 0 ? (
              <Note>{search ? 'No messages match your search.' : 'No messages yet.'}</Note>
            ) : (
              <ul className="divide-y divide-slate-200">
                {messages.map((m) => (
                  <li key={m.id} className="grid gap-2 py-3 sm:grid-cols-[1fr_auto] sm:items-center">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-x-2 text-sm text-slate-600">
                        <strong className="break-all text-navy-950">{m.userName}</strong>
                        {m.role === 'admin' && '(admin)'}
                        {m.blocked && <span className="rounded-md bg-red-100 px-2 font-semibold text-red-800">Blocked</span>}
                        <time dateTime={m.createdAt}>{time.format(new Date(m.createdAt))}</time>
                        {!matchId && <span>{nameOf(m.matchId)}</span>}
                      </p>
                      <p className="break-words">{m.text}</p>
                    </div>
                    <div className="flex gap-2">
                      <Button look="quiet" disabled={busy} aria-label={`Delete message from ${m.userName}`} onClick={() => remove(m)}>
                        <Trash2 aria-hidden="true" className="size-4 text-red-700" /> Delete
                      </Button>
                      {m.role !== 'admin' && (
                        <Button look="quiet" disabled={busy} aria-label={`${m.blocked ? 'Unblock' : 'Block'} ${m.userName}`} onClick={() => block(m.userId, !m.blocked)}>
                          <Ban aria-hidden="true" className="size-4" /> {m.blocked ? 'Unblock' : 'Block'}
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )
          }
        </Loaded>
        {more && (
          <Button look="quiet" className="mt-3 w-full" onClick={loadOlder}>
            Load older messages
          </Button>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-4">
        <Card id="chat-settings" title="This match's chat">
          {match ? (
            <div className="grid gap-3">
              <Switch
                label="Fan chat"
                hint={match.chatOpen ? 'Fans can post messages.' : 'Closed: only admins can post.'}
                on={match.chatOpen}
                disabled={busy}
                onChange={(chatOpen) => run(`/admin/matches/${match.id}`, 'PATCH', { chatOpen })}
              />
              <Button
                look="danger"
                onClick={() =>
                  setAsk({
                    title: 'Delete every message?',
                    text: `All chat messages of ${match.name} will be deleted for good.`,
                    yes: 'Delete all messages',
                    act: async () => {
                      if (await run(`/admin/matches/${match.id}/chat`, 'DELETE')) setOlder(null);
                    },
                  })
                }
              >
                Delete all messages
              </Button>
            </div>
          ) : (
            <Note>Pick a match to open, close or clear its chat.</Note>
          )}
        </Card>
        <Card id="blocked" title="Blocked fans">
          <Loaded data={blocked.data} error={blocked.error} onRetry={blocked.reload}>
            {({ fans }) =>
              fans.length === 0 ? (
                <Note>Nobody is blocked.</Note>
              ) : (
                <ul className="divide-y divide-slate-200">
                  {fans.map((fan) => (
                    <li key={fan.id} className="flex items-center justify-between gap-3 py-2">
                      <span className="min-w-0 break-all">{fan.name}</span>
                      <Button look="quiet" disabled={busy} aria-label={`Unblock ${fan.name}`} onClick={() => block(fan.id, false)}>Unblock</Button>
                    </li>
                  ))}
                </ul>
              )
            }
          </Loaded>
        </Card>
      </div>
      <Confirm ask={ask} busy={busy} onClose={() => setAsk(null)} />
    </div>
  );
}
