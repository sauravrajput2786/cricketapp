import { LayoutDashboard, LogOut, MessageCircle, ShieldCheck, Shirt, Trophy, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, getToken, setToken } from '../../api.js';
import { BRAND } from '../../brand.js';
import { Logo } from '../art.jsx';
import AuthForm from '../AuthForm.jsx';
import { Button, ErrorText } from '../ui.jsx';
import ChatPanel from './ChatPanel.jsx';
import MatchesPanel from './MatchesPanel.jsx';
import Overview from './Overview.jsx';
import TeamsPanel from './TeamsPanel.jsx';
import UsersPanel from './UsersPanel.jsx';

const PAGES = [
  ['overview', 'Overview', LayoutDashboard],
  ['matches', 'Matches', Trophy],
  ['teams', 'Teams', Shirt],
  ['users', 'Users', Users],
  ['chat', 'Chat', MessageCircle],
];

// The page is in the link, like /admin#matches/<match id>.
const readHash = () => {
  const [page, id] = location.hash.slice(1).split('/');
  return { page: PAGES.some(([key]) => key === page) ? page : 'overview', id: id ? decodeURIComponent(id) : null };
};
const go = (page, id) => {
  location.hash = id ? `${page}/${encodeURIComponent(id)}` : page;
};

function Gate({ user, error, onSignedIn, onSignOut }) {
  return (
    <main className="stadium grid flex-1 place-items-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
        <p className="mb-3 flex items-center gap-2 font-semibold text-brand-700">
          <ShieldCheck aria-hidden="true" className="size-6" /> Admin panel
        </p>
        {error ? (
          <div className="grid justify-items-start gap-3">
            <ErrorText>{error}</ErrorText>
            <Button look="quiet" onClick={() => location.reload()}>Try again</Button>
          </div>
        ) : user ? (
          <div className="grid gap-3">
            <p>{user.name}, this page is only for admins.</p>
            <div className="flex flex-wrap gap-2">
              <a href="/" className="inline-flex min-h-11 items-center rounded-xl bg-brand-600 px-4 font-semibold text-white hover:bg-brand-700">
                Go to the match
              </a>
              <Button look="quiet" onClick={onSignOut}>Sign out</Button>
            </div>
          </div>
        ) : (
          <AuthForm loginOnly onSignedIn={onSignedIn} />
        )}
      </div>
    </main>
  );
}

export default function AdminApp() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(Boolean(getToken()));
  const [error, setError] = useState('');
  const [{ page, id }, setPage] = useState(readHash);

  useEffect(() => {
    document.title = `Admin panel | ${BRAND.first}${BRAND.second}`;
    const onHash = () => {
      setPage(readHash());
      scrollTo({ top: 0 });
    };
    addEventListener('hashchange', onHash);
    if (getToken()) {
      api('/auth/me')
        .then((data) => setUser(data.user))
        .catch((err) => (err.status === 401 ? setToken(null) : setError(err.message)))
        .finally(() => setChecking(false));
    }
    return () => removeEventListener('hashchange', onHash);
  }, []);

  function signOut() {
    setToken(null);
    setUser(null);
  }

  const isAdmin = user?.role === 'admin';
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="bg-navy-950 text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5">
          <h1 className="flex items-center gap-2">
            <Logo />
            <span className="rounded-md bg-brand-600 px-2 py-0.5 text-sm font-bold">Admin</span>
          </h1>
          <div className="flex items-center gap-1">
            <a href="/" className="flex min-h-11 items-center rounded-xl px-3 font-semibold hover:bg-white/10">
              Fan site
            </a>
            {isAdmin && (
              <button type="button" onClick={signOut} aria-label="Sign out" className="grid size-11 place-items-center rounded-xl hover:bg-white/10">
                <LogOut aria-hidden="true" className="size-5" />
              </button>
            )}
          </div>
        </div>
      </header>

      {checking ? (
        <p role="status" className="p-6">Loading…</p>
      ) : !isAdmin ? (
        <Gate
          user={user}
          error={error}
          onSignOut={signOut}
          onSignedIn={({ token, user: next }) => {
            setToken(token);
            setUser(next);
          }}
        />
      ) : (
        <>
          <nav aria-label="Admin" className="sticky top-0 z-10 border-b border-slate-200 bg-white shadow-sm">
            <ul className="mx-auto grid max-w-6xl grid-cols-5 gap-1 p-1.5 sm:flex sm:px-4">
              {PAGES.map(([key, label, Icon]) => (
                <li key={key}>
                  <button
                    type="button"
                    aria-current={page === key ? 'page' : undefined}
                    onClick={() => go(key)}
                    className={`flex min-h-12 w-full flex-col items-center justify-center rounded-xl text-xs font-semibold min-[24rem]:text-sm sm:flex-row sm:gap-2 sm:px-4 sm:text-base ${page === key ? 'bg-brand-600 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
                  >
                    <Icon aria-hidden="true" className="size-5" />
                    {label}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          <main className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 content-start gap-4 p-4">
            {page === 'overview' && <Overview go={go} />}
            {page === 'matches' && <MatchesPanel id={id} go={go} />}
            {page === 'teams' && <TeamsPanel />}
            {page === 'users' && <UsersPanel me={user} onMe={() => api('/auth/me').then((data) => setUser(data.user), () => {})} />}
            {page === 'chat' && <ChatPanel matchId={id ?? ''} go={go} />}
          </main>
        </>
      )}
    </div>
  );
}
