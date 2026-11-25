import { useEffect, useState, type FormEvent } from 'react';
import { BookOpen, Search } from 'lucide-react';
import TagChip from '../components/TagChip';

interface Tag { skillId: string; relevance: number }
interface Chunk { id: number; ord: number; text: string; tags: Tag[]; embedModel: string }
interface Primer { id: number; slug: string; title: string; skill: string; difficulty: number; reviewStatus: string; chunks: Chunk[] }
interface Skill { id: string; name: string; description: string }
interface Edge { from: string; to: string; weight: number }
interface Generic { skills: Skill[]; edges: Edge[]; primers: Primer[]; llmConfigured: boolean; alignmentThreshold: number }
interface Hit { chunkId: number; sourceTitle: string; lake: string; text: string; score: number; tags: Tag[] }

export default function LakePage() {
  const [data, setData] = useState<Generic | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    fetch('/api/lake/generic').then(r => r.json()).then(setData).catch(() => setError('The API is not reachable.'));
  }, []);

  const search = async (e: FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    try {
      const res = await fetch(`/api/lake/search?q=${encodeURIComponent(query)}&limit=5`).then(r => r.json());
      setHits(res.hits);
    } catch {
      setError('Search failed.');
    } finally {
      setSearching(false);
    }
  };

  if (error) return <p className="text-rose">{error}</p>;
  if (!data) return <p className="text-ink-tertiary">Loading the generic lake…</p>;

  const chunkCount = data.primers.reduce((n, p) => n + p.chunks.length, 0);

  return (
    <section className="space-y-xl">
      <header className="space-y-sm">
        <h1 className="font-serif text-3xl">Generic lake</h1>
        <p className="text-md text-ink-secondary">
          What every MBA placement candidate should know, shared by all students: {data.skills.length} skills,{' '}
          {data.edges.length} shared links, {data.primers.length} primers, {chunkCount} tagged passages.
        </p>
        {!data.llmConfigured && (
          <p className="text-sm text-amber">
            Offline mode: no LLM key, so search matches vocabulary and tags come from keywords. Add NVIDIA_API_KEY or GEMINI_API_KEY to .env and run `npm run reembed` for real embeddings.
          </p>
        )}
      </header>

      <label htmlFor="lake-search" className="block pb-xs text-sm text-ink-secondary">Search the lake, for example: entry barriers</label>
      <form onSubmit={search} className="flex gap-sm">
        <div className="flex flex-1 items-center gap-sm rounded-md border border-default bg-surface px-md">
          <Search size={14} className="text-ink-tertiary" />
          <input
            id="lake-search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            className="w-full bg-transparent py-sm text-md outline-none"
          />
        </div>
        <button disabled={searching} className="rounded-md bg-teal px-lg text-md font-semibold text-canvas disabled:opacity-50">
          {searching ? 'Searching…' : 'Search'}
        </button>
      </form>

      {hits && (
        <div className="space-y-sm">
          <h2 className="text-sm uppercase tracking-wider text-ink-tertiary">Top matches</h2>
          {hits.length === 0 && <p className="text-ink-tertiary">Nothing found.</p>}
          {hits.map(hit => (
            <article key={hit.chunkId} className="space-y-sm rounded-lg border border-subtle bg-surface p-lg">
              <div className="flex flex-wrap items-center justify-between gap-sm">
                <span className="font-semibold">{hit.sourceTitle}</span>
                <span className="font-mono text-xs text-ink-tertiary">{hit.lake} · match {hit.score.toFixed(2)}</span>
              </div>
              <p className="text-base text-ink-secondary">{hit.text}</p>
              <div className="flex flex-wrap gap-xs">{hit.tags.map(t => <TagChip key={t.skillId} tag={t} skills={data.skills} threshold={data.alignmentThreshold} />)}</div>
            </article>
          ))}
        </div>
      )}

      <div className="grid gap-lg md:grid-cols-2">
        {data.skills.map(skill => {
          const primers = data.primers.filter(p => p.skill === skill.id);
          return (
            <div key={skill.id} className="space-y-sm rounded-lg border border-subtle bg-surface p-lg">
              <h2 className="text-lg font-semibold">{skill.name}</h2>
              <p className="text-base text-ink-secondary">{skill.description}</p>
              <ul className="space-y-xs">
                {primers.map(primer => (
                  <li key={primer.id}>
                    <button
                      onClick={() => setOpen(open === primer.id ? null : primer.id)}
                      aria-expanded={open === primer.id}
                      className="flex w-full items-center gap-sm rounded-sm py-xs text-left text-base hover:text-teal"
                    >
                      <BookOpen size={13} className="shrink-0 text-ink-tertiary" />
                      <span className="flex-1">{primer.title}</span>
                      <span className="font-mono text-xs text-ink-tertiary">difficulty {primer.difficulty} · {primer.reviewStatus.replace('_', ' ')}</span>
                    </button>
                    {open === primer.id && (
                      <div className="mt-sm space-y-md border-l border-subtle pl-md">
                        {primer.chunks.map(chunk => (
                          <div key={chunk.id} className="space-y-xs">
                            <p className="text-sm text-ink-secondary">{chunk.text}</p>
                            <div className="flex flex-wrap gap-xs">{chunk.tags.map(t => <TagChip key={t.skillId} tag={t} skills={data.skills} threshold={data.alignmentThreshold} />)}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
