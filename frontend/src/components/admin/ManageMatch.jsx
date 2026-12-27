import { ArrowLeft, ExternalLink, Play, Square, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { useMatch } from '../../hooks/useMatch.js';
import { ballName, plural } from '../../lib/cricket.js';
import Scoreboard from '../Scoreboard.jsx';
import { Button, Card, ErrorText, Loaded, Note } from '../ui.jsx';
import StartDialog, { BatsFirst } from './StartDialog.jsx';
import { Confirm, Field, Switch, fieldLook, useAction } from './parts.jsx';

const RUNS = [0, 1, 2, 3, 4, 5, 6];
const EXTRAS = [['wide', 'Wide'], ['noball', 'No-ball'], ['bye', 'Bye'], ['legbye', 'Leg bye']];
const EXTRA_HINT = 'Wide and no-ball already add 1 run. Pick the runs on top of that. Byes and leg byes need at least 1.';

/** Takes back the last ball, for a wrong click. */
function UndoBall({ match, last, onChanged }) {
  const { busy, error, run } = useAction(onChanged);
  if (match.isDemo || !last || (match.status === 'finished' && !last.matchComplete)) return null;
  const isAuto = match.status === 'live' && match.auto;
  return (
    <div className="mt-4 grid gap-2 border-t border-slate-200 pt-4">
      <Button look="quiet" className="justify-self-start" disabled={busy || isAuto} onClick={() => run(`/admin/matches/${match.id}/undo`, 'POST', { seq: last.seq })}>
        <Undo2 aria-hidden="true" className="size-5" /> Undo last ball ({ballName(last).toLowerCase()})
      </Button>
      <p className="text-sm text-slate-600">
        {isAuto ? 'Turn off automatic scoring to undo a ball.' : 'Wrong click? This takes the ball back for all fans. Press it again to go further back.'}
      </p>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

/** Buttons for every ball result. */
function ScorePad({ match, last, onChanged }) {
  const { busy, error, run } = useAction(onChanged);
  const [extraRuns, setExtraRuns] = useState(0);
  const [picked, setPicked] = useState(null); // a bowler, until the next ball
  const { next, players } = match;
  const bowlers = players[next?.bowlingTeam] ?? [];
  const bowler = bowlers.includes(picked) && picked !== next.resting ? picked : next?.bowler;
  const add = async (type, runs = 0) => {
    if (await run(`/admin/matches/${match.id}/ball`, 'POST', { type, runs, ...(bowler === picked && { bowler }) })) {
      setExtraRuns(0);
      setPicked(null);
    }
  };
  return (
    <Card id="pad" title="Add a ball">
      <p className="mb-3 text-slate-600">
        {match.isDemo || match.auto
          ? 'Automatic scoring is on. Your ball is added in between.'
          : 'Press what happened on this ball. It goes to fans right away.'}
      </p>
      <div className="grid gap-4">
        {next && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={`Bowler (${next.bowlingTeam})`}>
              <select value={bowler} disabled={busy} onChange={(e) => setPicked(e.target.value)} className={fieldLook}>
                {bowlers.map((name) => (
                  <option key={name} value={name} disabled={name === next.resting}>
                    {name}{name === next.resting ? ' (bowled the last over)' : ''}
                  </option>
                ))}
              </select>
            </Field>
            <p className="self-end text-sm text-slate-600">
              Batting: <strong className="text-navy-950">{next.striker}</strong>, with {next.nonStriker} at the other end
            </p>
          </div>
        )}
        <div role="group" aria-label="Runs off the bat" className="grid grid-cols-4 gap-2 sm:grid-cols-8">
          {RUNS.map((n) => (
            <Button key={n} look="quiet" disabled={busy} aria-label={plural(n, 'run')} onClick={() => add('run', n)} className="min-h-14 text-xl">
              {n}
            </Button>
          ))}
          <Button look="danger" disabled={busy} aria-label="Wicket" onClick={() => add('wicket')} className="min-h-14 text-xl">
            W
          </Button>
        </div>
        <div role="group" aria-label="Extras" className="grid gap-2">
          <Field label="Runs with an extra">
            <select value={extraRuns} onChange={(e) => setExtraRuns(Number(e.target.value))} className={`${fieldLook} sm:max-w-40`}>
              {RUNS.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {EXTRAS.map(([type, label]) => (
              <Button key={type} look="quiet" disabled={busy || (type.endsWith('bye') && !extraRuns)} onClick={() => add(type, extraRuns)}>
                {label}
              </Button>
            ))}
          </div>
          <p className="text-sm text-slate-600">{EXTRA_HINT}</p>
        </div>
      </div>
      <p role="status" className="mt-3 font-semibold">
        {last && `Last ball: ${ballName(last)}. ${last.bowler} to ${last.striker}.`}
      </p>
      <ErrorText>{error}</ErrorText>
      <UndoBall match={match} last={last} onChanged={onChanged} />
    </Card>
  );
}

export default function ManageMatch({ match, onChanged, go }) {
  const live = useMatch(match.id, () => {});
  const { busy, error, run } = useAction(onChanged);
  const [ask, setAsk] = useState(null);
  const [starting, setStarting] = useState(false);
  const url = `/admin/matches/${match.id}`;
  const change = (body) => run(url, 'PATCH', body);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button look="quiet" onClick={() => go('matches')}>
          <ArrowLeft aria-hidden="true" className="size-4" /> All matches
        </Button>
        <a
          href={`/?match=${encodeURIComponent(match.id)}`}
          target="_blank"
          rel="noreferrer"
          className="flex min-h-11 items-center gap-2 rounded-xl px-3 font-semibold text-brand-700 hover:bg-brand-50"
        >
          See it as a fan <ExternalLink aria-hidden="true" className="size-4" />
        </a>
      </div>
      <Loaded data={live.match} error={live.error} onRetry={live.retry}>
        {(shown) => <Scoreboard {...live} match={shown} />}
      </Loaded>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        {match.status === 'live' ? (
          <ScorePad match={match} last={live.last} onChanged={onChanged} />
        ) : (
          <Card id="pad" title="Add a ball">
            <Note>{match.status === 'upcoming' ? 'Start the match to add balls.' : 'This match is over.'}</Note>
            <UndoBall match={match} last={live.last} onChanged={onChanged} />
          </Card>
        )}
        <Card id="controls" title="Controls">
          <div className="grid gap-3">
            {match.isDemo && <Note>The demo always runs, so only its chat can be changed.</Note>}
            {!match.isDemo && match.status !== 'finished' && (
              <div>
                <BatsFirst
                  names={[match.teamA, match.teamB]}
                  value={match.batsFirst}
                  disabled={busy || match.hasBalls}
                  onChange={(batsFirst) => change({ batsFirst })}
                />
                {match.hasBalls && <p className="mt-1 text-sm text-slate-600">Fixed after the first ball.</p>}
              </div>
            )}
            {!match.isDemo && match.status !== 'finished' && (
              <Switch
                label="Automatic scoring"
                hint={match.auto ? 'Turn off to pause and score by hand.' : 'Off: only you add balls.'}
                on={match.auto}
                disabled={busy}
                onChange={(auto) => change({ auto })}
              />
            )}
            <Switch
              label="Fan chat"
              hint={match.chatOpen ? 'Fans can post messages.' : 'Closed: only admins can post.'}
              on={match.chatOpen}
              disabled={busy}
              onChange={(chatOpen) => change({ chatOpen })}
            />
            <Button look="quiet" onClick={() => go('chat', match.id)}>Manage chat messages</Button>
            {match.status === 'upcoming' && (
              <Button disabled={busy} onClick={() => setStarting(true)}>
                <Play aria-hidden="true" className="size-4" /> Start match
              </Button>
            )}
            {match.status === 'live' && !match.isDemo && (
              <Button
                look="danger"
                onClick={() =>
                  setAsk({
                    title: 'End this match now?',
                    text: 'It stops without a result and can\'t be started again. Open predictions are cancelled.',
                    yes: 'End match',
                    act: () => run(`${url}/end`, 'POST'),
                  })
                }
              >
                <Square aria-hidden="true" className="size-4" /> End match
              </Button>
            )}
            <ErrorText>{error}</ErrorText>
          </div>
        </Card>
      </div>
      {starting && (
        <StartDialog
          match={match}
          onClose={() => setStarting(false)}
          onStarted={() => {
            setStarting(false);
            onChanged();
          }}
        />
      )}
      <Confirm ask={ask} busy={busy} onClose={() => setAsk(null)} />
    </>
  );
}
