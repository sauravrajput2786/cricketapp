import { ClipboardList } from 'lucide-react';
import { useEffect, useState } from 'react';
import { loadScorecard } from '../api.js';
import { Card, Loaded, Note } from './ui.jsx';

function Table({ caption, head, rows }) {
  return (
    <table className="w-full text-sm tabular-nums">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="border-b border-slate-300 text-slate-600">
          {head.map((label, i) => (
            <th key={label} scope="col" className={`py-2 font-medium ${i ? 'pl-3 text-right' : 'text-left'}`}>
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(([name, ...cells]) => (
          <tr key={name} className="border-b border-slate-200">
            <th scope="row" className="py-2 text-left font-medium">
              {name}
            </th>
            {cells.map((cell, i) => (
              <td key={head[i + 1]} className="py-2 pl-3 text-right">
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function Scorecard({ matchId, lastSeq }) {
  const [card, setCard] = useState(null);
  const [error, setError] = useState('');
  const [tries, setTries] = useState(0);

  // Refresh after every ball while this view is open.
  useEffect(() => {
    let old = false;
    loadScorecard(matchId)
      .then((data) => !old && (setCard(data), setError('')))
      .catch((err) => !old && setError(err.message));
    return () => {
      old = true;
    };
  }, [matchId, lastSeq, tries]);

  return (
    <Card id="card" title="Scorecard" icon={<ClipboardList aria-hidden="true" className="size-5 text-brand-600" />}>
      <Loaded data={card} error={error} onRetry={() => setTries(tries + 1)}>
        {({ innings }) =>
          innings.length === 0 ? (
            <Note>The scorecard fills in after the first ball.</Note>
          ) : (
            <div className="grid gap-6">
              {[...innings].reverse().map((inn) => (
                <div key={inn.innings}>
                  <h3 className="flex justify-between py-2 font-bold">
                    {inn.team}
                    <span className="tabular-nums">
                      {inn.score.runs}/{inn.score.wickets} ({inn.score.overs})
                    </span>
                  </h3>
                  <Table
                    caption={`${inn.team} batting`}
                    head={['Batter', 'R', 'B', '4s', '6s', 'SR']}
                    rows={inn.batting.map((b) => [
                      `${b.name}${b.out ? ` (${b.howOut ?? 'out'})` : ' *'}`,
                      b.runs,
                      b.balls,
                      b.fours,
                      b.sixes,
                      b.strikeRate.toFixed(1),
                    ])}
                  />
                  <p className="py-2 text-sm text-slate-600">Extras {inn.extras}. * means not out.</p>
                  <Table
                    caption={`${inn.bowlingTeam} bowling`}
                    head={['Bowler', 'O', 'R', 'W', 'Econ']}
                    rows={inn.bowling.map((b) => [b.name, b.overs, b.runs, b.wickets, b.economy.toFixed(2)])}
                  />
                </div>
              ))}
            </div>
          )
        }
      </Loaded>
    </Card>
  );
}
