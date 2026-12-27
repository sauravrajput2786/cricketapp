import { ChartColumn, ChevronDown, CircleDot, ClipboardList, MessageCircle, Radio, ShieldCheck, Sparkles, Trophy, UserRound } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, getToken, loadScorecard, setToken } from './api.js';
import { BRAND } from './brand.js';
import { Logo } from './components/art.jsx';
import AskTab from './components/AskTab.jsx';
import AuthDialog from './components/AuthDialog.jsx';
import BoardTab from './components/BoardTab.jsx';
import ChatTab from './components/ChatTab.jsx';
import MatchPicker from './components/MatchPicker.jsx';
import LiveTab from './components/LiveTab.jsx';
import PredictTab from './components/PredictTab.jsx';
import InningsSummary from './components/InningsSummary.jsx';
import Scorecard from './components/Scorecard.jsx';
import Scoreboard from './components/Scoreboard.jsx';
import { Loaded } from './components/ui.jsx';
import { useMatch } from './hooks/useMatch.js';
import { useScoreTitle } from './hooks/useScoreTitle.js';
import { useWide } from './hooks/useWide.js';

// [key, full name, short name for phones, icon]
const TABS = [
  ['live', 'Ball by Ball', 'Live', CircleDot],
  ['predict', 'Predictions', 'Predict', Trophy],
  ['board', 'Leaderboard', 'Board', ChartColumn],
  ['chat', 'Chat', 'Chat', MessageCircle],
  ['ask', 'Ask the Match', 'Ask', Sparkles],
];
const TOP_LINKS = [['live', 'Live', Radio], ['card', 'Scorecard', ClipboardList], ['board', 'Leaderboard'], ['ask', 'Ask the Match']];
const KEEP_MESSAGES = 200;

const addMessage = (list, message) =>
  !list || list.some((m) => m.id === message.id) ? list : [...list, message].slice(-KEEP_MESSAGES);

const DEMO = 'demo';
const matchFromUrl = () => new URLSearchParams(location.search).get('match');

/** A live match made by the admin comes first, then the demo. */
const bestMatch = (matches) => matches.find((m) => !m.isDemo && m.status === 'live')?.id ?? DEMO;

/** Remembers who is signed in and which match is open. The match is in the link, so it can be shared. */
export default function App() {
  const [user, setUser] = useState(null);
  const [matchId, setMatchId] = useState(matchFromUrl);

  // Restore the session after a page refresh.
  useEffect(() => {
    if (!getToken()) return;
    api('/auth/me')
      .then((data) => setUser(data.user))
      .catch((err) => err.status === 401 && setToken(null));
  }, []);

  // No match in the link: open the one that is live now.
  useEffect(() => {
    if (matchId) return;
    let old = false;
    api('/matches')
      .then((data) => bestMatch(data.matches))
      .catch(() => DEMO) // the match page shows the error, or the saved copy
      .then((id) => !old && setMatchId(id));
    return () => {
      old = true;
    };
  }, [matchId]);

  useEffect(() => {
    const onBack = () => setMatchId(matchFromUrl());
    addEventListener('popstate', onBack);
    return () => removeEventListener('popstate', onBack);
  }, []);

  function pick(id) {
    history.pushState(null, '', `/?match=${encodeURIComponent(id)}`);
    setMatchId(id);
  }
  function onGone() {
    if (matchId === DEMO) return;
    history.replaceState(null, '', '/');
    setMatchId(null);
  }

  if (!matchId) return <p role="status" className="p-6">Loading…</p>;

  // The key gives each match a fresh page: its own feed, chat and board.
  return <MatchPage key={matchId} matchId={matchId} onPick={pick} onGone={onGone} user={user} setUser={setUser} />;
}

