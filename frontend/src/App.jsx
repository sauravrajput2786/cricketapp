import { useCallback, useEffect, useState } from 'react';
import { api, getToken, loadScorecard, setToken } from './api.js';
import AskTab from './components/AskTab.jsx';
import AuthDialog from './components/AuthDialog.jsx';
import BoardTab from './components/BoardTab.jsx';
import ChatTab from './components/ChatTab.jsx';
import LiveTab from './components/LiveTab.jsx';
import PredictTab from './components/PredictTab.jsx';
import Scoreboard from './components/Scoreboard.jsx';
import { Loaded } from './components/ui.jsx';
import { useMatch } from './hooks/useMatch.js';

const TABS = [['live', 'Live'], ['predict', 'Predict'], ['board', 'Board'], ['chat', 'Chat'], ['ask', 'Ask']];
const KEEP_MESSAGES = 200;

const addMessage = (list, message) =>
  !list || list.some((m) => m.id === message.id) ? list : [...list, message].slice(-KEEP_MESSAGES);

export default function App() {
  const [user, setUser] = useState(null);
  const [tab, setTab] = useState('live');
  const [signingIn, setSigningIn] = useState(false);
  const [board, setBoard] = useState(null);
  const [messages, setMessages] = useState(null);
  const [summary, setSummary] = useState(null);
  const [errors, setErrors] = useState({});
  const [scored, setScored] = useState(0); // goes up each time predictions are scored

  const live = useMatch((event) => {
    if (event.type === 'chat') setMessages((old) => addMessage(old, event.message));
    if (event.type === 'summary') setSummary(event);
    if (event.type === 'leaderboard') {
      setBoard(event.leaderboard);
      setScored((n) => n + 1);
    }
  });

  // Restore the session after a page refresh.
  useEffect(() => {
    if (!getToken()) return;
    api('/auth/me')
      .then((data) => setUser(data.user))
      .catch((err) => err.status === 401 && setToken(null));
  }, []);

  const loadLists = useCallback(() => {
    const load = (key, path, use) =>
      api(`/matches/demo/${path}`)
        .then((data) => (use(data), setErrors((old) => ({ ...old, [key]: '' }))))
        .catch((err) => setErrors((old) => ({ ...old, [key]: err.message })));
    load('board', 'leaderboard', (data) => setBoard(data.leaderboard));
    load('chat', 'chat', (data) => setMessages(data.messages));
    load('summary', 'scorecard', (data) => setSummary(data.summaries[0] ?? null));
  }, []);
  // Also after each reconnect, to pick up anything missed while away.
  useEffect(loadLists, [loadLists, live.connects]);

  const { last } = live;
  // Refresh the offline copy after each over, at a random moment so fans don't all ask at once.
  const overEnd = last?.overComplete ? last.seq : null;
  useEffect(() => {
    if (!overEnd) return;
    const timer = setTimeout(() => loadScorecard().catch(() => {}), Math.random() * 2000);
    return () => clearTimeout(timer);
  }, [overEnd]);

  // Tell screen readers about big moments only, not every ball.
  const news =
    last && (last.wicket || last.overComplete || last.inningsComplete)
      ? `${last.wicket ? `Wicket, ${last.striker} is out. ` : ''}${last.battingTeam} ${last.score.runs} for ${last.score.wickets} after ${last.score.overs} overs. ${last.score.result ?? ''}`
      : '';

  const signIn = () => setSigningIn(true);
  return (
    <div className="mx-auto max-w-5xl pb-20 lg:pb-8">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-20 focus:bg-white focus:p-3">
        Skip to content
      </a>
      <header className="flex items-center justify-between gap-3 px-4 py-3">
        <h1 className="text-xl font-extrabold tracking-tight">
          Krikbuzz <span className="text-emerald-800">Live</span>
        </h1>
        {user ? (
          <div className="flex min-w-0 items-center gap-3 text-sm">
            <span className="truncate font-medium">{user.name}</span>
            <button
              type="button"
              onClick={() => {
                setToken(null);
                setUser(null);
              }}
              className="min-h-11 shrink-0 underline"
            >
              Sign out
            </button>
          </div>
        ) : (
          <button type="button" onClick={signIn} className="min-h-11 rounded-lg px-3 font-semibold text-emerald-800 hover:bg-emerald-100">
            Sign in
          </button>
        )}
      </header>
      <p aria-live="polite" className="sr-only">{news}</p>

      <main id="main" className="grid grid-cols-1 gap-4 px-4 lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start">
        <div className="lg:sticky lg:top-4">
          <Loaded data={live.match} error={live.error} onRetry={live.retry}>
            {(match) => <Scoreboard {...live} match={match} />}
          </Loaded>
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-4">
          <nav
            aria-label="Sections"
            className="fixed inset-x-0 bottom-0 z-10 border-t border-stone-300 bg-white pb-[env(safe-area-inset-bottom)] lg:static lg:rounded-xl lg:border"
          >
            <ul className="grid grid-cols-5">
              {TABS.map(([key, label]) => (
                <li key={key}>
                  <button
                    type="button"
                    aria-current={tab === key ? 'page' : undefined}
                    onClick={() => setTab(key)}
                    className={`min-h-14 w-full border-t-4 font-semibold -outline-offset-4 ${tab === key ? 'border-emerald-800 text-emerald-800' : 'border-transparent text-stone-600'}`}
                  >
                    {label}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          {tab === 'live' && <LiveTab balls={live.balls} last={last} summary={summary} user={user} onSignIn={signIn} />}
          {tab === 'predict' && live.nextOver && (
            <PredictTab key={user?.id} user={user} onSignIn={signIn} nextOver={live.nextOver} refresh={`${scored}-${live.connects}`} />
          )}
          {tab === 'board' && <BoardTab user={user} rows={board} error={errors.board} onRetry={loadLists} />}
          {tab === 'chat' && (
            <ChatTab
              user={user}
              onSignIn={signIn}
              messages={messages}
              loadError={errors.chat}
              onRetry={loadLists}
              onSent={(message) => setMessages((old) => addMessage(old, message))}
            />
          )}
          {tab === 'ask' && <AskTab />}
        </div>
      </main>

      {signingIn && (
        <AuthDialog
          onClose={() => setSigningIn(false)}
          onSignedIn={({ token, user: next }) => {
            setToken(token);
            setUser(next);
            setSigningIn(false);
          }}
        />
      )}
    </div>
  );
}
