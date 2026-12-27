import { Sparkles } from 'lucide-react';
import { Card } from './ui.jsx';

export default function InningsSummary({ summary }) {
  if (!summary) return null;
  return (
    <Card id="summary" title={`${summary.team} innings`} icon={<Sparkles aria-hidden="true" className="size-5 text-violet-700" />}>
      <p className="font-medium">{summary.headline}</p>
      <ul className="mt-2 list-disc pl-5 text-slate-700">
        {summary.highlights.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </Card>
  );
}
