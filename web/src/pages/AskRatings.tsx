import { useEffect, useState } from 'react';

const REASON: Record<string, string> = { wrong: 'Something is wrong', not_answered: "Didn't answer my question", too_general: 'Too general', wrong_case: "The case didn't fit" };
interface Group { version: string; kind: string | null; liked: number; notHelpful: number }
interface Rated { id: number; question: string; answer: string; answeredBy: string; liked: boolean; reason: string | null; ratedAt: string; version: string | null; kind: string | null; sources: string[]; caseTitle: string | null }

// Below this many ratings a share says little, so only the counts are shown.
const ENOUGH = 20;

// What students thought of Ask's answers, the unhelpful ones first. For reading only: a
// person decides what to change.
export default function AskRatings() {
  const [data, setData] = useState<{ groups: Group[]; rated: Rated[] } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    fetch('/api/admin/ratings').then(async r => (r.ok ? setData(await r.json()) : setError('The ratings could not be loaded.'))).catch(() => setError('The API is not reachable.'));
  }, []);
  if (error) return <p role="alert" className="text-rose">{error}</p>;
  if (!data) return <p className="text-ink-tertiary">Loading the ratings…</p>;
  if (!data.rated.length) return <p className="text-ink-tertiary">No answer has been rated yet.</p>;
  return (
    <div className="space-y-lg">
      <p className="max-w-2xl text-sm text-ink-secondary">
        Ratings change nothing in Ask by themselves. A like means the answer helped, not that it is right. The share liked appears after {ENOUGH} ratings.
      </p>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-subtle text-left font-mono text-xs text-ink-tertiary">
            <th className="py-xs font-normal">Version</th><th className="py-xs font-normal">Kind of question</th>
            <th className="py-xs text-right font-normal">Liked</th><th className="py-xs text-right font-normal">Not helpful</th><th className="py-xs text-right font-normal">Share liked</th>
          </tr>
        </thead>
        <tbody>
          {data.groups.map(g => (
            <tr key={`${g.version}-${g.kind}`} className="border-b border-subtle">
              <td className="py-xs font-mono">{g.version}</td><td className="py-xs">{g.kind ?? 'not sorted'}</td>
              <td className="py-xs text-right font-mono">{g.liked}</td><td className="py-xs text-right font-mono">{g.notHelpful}</td>
              <td className="py-xs text-right font-mono">{g.liked + g.notHelpful >= ENOUGH ? `${Math.round((100 * g.liked) / (g.liked + g.notHelpful))}%` : '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="space-y-sm">
        {data.rated.map(r => (
          <article key={r.id} className="space-y-sm rounded-lg border border-subtle bg-surface p-lg">
            <p className="font-mono text-xs text-ink-tertiary">
              <span className={r.liked ? 'text-teal' : 'text-rose'}>{r.liked ? 'Liked' : 'Not helpful'}</span>
              {r.reason && ` · ${REASON[r.reason]}`}{r.kind && ` · ${r.kind}`}{r.version && ` · ${r.version}`}
            </p>
            <p className="text-md">{r.question}</p>
            <details className="text-sm text-ink-secondary">
              <summary className="cursor-pointer text-ink-tertiary">{r.answeredBy === 'none' ? 'Ask declined this' : 'Read the answer'}</summary>
              <p className="whitespace-pre-line pt-xs leading-relaxed">{r.answer}</p>
              {r.caseTitle && <p className="pt-xs">Case offered: {r.caseTitle}</p>}
              {r.sources.length > 0 && <p className="pt-xs">Sources: {r.sources.join('; ')}</p>}
            </details>
          </article>
        ))}
      </div>
    </div>
  );
}
