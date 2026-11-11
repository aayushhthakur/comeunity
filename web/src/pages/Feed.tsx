import { useCallback, useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

interface Tag { skillId: string; relevance: number }
interface Item {
  sourceId: number; title: string; kind: 'primer' | 'capture'; type: string; url: string | null; capturedAt: string;
  tags: Tag[]; excerpt: string; score: number; onInterest: boolean; read: boolean;
  cards: { id: number; title: string; status: string }[];
}
interface Feed { items: Item[]; interests: string[]; goal: { title: string } | null; skills: { id: string; name: string }[]; alignmentThreshold: number }
interface Opened { id: number; title: string; body: string; url: string | null }

const STATUS_LABEL: Record<string, string> = { backlog: 'Backlog', this_sprint: 'This sprint', in_progress: 'In progress', ready_to_verify: 'Ready to verify', done: 'Done' };

// The feed is laid out as a newspaper front page: a masthead, a lead story, briefs
// beside it and ruled columns below. There are no photos; the type does the work.
// How many stories sit beside the lead before the rest drop into the columns below.
const BRIEFS = 3;

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const smallCaps = 'font-sans text-[11px] font-semibold uppercase tracking-[0.14em]';
const kicker = cn(smallCaps, 'text-[#8C1D18]');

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
  const aligned = (t: Tag) => t.relevance >= feed.alignmentThreshold;
  const section = (item: Item) => (item.tags[0] ? name(item.tags[0].skillId) : item.kind === 'primer' ? 'Primer' : 'Capture');
  const kind = (item: Item) => (item.kind === 'primer' ? 'Primer' : 'Your capture');

  const inFeed = [...new Set(feed.items.flatMap(i => i.tags.filter(aligned).map(t => t.skillId)))];
  const items = skill === 'all' ? feed.items : feed.items.filter(i => i.tags.some(t => t.skillId === skill && aligned(t)));
  const [lead, ...rest] = items;
  const briefs = rest.slice(0, BRIEFS);
  const below = rest.slice(BRIEFS);
  const captures = below.filter(i => i.kind === 'capture');
  const primers = below.filter(i => i.kind === 'primer');
  const unread = feed.items.filter(i => !i.read).length;

  const Byline = ({ item }: { item: Item }) => (
    <p className="font-body text-[13px] italic text-muted-foreground">
      {kind(item)} · {day(item.capturedAt)}{item.read ? ' · Read' : ''}{item.onInterest && !item.read ? ' · Your interest' : ''}
    </p>
  );

  // Relevance of the item to each skill, as a line of small type. Bold means aligned.
  const Relevance = ({ item, max = 3 }: { item: Item; max?: number }) => (
    <p className="font-sans text-[11px] text-muted-foreground">
      {item.tags.slice(0, max).map((t, i) => (
        <span key={t.skillId} className={cn(aligned(t) && 'font-semibold text-foreground')}>
          {i > 0 && <span className="font-normal text-muted-foreground"> · </span>}{name(t.skillId)} {Math.round(t.relevance * 100)}%
        </span>
      ))}
    </p>
  );

  const SectionHead = ({ children }: { children: React.ReactNode }) => (
    <div className="flex items-center gap-md border-t-[3px] border-double pt-sm">
      <h2 className={smallCaps}>{children}</h2>
      <span aria-hidden className="h-px flex-1 bg-foreground/30" />
    </div>
  );

  const Story = ({ item, size = 'md' }: { item: Item; size?: 'sm' | 'md' }) => (
    <button onClick={() => open(item)} className="group block w-full space-y-xs text-left">
      <p className={kicker}>{section(item)}</p>
      <h3 className={cn('font-headline font-bold leading-[1.12] group-hover:underline', size === 'sm' ? 'text-[19px]' : 'text-[23px]', item.read && 'font-normal')}>{item.title}</h3>
      <Byline item={item} />
      <p className={cn('font-body text-[15px] leading-[1.5] text-foreground/85', size === 'sm' ? 'line-clamp-2' : 'line-clamp-4')}>{item.excerpt}</p>
      <Relevance item={item} max={size === 'sm' ? 2 : 3} />
    </button>
  );

  return (
    <section className="paper rounded-[3px] bg-background px-lg py-xl shadow-[0_1px_0_rgba(0,0,0,0.4),0_18px_40px_-18px_rgba(0,0,0,0.7)] sm:px-2xl">
      <div className={cn(smallCaps, 'flex flex-wrap items-center justify-between gap-sm border-b pb-sm font-medium')}>
        <span>{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span>
        <span>{feed.goal ? `Edition for: ${feed.goal.title}` : 'Your edition'}</span>
        <span>{unread} unread of {feed.items.length}</span>
      </div>

      <header className="py-lg text-center">
        <h1 className="font-headline text-[44px] font-black leading-none tracking-tight sm:text-[76px]">The ComeUnity Daily</h1>
        <p className="pt-sm font-body text-[15px] italic text-muted-foreground">
          Primers chosen by {feed.goal ? 'your goal and your interests' : 'your interests'}, and what you captured. Reading here never moves a sprint card.
        </p>
      </header>

      <nav aria-label="Skills" className={cn(smallCaps, 'flex flex-wrap justify-center gap-x-lg gap-y-xs border-y-[3px] border-double py-sm font-medium')}>
        {['all', ...inFeed].map(id => (
          <button key={id} aria-pressed={skill === id} onClick={() => setSkill(id)}
            className={cn('uppercase tracking-[0.14em] underline-offset-4 hover:underline', skill === id ? 'font-bold underline decoration-2' : 'text-muted-foreground')}>
            {id === 'all' ? 'Front page' : name(id)}
          </button>
        ))}
      </nav>

      {!lead && (
        <p className="py-3xl text-center font-body text-[17px] italic text-muted-foreground">
          No stories in this edition yet. Pick interests under Preferences, or send something with the extension.{' '}
          {skill !== 'all' && <button onClick={() => setSkill('all')} className="text-foreground underline">Back to the front page</button>}
        </p>
      )}

      {lead && (
        <div className="grid gap-xl py-xl lg:grid-cols-3">
          <article className="space-y-md lg:col-span-2 lg:border-r lg:border-foreground/30 lg:pr-xl">
            <p className={kicker}>{section(lead)}</p>
            <h2 className="font-headline text-[36px] font-black leading-[1.04] tracking-tight sm:text-[52px]">
              <button onClick={() => open(lead)} className="text-left hover:underline">{lead.title}</button>
            </h2>
            <Byline item={lead} />
            <p className="drop-cap font-body text-[18px] leading-[1.55]">{lead.excerpt}</p>
            <div className="flex flex-wrap items-center justify-between gap-md border-t border-foreground/30 pt-sm">
              <Relevance item={lead} max={4} />
              <button onClick={() => open(lead)} className={cn(smallCaps, 'underline underline-offset-4 hover:text-[#8C1D18]')}>Continue reading →</button>
            </div>
          </article>

          {briefs.length > 0 && (
            <aside aria-label="Also in this edition" className="divide-y divide-foreground/30">
              {briefs.map(item => <div key={item.sourceId} className="py-md first:pt-0 last:pb-0"><Story item={item} size="sm" /></div>)}
            </aside>
          )}
        </div>
      )}

      {captures.length > 0 && (
        <div className="space-y-lg pb-xl">
          <SectionHead>From your notebook</SectionHead>
          <div className="grid gap-x-xl gap-y-lg md:grid-cols-2 md:[&>*:nth-child(even)]:border-l md:[&>*:nth-child(even)]:border-foreground/30 md:[&>*:nth-child(even)]:pl-xl">
            {captures.map(item => <div key={item.sourceId}><Story item={item} size="sm" /></div>)}
          </div>
        </div>
      )}

      {primers.length > 0 && (
        <div className="space-y-lg pb-md">
          <SectionHead>Primers for you</SectionHead>
          <div className="gap-xl [column-rule:1px_solid_rgba(30,25,20,0.3)] sm:columns-2 lg:columns-3">
            {primers.map(item => <div key={item.sourceId} className="mb-lg break-inside-avoid border-b border-foreground/20 pb-lg"><Story item={item} /></div>)}
          </div>
        </div>
      )}

      <Sheet open={!!opened} onOpenChange={o => !o && setOpened(null)}>
        <SheetContent className="paper w-full overflow-y-auto border-l bg-background p-0 sm:max-w-[640px]">
          {opened && (
            <article className="space-y-lg p-xl pt-2xl">
              <SheetHeader className="space-y-sm border-b-[3px] border-double pb-md text-left">
                <p className={kicker}>{section(opened.item)}</p>
                <SheetTitle className="font-headline text-[38px] font-black leading-[1.05] tracking-tight text-foreground">{opened.source.title}</SheetTitle>
                <SheetDescription className="font-body text-[14px] italic text-muted-foreground">{kind(opened.item)} · {day(opened.item.capturedAt)}</SheetDescription>
                <Relevance item={opened.item} max={4} />
              </SheetHeader>
              <p className="border-l-2 pl-md font-body text-[14px] italic leading-relaxed text-muted-foreground">
                {opened.item.kind === 'primer'
                  ? 'Reading this primer is recorded, and nothing else. A card moves to Ready to verify only when you capture your own material on its skill, and to Done only when you pass the test.'
                  : opened.item.cards.length
                    ? <>Linked to {opened.item.cards.map(c => `${c.title} (${STATUS_LABEL[c.status] ?? c.status})`).join(', ')}.</>
                    : 'This capture is not linked to a sprint card.'}
              </p>
              <div className="drop-cap whitespace-pre-wrap font-body text-[17px] leading-[1.65]">{opened.source.body}</div>
              {opened.source.url && (
                <a href={opened.source.url} target="_blank" rel="noreferrer" className={cn(smallCaps, 'inline-flex items-center gap-xs underline underline-offset-4')}>
                  Open the source <ExternalLink size={12} />
                </a>
              )}
            </article>
          )}
        </SheetContent>
      </Sheet>
    </section>
  );
}
