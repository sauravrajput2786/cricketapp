import { ballLabel, ballLook, ballName, currentStats, plural, sameOver } from '../lib/cricket.js';
import { Batter, TeamBadge } from './art.jsx';

const STATUS = { upcoming: 'Upcoming', live: 'Live', finished: 'Finished' };
const CONNECTION = { connecting: 'Connecting', reconnecting: 'Reconnecting' };

const SHOWN_OVERS = 8;

function ballsLeft(score, maxOvers) {
  const [overs, balls] = score.overs.split('.').map(Number);
  return maxOvers * 6 - overs * 6 - balls;
}

function RunBars({ overs }) {
  const most = Math.max(...overs, 1);
  return (
    <span aria-hidden="true" className="flex h-9 items-end gap-1">
      {overs.map((runs, i) => (
        <span key={i} className="w-3 rounded-t-sm bg-lime" style={{ height: `${Math.max(8, (runs / most) * 100)}%` }} />
      ))}
    </span>
  );
}

/** Every ball of the current over, with empty circles for the legal balls still to come. */
function ThisOver({ balls, last }) {
  const over = balls.filter((ball) => sameOver(ball, last));
  const toCome = last.inningsComplete ? 0 : 6 - over.filter((ball) => ball.legal).length;
  const runs = over.reduce((total, ball) => total + ball.runs, 0);
  return (
    <div className="relative flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-emerald-600/70 bg-pitch px-4 py-3 md:ml-72 md:bg-transparent md:px-0">
      <h3 className="font-semibold">Over {last.over + 1}</h3>
      <ol aria-label="Balls in this over" className="flex flex-wrap gap-1.5">
        {over.map((ball) => (
          <li key={ball.seq} className={`grid h-9 min-w-9 place-items-center rounded-full px-1.5 font-bold ring-1 ring-white/40 ${ballLook(ball).circle}`}>
            <span aria-hidden="true">{ballLabel(ball)}</span>
            <span className="sr-only">{ballName(ball)}</span>
          </li>
        ))}
        {Array.from({ length: toCome }, (_, i) => (
          <li key={`next-${i}`} aria-hidden="true" className="size-9 rounded-full border-2 border-dashed border-emerald-500/70" />
        ))}
      </ol>
      <p className="font-semibold tabular-nums">{plural(runs, 'run')}</p>
    </div>
  );
}

function Stat({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-emerald-100">{label}</dt>
      <dd className="flex flex-wrap items-center gap-x-2.5 font-semibold tabular-nums">{children}</dd>
    </div>
  );
}

/** `brief` leaves out the player details, to save space on phones. */
export default function Scoreboard({ match, score, last, balls, connection, brief }) {
  const stats = last && currentStats(balls, last);
  const other = match.teamA === score.team ? match.teamB : match.teamA;
  const left = ballsLeft(score, match.maxOvers);
  const connected = connection === 'live';
  const isLive = connected && match.status === 'live';
  const result = score.result ?? (match.status === 'finished' ? 'Ended early, no result' : null);
  const longMatch = match.maxOvers > SHOWN_OVERS;

  return (
    <section
      aria-label="Live score"
      className="relative overflow-hidden rounded-2xl border border-emerald-500/60 bg-linear-to-r from-emerald-900 to-pitch text-white shadow-xl"
    >
      <Batter className="pointer-events-none absolute bottom-0 left-0 hidden h-full md:block" />

      <div className="relative p-4 md:pl-72">
        {!result && !brief && <Batter className="pointer-events-none absolute right-0 bottom-0 h-40 md:hidden" />}
        <div className="relative flex flex-wrap items-center justify-between gap-2 text-sm">
          <p className="flex items-center gap-3">
            <span role="status" className={`rounded-md px-2 py-0.5 font-bold uppercase ${isLive ? 'bg-red-700' : 'bg-amber-300 text-navy-950'}`}>
              {connected ? STATUS[match.status] : CONNECTION[connection]}
            </span>
            {match.maxOvers}-over match
          </p>
          <p className="rounded-lg bg-emerald-700 px-3 py-1 font-semibold">{score.innings === 1 ? '1st' : '2nd'} innings</p>
        </div>

        <div className={`relative mt-3 grid gap-4 ${brief ? 'grid-cols-2 items-end' : ''} md:grid-cols-[auto_auto_1fr] md:items-center`}>
          <div>
            <h2 className="text-lg font-bold">
              {score.team}
              <span className="sr-only"> against {other}</span>
            </h2>
            <p className="text-6xl leading-none font-extrabold tracking-tight tabular-nums">
              {score.runs}/{score.wickets}
            </p>
            <p className="mt-2 font-semibold tabular-nums">
              {score.overs} overs <span className="px-1.5">•</span> RR {score.runRate.toFixed(2)}
            </p>
          </div>

          <div className="md:border-x md:border-emerald-600/70 md:px-6 md:py-2 md:text-center">
            {result ? (
              <p className="max-w-52 text-lg font-bold text-amber-200">{result}</p>
            ) : (
              <p className="grid md:block">
                <span className="font-semibold">{score.target ? 'Target' : 'Balls left'}</span>
                <span className="text-3xl leading-tight font-extrabold tabular-nums md:block md:text-4xl">{score.target ?? left}</span>
                <span className="text-sm font-semibold tabular-nums">
                  {score.target ? `Need ${score.target - score.runs} off ${plural(left, 'ball')}` : 'in this innings'}
                </span>
              </p>
            )}
          </div>

          <div aria-hidden="true" className="hidden items-center justify-end gap-3 md:flex">
            <span className="text-right text-lg font-bold">{other}</span>
            <TeamBadge name={other} />
          </div>
        </div>
      </div>

      {last && <ThisOver balls={balls} last={last} />}

      {last && !brief && (
        <dl className="relative grid grid-cols-2 gap-x-4 gap-y-3 border-t border-emerald-600/70 bg-pitch p-4 md:ml-72 md:grid-cols-[1fr_1fr_1fr_auto] md:bg-transparent md:py-3 md:pl-0">
          <Stat label={last.wicket && last.playerOut !== last.nonStriker ? 'Out' : 'Batter'}>
            {last.striker}
            <span className="font-normal">
              {stats.batter.runs} ({stats.batter.balls})
            </span>
          </Stat>
          <Stat label={last.playerOut === last.nonStriker ? 'Other end, out' : 'Other end'}>
            {last.nonStriker}
            <span className="font-normal">
              {stats.otherEnd.runs} ({stats.otherEnd.balls})
            </span>
          </Stat>
          <Stat label="Bowler">
            {last.bowler}
            <span className="font-normal">
              {stats.bowler.wickets}/{stats.bowler.runs} ({stats.bowler.overs})
            </span>
          </Stat>
          <Stat label={longMatch ? `Last ${SHOWN_OVERS} overs` : 'Runs per over'}>
            <span className="sr-only">{stats.overs.slice(-SHOWN_OVERS).join(', ')}</span>
            <RunBars overs={stats.overs.slice(-SHOWN_OVERS)} />
          </Stat>
        </dl>
      )}
    </section>
  );
}
