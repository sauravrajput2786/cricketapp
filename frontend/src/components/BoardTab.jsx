import { Card, Loaded, Note } from './ui.jsx';

export default function BoardTab({ user, rows, error, onRetry }) {
  return (
    <Card id="board" title="Leaderboard">
      <Loaded data={rows} error={error} onRetry={onRetry}>
        {(list) =>
          list.length === 0 ? (
            <Note>No scores yet. Predict the next over to be first.</Note>
          ) : (
            <table className="w-full tabular-nums">
              <caption className="sr-only">Prediction points</caption>
              <thead>
                <tr className="border-b border-stone-300 text-left text-sm text-stone-600">
                  <th scope="col" className="w-10 py-2 font-medium">#</th>
                  <th scope="col" className="py-2 font-medium">Fan</th>
                  <th scope="col" className="py-2 text-right font-medium">Correct</th>
                  <th scope="col" className="py-2 pl-3 text-right font-medium">Points</th>
                </tr>
              </thead>
              <tbody>
                {list.map((row) => (
                  <tr key={row.userId} className={`border-b border-stone-200 ${row.userId === user?.id ? 'bg-emerald-100' : ''}`}>
                    <td className="py-2.5">{row.rank}</td>
                    <th scope="row" className="py-2.5 text-left font-semibold break-all">
                      {row.name}
                      {row.userId === user?.id && ' (you)'}
                    </th>
                    <td className="py-2.5 text-right">
                      {row.correct}/{row.predictions}
                    </td>
                    <td className="py-2.5 pl-3 text-right text-lg font-bold">{row.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        }
      </Loaded>
    </Card>
  );
}
