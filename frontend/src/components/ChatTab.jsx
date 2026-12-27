import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { Button, Card, ErrorText, Loaded, Note, SignInPrompt } from './ui.jsx';

const time = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

export default function ChatTab({ user, onSignIn, messages, loadError, onRetry, onSent }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const log = useRef(null);
  const atBottom = useRef(true);

  // Follow new messages, unless the fan has scrolled up to read.
  useEffect(() => {
    if (atBottom.current && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages]);

  async function send(event) {
    event.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setError('');
    try {
      const { message } = await api('/matches/demo/chat', { method: 'POST', body: { text } });
      atBottom.current = true;
      onSent(message);
      setText('');
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  return (
    <Card id="chat" title="Fan chat">
      <Loaded data={messages} error={loadError} onRetry={onRetry}>
        {(list) => (
          <div
            ref={log}
            role="log"
            aria-label="Messages"
            tabIndex={0}
            onScroll={({ currentTarget: el }) => {
              atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
            }}
            className="mb-3 h-[max(9rem,calc(100dvh-36rem))] lg:h-[50dvh] overflow-y-auto"
          >
            {list.length === 0 && <Note>No messages yet. Say something about the match.</Note>}
            <ul className="grid gap-3">
              {list.map((m) => (
                <li key={m.id}>
                  <p className="text-sm text-stone-600">
                    <span className={`font-semibold ${m.userId === user?.id ? 'text-emerald-800' : 'text-stone-900'}`}>{m.userName}</span>
                    {m.role === 'admin' && ' (admin)'} <time dateTime={m.createdAt}>{time.format(new Date(m.createdAt))}</time>
                  </p>
                  <p className="break-words">{m.text}</p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Loaded>
      {user ? (
        <form onSubmit={send} className="grid grid-cols-1 gap-2">
          <ErrorText>{error}</ErrorText>
          <div className="flex gap-2">
            <input
              aria-label="Your message"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={300}
              placeholder="Write a message"
              autoComplete="off"
              className="min-h-11 min-w-0 flex-1 rounded-lg border border-stone-400 px-3"
            />
            <Button type="submit" disabled={busy}>Send</Button>
          </div>
        </form>
      ) : (
        <SignInPrompt onSignIn={onSignIn}>Sign in to join the chat.</SignInPrompt>
      )}
    </Card>
  );
}
