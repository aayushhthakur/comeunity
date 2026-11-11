import { useCallback, useEffect, useState } from 'react';
import { BookOpen, ExternalLink, FileText, Newspaper, Video } from 'lucide-react';
import TagChip from '../components/TagChip';

interface Tag { skillId: string; relevance: number }
interface Captured { id: number; title: string; type: string; url: string | null; capturedAt: string; passages: number; tags: Tag[]; aligned: boolean }
interface Primer { id: number; title: string; skill: string; difficulty: number; reviewStatus: string }
interface Library { captured: Captured[]; core: Primer[]; skills: { id: string; name: string }[]; alignmentThreshold: number }

const TYPE_ICON: Record<string, typeof Video> = { youtube: Video, article: Newspaper, pdf: FileText };
const TYPE_LABEL: Record<string, string> = { youtube: 'Video', article: 'Article', pdf: 'PDF' };

export default function LibraryPage() {
  const [data, setData] = useState<Library | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    fetch('/api/library').then(r => r.json()).then(res => { setData(res); setError(''); }).catch(() => setError('The API is not reachable.'));
  }, []);

  // Coming back from the extension should show what was just sent.
  useEffect(() => {
    load();
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [load]);

  if (error) return <p className="text-rose">{error}</p>;
  if (!data) return <p className="text-ink-tertiary">Loading your Library…</p>;

  return (
    <section className="space-y-xl">
      <header className="space-y-sm">
        <h1 className="font-serif text-3xl">Library</h1>
        <p className="text-md text-ink-secondary">What you sent with the extension, tagged against the skills map. A source is aligned when a skill scores {data.alignmentThreshold.toFixed(2)} or higher.</p>
      </header>

      <div className="space-y-sm">
        <h2 className="text-sm uppercase tracking-wider text-ink-tertiary">Your captures ({data.captured.length})</h2>
        {data.captured.length === 0 && <p className="text-ink-tertiary">Nothing yet. Open a video, article or PDF and click Send to ComeUnity in the extension.</p>}
        {data.captured.map(source => {
          const Icon = TYPE_ICON[source.type] ?? FileText;
          return (
            <article key={source.id} className="space-y-sm rounded-lg border border-subtle bg-surface p-lg">
              <div className="flex flex-wrap items-start justify-between gap-sm">
                <div className="flex min-w-0 items-start gap-sm">
                  <Icon size={15} className="mt-[3px] shrink-0 text-ink-tertiary" />
                  <div className="min-w-0 space-y-xs">
                    <p className="font-semibold">
                      {source.title}
                      {source.url && (
                        <a href={source.url} target="_blank" rel="noreferrer" aria-label={`Open ${source.title}`} className="ml-sm inline-block align-middle text-ink-tertiary hover:text-teal">
                          <ExternalLink size={12} />
                        </a>
                      )}
                    </p>
                    <p className="font-mono text-xs text-ink-tertiary">
                      {TYPE_LABEL[source.type] ?? source.type} · {new Date(source.capturedAt).toLocaleDateString()} · {source.passages} {source.passages === 1 ? 'passage' : 'passages'}
                    </p>
                  </div>
                </div>
                <span className={`rounded-sm px-sm py-[2px] text-xs font-semibold ${source.aligned ? 'bg-teal text-canvas' : 'border border-subtle text-ink-tertiary'}`}>
                  {source.aligned ? 'Aligned' : 'Not aligned'}
                </span>
              </div>
              {source.tags.length > 0
                ? <div className="flex flex-wrap gap-xs">{source.tags.map(t => <TagChip key={t.skillId} tag={t} skills={data.skills} threshold={data.alignmentThreshold} />)}</div>
                : <p className="text-sm text-ink-tertiary">No skills matched.</p>}
            </article>
          );
        })}
      </div>

      <div className="space-y-sm">
        <h2 className="text-sm uppercase tracking-wider text-ink-tertiary">Core curriculum ({data.core.length})</h2>
        <p className="text-base text-ink-secondary">Primers shared by every student. Reading one here does not change your sprint cards.</p>
        <div className="grid gap-md md:grid-cols-2">
          {data.skills.map(skill => {
            const primers = data.core.filter(p => p.skill === skill.id);
            if (!primers.length) return null;
            return (
              <div key={skill.id} className="space-y-xs rounded-lg border border-subtle bg-surface p-lg">
                <h3 className="font-semibold">{skill.name}</h3>
                <ul className="space-y-xs">
                  {primers.map(primer => (
                    <li key={primer.id} className="flex items-start gap-sm text-base text-ink-secondary">
                      <BookOpen size={13} className="mt-[4px] shrink-0 text-ink-tertiary" />
                      <span>{primer.title}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
