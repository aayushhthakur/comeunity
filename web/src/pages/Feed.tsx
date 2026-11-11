import { useCallback, useEffect, useState } from 'react';
import { Check, ExternalLink } from 'lucide-react';
import TagChip from '../components/TagChip';
import Kicker from '../ported/mailroom/Kicker';
import ReadMore from '../ported/mailroom/ReadMore';
import StorySheet from '../ported/mailroom/StorySheet';

interface Tag { skillId: string; relevance: number }
interface Item {
  sourceId: number; title: string; kind: 'primer' | 'capture'; type: string; url: string | null; capturedAt: string;
  tags: Tag[]; excerpt: string; score: number; onInterest: boolean; read: boolean;
  cards: { id: number; title: string; status: string }[];
}
interface Feed { items: Item[]; interests: string[]; goal: { title: string } | null; skills: { id: string; name: string }[]; alignmentThreshold: number }
interface Opened { id: number; title: string; body: string; url: string | null }

const STATUS_LABEL: Record<string, string> = { backlog: 'Backlog', this_sprint: 'This sprint', in_progress: 'In progress', ready_to_verify: 'Ready to verify', done: 'Done' };

export default function FeedPage() {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [error, setError] = useState('');
  const [skill, setSkill] = useState('all');
  const [opened, setOpened] = useState<{ item: Item; source: Opened } | null>(null);

  const load = useCallback(() => {
    fetch('/api/feed').then(r => r.json()).then(res => { setFeed(res); setError(''); }).catch(() => setError('The API is not reachable.'));
  }, []);
  useEffect(load, [load]);

  const open = async (item: Item) => {
    const res = await fetch(`/api/feed/${item.sourceId}/open`, { method: 'POST' });
    if (!res.ok) return setError('That item could not be opened.');
    setOpened({ item, source: await res.json() });
    load();
  };

  if (error) return <p className="text-rose">{error}</p>;
  if (!feed) return <p className="text-ink-tertiary">Loading your feed…</p>;

  const name = (id: string) => feed.skills.find(s => s.id === id)?.name ?? id;
  const topSkill = (item: Item) => item.tags[0]?.skillId;
  const kicker = (item: Item) => `${item.kind === 'primer' ? 'Primer' : 'Your capture'}${topSkill(item) ? ` · ${name(topSkill(item)!)}` : ''}`;
  const inFeed = [...new Set(feed.items.flatMap(i => i.tags.filter(t => t.relevance >= feed.alignmentThreshold).map(t => t.skillId)))];
  const items = skill === 'all' ? feed.items : feed.items.filter(i => i.tags.some(t => t.skillId === skill && t.relevance >= feed.alignmentThreshold));
  const [lead, ...rest] = items;

  const Meta = ({ item }: { item: Item }) => (
    <div className="flex flex-wrap items-center gap-xs">
      {item.tags.slice(0, 3).map(t => <TagChip key={t.skillId} tag={t} skills={feed.skills} threshold={feed.alignmentThreshold} />)}
      {item.read && <span className="inline-flex items-center gap-[3px] font-mono text-xs text-ink-tertiary"><Check size={11} />Read</span>}
    </div>
  );

  return (
    <section className="space-y-xl">
      <header className="space-y-sm border-b border-subtle pb-lg">
        <h1 className="font-serif text-3xl">Your feed</h1>
        <p className="text-md text-ink-secondary">
          Primers chosen by {feed.goal ? `your goal (${feed.goal.title}) and your interests` : 'your interests'}, plus what you captured.
          Reading a primer here never moves a sprint card.
        </p>
        <nav aria-label="Skills" className="flex flex-wrap gap-xs pt-xs">
          {['all', ...inFeed].map(id => (
            <button key={id} onClick={() => setSkill(id)} aria-pressed={skill === id}
              className={`rounded-sm border px-sm py-[3px] font-mono text-xs uppercase tracking-wider ${skill === id ? 'border-teal bg-teal text-canvas' : 'border-subtle text-ink-secondary hover:text-ink-primary'}`}>
              {id === 'all' ? 'All' : name(id)}{feed.interests.includes(id) && skill !== id ? ' ·' : ''}
            </button>
          ))}
        </nav>
      </header>

      {!lead && <p className="text-ink-tertiary">Nothing here yet. Pick interests in Onboarding, or send something with the extension.</p>}

      {lead && (
        <div className="grid gap-xl lg:grid-cols-[2fr_1fr]">
          <article className="space-y-md">
            <Kicker>{kicker(lead)}</Kicker>
            <h2 className="font-serif text-4xl">{lead.title}</h2>
            <p className="text-lg text-ink-secondary">{lead.excerpt}</p>
            <Meta item={lead} />
            <ReadMore onClick={() => open(lead)} />
          </article>
          <div className="space-y-lg border-subtle lg:border-l lg:pl-xl">
            {rest.slice(0, 3).map(item => (
              <article key={item.sourceId} className="space-y-xs border-b border-subtle pb-lg last:border-b-0">
                <Kicker>{kicker(item)}</Kicker>
                <button onClick={() => open(item)} className="text-left font-serif text-xl hover:text-teal">{item.title}</button>
                <Meta item={item} />
              </article>
            ))}
          </div>
        </div>
      )}

      {rest.length > 3 && (
        <div className="grid gap-xl border-t border-subtle pt-xl md:grid-cols-2 lg:grid-cols-3">
          {rest.slice(3).map(item => (
            <article key={item.sourceId} className="space-y-sm">
              <Kicker>{kicker(item)}</Kicker>
              <h3 className="font-serif text-xl">{item.title}</h3>
              <p className="text-base text-ink-secondary">{item.excerpt}</p>
              <Meta item={item} />
              <ReadMore onClick={() => open(item)} />
            </article>
          ))}
        </div>
      )}

      <StorySheet open={!!opened} onClose={() => setOpened(null)} label={opened?.source.title ?? 'Feed item'}>
        {opened && (
          <div className="space-y-lg p-xl">
            <Kicker>{kicker(opened.item)}</Kicker>
            <h2 className="pr-xl font-serif text-3xl">{opened.source.title}</h2>
            <div className="flex flex-wrap gap-xs">{opened.item.tags.slice(0, 4).map(t => <TagChip key={t.skillId} tag={t} skills={feed.skills} threshold={feed.alignmentThreshold} />)}</div>
            <div className="border border-subtle bg-canvas p-md text-sm text-ink-secondary">
              {opened.item.kind === 'primer'
                ? 'Reading this primer is recorded, and nothing else. A card moves to Ready to verify only when you capture your own material on its skill, and to Done only when you pass the test.'
                : opened.item.cards.length
                  ? <>Linked to {opened.item.cards.map(c => `${c.title} (${STATUS_LABEL[c.status] ?? c.status})`).join(', ')}.</>
                  : 'This capture is not linked to a sprint card.'}
            </div>
            <div className="space-y-md whitespace-pre-wrap text-md leading-relaxed text-ink-primary">{opened.source.body}</div>
            {opened.source.url && (
              <a href={opened.source.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-xs border border-subtle px-md py-xs text-sm hover:border-teal hover:text-teal">
                Open the source <ExternalLink size={12} />
              </a>
            )}
          </div>
        )}
      </StorySheet>
    </section>
  );
}
