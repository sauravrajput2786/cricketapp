import { MessageCircle, Send } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { Button, Card, ErrorText, Loaded, Note, SignInPrompt, inputLook } from './ui.jsx';

const time = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
const AVATARS = ['bg-blue-800', 'bg-emerald-800', 'bg-violet-800', 'bg-orange-800', 'bg-rose-800'];
const avatarColour = (name) => AVATARS[[...name].reduce((sum, letter) => sum + letter.codePointAt(0), 0) % AVATARS.length];

function Message({ message, isMe }) {
  return (
    <li className="flex gap-3">
      <span aria-hidden="true" className={`grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold text-white ${avatarColour(message.userName)}`}>
        {message.userName[0].toUpperCase()}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex justify-between gap-2 text-sm">
          <span className={`min-w-0 truncate font-semibold ${isMe ? 'text-brand-700' : 'text-slate-700'}`}>
            {message.userName}
            {message.role === 'admin' && ' (admin)'}
          </span>
          <time dateTime={message.createdAt} className="shrink-0 text-slate-600">
            {time.format(new Date(message.createdAt))}
          </time>
        </p>
        <p className="break-words">{message.text}</p>
      </div>
    </li>
  );
}

export default function ChatTab({ matchId, isOpen, user, onSignIn, messages, loadError, onRetry, onSent, isLive, compact }) {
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
      const { message } = await api(`/matches/${matchId}/chat`, { method: 'POST', body: { text } });
      atBottom.current = true;
      onSent(message);
      setText((now) => (now === text ? '' : now)); // keep anything typed while sending
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  return (
    <Card
      id="chat"
      title="Fan Chat"
      icon={<MessageCircle aria-hidden="true" className="size-6 fill-navy-800 text-navy-800" />}
      action={
        isLive && (
          <span className="flex items-center gap-1.5 text-sm font-semibold text-brand-700">
            <span aria-hidden="true" className="size-2.5 rounded-full bg-brand-600" /> Live
          </span>
        )
      }
    >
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
            className={`mb-3 overflow-y-auto pr-1 ${compact ? 'h-52' : 'h-[max(11rem,calc(100dvh-40rem))] lg:h-[60dvh]'}`}
          >
            {list.length === 0 && <Note>No messages yet. Say something about the match.</Note>}
            <ul className="grid gap-4">
              {list.map((m) => (
                <Message key={m.id} message={m} isMe={m.userId === user?.id} />
              ))}
            </ul>
          </div>
        )}
      </Loaded>
      {!isOpen && user?.role !== 'admin' ? (
        <Note>The chat is closed right now.</Note>
      ) : user ? (
        <form onSubmit={send} className="grid grid-cols-1 gap-2">
          <ErrorText>{error}</ErrorText>
          <div className="flex gap-2">
            <input
              aria-label="Your message"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={300}
              placeholder="Type a message…"
              autoComplete="off"
              className={inputLook}
            />
            <Button type="submit" disabled={busy} aria-label="Send">
              <Send aria-hidden="true" className="size-5" />
            </Button>
          </div>
        </form>
      ) : (
        <SignInPrompt onSignIn={onSignIn}>Sign in to chat.</SignInPrompt>
      )}
    </Card>
  );
}