function MatchPage({ matchId, onPick, onGone, user, setUser }) {
  const [tab, setTab] = useState('live');
  const [signingIn, setSigningIn] = useState(false);
  const [board, setBoard] = useState(null);
  const [messages, setMessages] = useState(null);
  const [summary, setSummary] = useState(null);
  const [errors, setErrors] = useState({});
  const [scored, setScored] = useState(0); // goes up each time predictions are scored

  const live = useMatch(matchId, (event) => {
    if (event.type === 'chat-deleted') setMessages((old) => old?.filter((m) => m.id !== event.messageId) ?? old);
    if (event.type === 'chat-cleared') setMessages([]);
    if (event.type === 'chat') setMessages((old) => addMessage(old, event.message));
    if (event.type === 'summary') setSummary(event);
    if (event.type === 'leaderboard') {
      setBoard(event.leaderboard);
      setScored((n) => n + 1);
    }
  }, onGone);

  const loadLists = useCallback(() => {
    const load = (key, path, use) =>
      api(`/matches/${matchId}/${path}`)
        .then((data) => (use(data), setErrors((old) => ({ ...old, [key]: '' }))))
        .catch((err) => setErrors((old) => ({ ...old, [key]: err.message })));
    load('board', 'leaderboard', (data) => setBoard(data.leaderboard));
    load('chat', 'chat', (data) => setMessages(data.messages));
    load('summary', 'scorecard', (data) => setSummary(data.summaries[0] ?? null));
  }, [matchId]);
  // Also after each reconnect, to pick up anything missed while away, and when the admin takes back a ball.
  const undone = live.match?.undone?.length ?? 0;
  useEffect(loadLists, [loadLists, live.connects, undone]);

  useScoreTitle(live);
  const { last } = live;
  // Refresh the offline copy after each over, at a random moment so fans don't all ask at once.
  const overEnd = last?.overComplete ? last.seq : null;
  useEffect(() => {
    if (!overEnd) return;
    const timer = setTimeout(() => loadScorecard(matchId).catch(() => {}), Math.random() * 2000);
    return () => clearTimeout(timer);
  }, [matchId, overEnd]);

  // Tell screen readers about big moments only, not every ball.
  const news =
    last && (last.wicket || last.overComplete || last.inningsComplete)
      ? `${last.wicket ? `Wicket, ${last.playerOut ?? last.striker} is out. ` : ''}${last.battingTeam} ${last.score.runs} for ${last.score.wickets} after ${last.score.overs} overs. ${last.score.result ?? ''}`
      : '';

  const wide = useWide();
  const signIn = () => setSigningIn(true);
  function signOut() {
    setToken(null);
    setUser(null);
  }
  function open(key) {
    setTab(key);
    scrollTo({ top: 0 });
  }

  const predict = (compact) =>
    live.match && (
      <PredictTab matchId={matchId} key={user?.id} user={user} onSignIn={signIn} current={last} nextOver={live.nextOver} refresh={`${scored}-${live.connects}-${undone}-${live.match.name}-${live.match.batsFirst}-${live.match.maxOvers}-${live.match.status}`} compact={compact} />
    );
  const leaders = (compact) => (
    <BoardTab user={user} rows={board} error={errors.board} onRetry={loadLists} compact={compact} onViewAll={() => open('board')} />
  );
  const chat = (compact) => (
    <ChatTab
      matchId={matchId}
      isOpen={live.match?.chatOpen ?? true}
      user={user}
      onSignIn={signIn}
      messages={messages}
      loadError={errors.chat}
      onRetry={loadLists}
      onSent={(message) => setMessages((old) => addMessage(old, message))}
      isLive={live.connection === 'live'}
      compact={compact}
    />
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-20 focus:bg-white focus:p-3">
        Skip to content
      </a>
      <header className="bg-navy-950 text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-2.5">
          <h1>
            <Logo />
          </h1>
          <nav aria-label="Main" className="hidden gap-1 lg:flex">
            {TOP_LINKS.map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                aria-current={tab === key ? 'page' : undefined}
                onClick={() => open(key)}
                className={`flex min-h-11 items-center gap-2 rounded-xl px-4 font-semibold ${tab === key ? 'bg-brand-600' : 'hover:bg-white/10'}`}
              >
                {Icon && <Icon aria-hidden="true" className="size-5" />}
                {label}
              </button>
            ))}
          </nav>
          {user ? (
            <details className="group relative">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-1 font-semibold [&::-webkit-details-marker]:hidden">
                <span className="grid size-9 place-items-center rounded-full bg-slate-600">
                  <UserRound aria-hidden="true" className="size-5" />
                </span>
                <span className="max-w-24 truncate sm:max-w-40">{user.name}</span>
                <ChevronDown aria-hidden="true" className="size-4 group-open:rotate-180" />
              </summary>
              <div className="absolute right-0 z-20 grid w-44 overflow-hidden rounded-xl bg-white text-navy-950 shadow-lg">
                {user.role === 'admin' && (
                  <a href="/admin" className="flex min-h-11 items-center justify-center gap-2 font-semibold hover:bg-slate-100">
                    <ShieldCheck aria-hidden="true" className="size-5 text-brand-700" /> Admin panel
                  </a>
                )}
                <button type="button" onClick={signOut} className="min-h-11 font-semibold hover:bg-slate-100">
                  Sign out
                </button>
              </div>
            </details>
          ) : (
            <button type="button" onClick={signIn} className="min-h-11 rounded-xl bg-brand-600 px-4 font-semibold hover:bg-brand-700">
              Sign in
            </button>
          )}
        </div>
      </header>
      <p aria-live="polite" className="sr-only">{news}</p>

      <main id="main" className="flex-1">
        <div className="stadium px-4 pt-6 pb-4 md:pt-10">
          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-3">
            <MatchPicker matches={live.matches} matchId={matchId} onPick={onPick} />
            <Loaded data={live.match} error={live.error} onRetry={live.retry}>
              {(match) => <Scoreboard {...live} match={match} brief={!wide && tab !== 'live'} />}
            </Loaded>
          </div>
        </div>

        <div className="mx-auto max-w-6xl px-4 py-4">
          <nav
            aria-label="Sections"
            className="fixed inset-x-0 bottom-0 z-10 border-t border-slate-300 bg-white pb-[env(safe-area-inset-bottom)] lg:static lg:mb-4 lg:rounded-2xl lg:border lg:border-slate-200 lg:p-1.5 lg:shadow-sm"
          >
            <ul className="grid grid-cols-5 lg:gap-1">
              {TABS.map(([key, label, short, Icon]) => (
                <li key={key}>
                  <button
                    type="button"
                    aria-current={tab === key ? 'page' : undefined}
                    onClick={() => (wide ? setTab(key) : open(key))}
                    className={`flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-sm font-semibold -outline-offset-4 lg:min-h-12 lg:flex-row lg:gap-2.5 lg:rounded-xl lg:text-base ${tab === key ? 'text-brand-700 lg:bg-brand-600 lg:text-white' : 'text-slate-700 hover:bg-slate-100'}`}
                  >
                    <Icon aria-hidden="true" className="size-5" />
                    {wide ? label : short}
                  </button>
                </li>
              ))}
            </ul>
          </nav>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
            <div className="grid min-w-0 grid-cols-1 gap-4">
              {tab === 'live' && (
                <LiveTab
                  matchId={matchId}
                  balls={live.balls}
                  last={last}
                  summary={summary}
                  user={user}
                  onSignIn={signIn}
                  onRefresh={live.retry}
                  onScorecard={() => open('card')}
                />
              )}
              {tab === 'card' && (
                <>
                  <Scorecard matchId={matchId} lastSeq={last?.seq} />
                  <InningsSummary summary={summary} />
                </>
              )}
              {tab === 'predict' && predict(false)}
              {tab === 'board' && leaders(false)}
              {tab === 'chat' && chat(false)}
              {tab === 'ask' && <AskTab matchId={matchId} />}
            </div>
            {wide && (
              <aside aria-label="Play and chat" className="grid min-w-0 grid-cols-1 gap-4">
                {tab !== 'predict' && predict(true)}
                {tab !== 'board' && leaders(true)}
                {tab !== 'chat' && chat(true)}
                {tab !== 'ask' && <AskTab matchId={matchId} compact />}
              </aside>
            )}
          </div>
        </div>
      </main>

      <footer className="bg-navy-950 pb-20 text-slate-200 lg:pb-0">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-6">
          <div>
            <Logo />
            <p className="mt-1">{BRAND.tagline}</p>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-5">
            {[['live', 'Live'], ['card', 'Scorecard'], ['predict', 'Predictions'], ['chat', 'Fan Chat']].map(([key, label]) => (
              <button key={key} type="button" onClick={() => open(key)} className="min-h-11 font-medium hover:underline">
                {label}
              </button>
            ))}
          </nav>
        </div>
      </footer>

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
