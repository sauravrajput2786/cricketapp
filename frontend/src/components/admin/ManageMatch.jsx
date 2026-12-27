import { ArrowLeft, ExternalLink, Play, Square, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { useMatch } from '../../hooks/useMatch.js';
import { useScoreTitle } from '../../hooks/useScoreTitle.js';
import { ballName, plural } from '../../lib/cricket.js';
import Scoreboard from '../Scoreboard.jsx';
import { Button, Card, ErrorText, Loaded, Note } from '../ui.jsx';
import WicketDialog from './WicketDialog.jsx';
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
  const [picked, setPicked] = useState({}); // bowler, striker and nonStriker, until the next ball
  const [wicket, setWicket] = useState(false);
  const { next, players } = match;
  const now = { ...next, ...picked };
  const pick = (change) => setPicked({ ...picked, ...change });
  const whyNot = (name) =>
    name === next.resting ? ' (bowled the last over)' : next.spent.includes(name) ? ' (has bowled all their overs)' : '';

  /** A batter who has faced a ball stays in, so only a new batter's place has the whole team in its list. */
  function batterSelect(label, end, otherEnd) {
    const isNew = !next.settled.includes(now[end]);
    const others = isNew ? players[next.battingTeam].filter((name) => !next.batted.includes(name)) : [];
    const names = [...new Set([now[end], now[otherEnd], ...others])];
    return (
      <Field label={label}>
        <select
          value={now[end]}
          disabled={busy}
          onChange={({ target: { value } }) => pick(value === now[otherEnd] ? { [end]: value, [otherEnd]: now[end] } : { [end]: value })}
          className={fieldLook}
        >
          {names.map((name) => (
            <option key={name} value={name}>{name}{name === now[otherEnd] ? ' (swap ends)' : ''}</option>
          ))}
        </select>
      </Field>
    );
  }
  const add = async (type, runs = 0, details = {}) => {
    if (await run(`/admin/matches/${match.id}/ball`, 'POST', { type, runs, ...details, ...picked })) {
      setExtraRuns(0);
      setPicked({});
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
          <div className="grid gap-3 sm:grid-cols-3">
            {batterSelect(`On strike (${next.battingTeam})`, 'striker', 'nonStriker')}
            {batterSelect('Other end', 'nonStriker', 'striker')}
            <Field label={`Bowler (${next.bowlingTeam})`}>
              <select value={now.bowler} disabled={busy} onChange={(e) => pick({ bowler: e.target.value })} className={fieldLook}>
                {players[next.bowlingTeam].map((name) => (
                  <option key={name} value={name} disabled={Boolean(whyNot(name))}>
                    {name}{whyNot(name)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        )}
        <div role="group" aria-label="Runs off the bat" className="grid grid-cols-4 gap-2 sm:grid-cols-8">
          {RUNS.map((n) => (
            <Button key={n} look="quiet" disabled={busy} aria-label={plural(n, 'run')} onClick={() => add('run', n)} className="min-h-14 text-xl">
              {n}
            </Button>
          ))}
          <Button look="danger" disabled={busy} aria-label="Wicket" onClick={() => setWicket(true)} className="min-h-14 text-xl">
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
      <UndoBall match={match} last={last} onChanged={async () => { setPicked({}); await onChanged(); }} />
      {wicket && next && (
        <WicketDialog
          striker={now.striker}
          nonStriker={now.nonStriker}
          onClose={() => setWicket(false)}
          onAdd={({ runs = 0, ...details }) => {
            setWicket(false);
            add('wicket', runs, details);
          }}
        />
      )}
    </Card>
  );
}

export default function ManageMatch({ match, onChanged, go }) {
  const live = useMatch(match.id, () => {});
  useScoreTitle(live);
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
