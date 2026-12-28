import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { config } from '@comeunity/shared';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { professorName } from '@/lib/professor';
import BohoScene, { DriftPhoto, Sprig } from '@/components/BohoScene';

interface Tag { skillId: string; relevance: number }
interface LeadImage { url: string; alt: string; photographer: string; photographerUrl: string; photoUrl: string }
interface Base { key: string; title: string; date: string; excerpt: string; skillIds: string[] }
type Capture = Base & { kind: 'capture'; sourceId: number; type: string; url: string | null; professor: string | null; tags: Tag[]; read: boolean; image: LeadImage | null; cards: { id: number; title: string; status: string }[] };
type Card = Base & { kind: 'card'; cardId: number; storyPoints: number; answers: number; score: number };
type ArenaDay = Base & { kind: 'arena'; answers: number; correct: number; score: number; xp: number };
type Item = Capture | Card | ArenaDay;
interface Feed { items: Item[]; goal: { title: string } | null; skills: { id: string; name: string }[]; alignmentThreshold: number }
interface Opened { id: number; title: string; body: string; url: string | null; summary: string | null; summaryMissing: boolean }

const STATUS_LABEL: Record<string, string> = { backlog: 'Backlog', this_sprint: 'This sprint', in_progress: 'In progress', ready_to_verify: 'Ready to verify', done: 'Done' };
const KIND_LABEL: Record<Item['kind'], string> = { capture: 'Your capture', card: 'Sprint card passed', arena: 'Arena' };
// Where a story came from: a professor by name, for material the student added from one.
const origin = (item: Item) => (item.kind === 'capture' && item.professor ? `From ${professorName(item.professor)}` : KIND_LABEL[item.kind]);

// The feed is laid out as a newspaper front page in the Bohemian style: a masthead set in a
// layered landscape that parallaxes as the page scrolls, a lead story, briefs beside it and
// ruled columns below. A capture carries one lead photo; the type does the rest.
// How many stories sit beside the lead before the rest drop into the columns below.
const BRIEFS = 3;
const { practice } = config.features;

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const smallCaps = 'font-sans text-[11px] font-semibold uppercase tracking-[0.14em]';
const kicker = cn(smallCaps, 'text-[hsl(var(--terracotta))]');
const link = cn(smallCaps, 'underline underline-offset-4 hover:text-[hsl(var(--terracotta))]');

export default function FeedPage() {
  const navigate = useNavigate();
  const [feed, setFeed] = useState<Feed | null>(null);
  const [error, setError] = useState('');
  const [skill, setSkill] = useState('all');
  // `source` is null while the capture is being fetched, which the first time includes writing its article.
  const [opened, setOpened] = useState<{ item: Capture; source: Opened | null } | null>(null);
  const [fullText, setFullText] = useState(false);

  const load = useCallback(() => {
    fetch('/api/feed').then(r => r.json()).then((res: Feed) => {
      setFeed(practice ? res : { ...res, items: res.items.filter(i => i.kind === 'capture') });
      setError('');
    }).catch(() => setError('The API is not reachable.'));
  }, []);
  useEffect(load, [load]);

  // A capture opens to the article written from it. A passed card and an Arena day lead to their own screens.
  const open = async (item: Item) => {
    if (item.kind === 'card') return navigate('/sprint');
    if (item.kind === 'arena') return navigate('/arena');
    setFullText(false);
    setOpened({ item, source: null });
    const res = await fetch(`/api/feed/${item.sourceId}/open`, { method: 'POST' }).catch(() => null);
    if (!res?.ok) {
      setOpened(null);
      return void toast.error('That item could not be opened.');
    }
    const source: Opened = await res.json();
    // Ignored if the student has closed the sheet or opened another capture meanwhile.
    setOpened(o => (o?.item.key === item.key ? { item, source } : o));
    load();
  };

  if (error) return <p className="text-rose">{error}</p>;
  if (!feed) return <p className="text-ink-tertiary">Loading your feed…</p>;

  const name = (id: string) => feed.skills.find(s => s.id === id)?.name ?? id;
  const aligned = (t: Tag) => t.relevance >= feed.alignmentThreshold;
  const section = (item: Item) => (item.skillIds[0] ? name(item.skillIds[0]) : KIND_LABEL[item.kind]);

  const inFeed = [...new Set(feed.items.flatMap(i => i.skillIds))];
  const items = skill === 'all' ? feed.items : feed.items.filter(i => i.skillIds.includes(skill));
  const [lead, ...rest] = items;
  const briefs = rest.slice(0, BRIEFS);
  const below = rest.slice(BRIEFS);
  const captures = below.filter(i => i.kind === 'capture');
  const cards = below.filter(i => i.kind === 'card');
  const arena = below.filter(i => i.kind === 'arena');
  const count = (kind: Item['kind']) => feed.items.filter(i => i.kind === kind).length;

  const Byline = ({ item }: { item: Item }) => (
    <p className="font-body text-[13px] italic text-muted-foreground">
      {origin(item)} · {day(item.date)}{item.kind === 'capture' && item.read ? ' · Read' : ''}
    </p>
  );

  // For a capture, its relevance to each skill (bold means aligned). For the rest, the skills covered.
  const Relevance = ({ item, max = 3 }: { item: Item; max?: number }) => (
    <p className="font-sans text-[11px] text-muted-foreground">
      {item.kind === 'capture'
        ? item.tags.slice(0, max).map((t, i) => (
          <span key={t.skillId} className={cn(aligned(t) && 'font-semibold text-foreground')}>
            {i > 0 && <span className="font-normal text-muted-foreground"> · </span>}{name(t.skillId)} {Math.round(t.relevance * 100)}%
          </span>
        ))
        : item.skillIds.slice(0, max).map(name).join(' · ')}
    </p>
  );

  // The capture's lead photo, credited the way Unsplash asks.
  const Photo = ({ image }: { image: LeadImage }) => (
    <figure className="space-y-xs">
      <DriftPhoto src={image.url} alt={image.alt} className="arch aspect-[16/9] w-full border border-foreground/30" />
      <figcaption className="font-sans text-[11px] text-muted-foreground">
        Photo: <a href={image.photographerUrl} target="_blank" rel="noreferrer" className="underline">{image.photographer}</a>
        {' / '}<a href={image.photoUrl} target="_blank" rel="noreferrer" className="underline">Unsplash</a>
      </figcaption>
    </figure>
  );

  const SectionHead = ({ children }: { children: React.ReactNode }) => (
    // More room above a section head than below it, so it reads as the start of what follows.
    <div className="flex items-center gap-md border-t-[3px] border-double pt-sm">
      <Sprig className="h-[14px] w-[34px] shrink-0" />
      <h2 className={smallCaps}>{children}</h2>
      <span aria-hidden className="h-px flex-1 bg-foreground/30" />
    </div>
  );

  const Story = ({ item, size = 'md' }: { item: Item; size?: 'sm' | 'md' }) => (
    <button onClick={() => open(item)} className="group block w-full space-y-xs text-left">
      <p className={kicker}>{section(item)}</p>
      <h3 className={cn('font-headline font-bold leading-[1.12] group-hover:underline', size === 'sm' ? 'text-[19px]' : 'text-[23px]')}>{item.title}</h3>
      <Byline item={item} />
      <p className={cn('font-body text-[15px] leading-[1.5] text-foreground/85', size === 'sm' ? 'line-clamp-2' : 'line-clamp-4')}>{item.excerpt}</p>
      <Relevance item={item} max={size === 'sm' ? 2 : 3} />
    </button>
  );

  const Columns = ({ title, list }: { title: string; list: Item[] }) => (
    list.length === 0 ? null : (
      <div className="space-y-md pt-xl">
        <SectionHead>{title}</SectionHead>
        <div className="grid gap-x-xl gap-y-lg md:grid-cols-2 md:[&>*:nth-child(even)]:border-l md:[&>*:nth-child(even)]:border-foreground/30 md:[&>*:nth-child(even)]:pl-xl">
          {list.map(item => <div key={item.key}><Story item={item} size="sm" /></div>)}
        </div>
      </div>
    )
  );

  return (
    <section className="paper rounded-[3px] bg-background px-lg py-xl shadow-[0_1px_0_rgba(0,0,0,0.4),0_18px_40px_-18px_rgba(0,0,0,0.7)] sm:px-2xl">
      <div className={cn(smallCaps, 'flex flex-wrap items-center justify-between gap-sm border-b pb-sm font-medium')}>
        <span>{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span>
        <span>{feed.goal ? `Edition for: ${feed.goal.title}` : 'Your edition'}</span>
        <span>{count('capture')} saved{practice && ` · ${count('card')} cards passed · ${count('arena')} Arena days`}</span>
      </div>

      <header className="pt-lg">
        <BohoScene>
          <div className="text-center">
            <p className={cn(kicker, 'pb-sm')}>Your edition</p>
            <h1 className="font-headline text-[34px] font-black leading-[1.05] tracking-tight sm:text-[76px]">The ComeUnity Daily</h1>
          </div>
        </BohoScene>
        <div aria-hidden className="block-print mt-md" />
        <div className="mx-auto max-w-2xl py-lg text-center">
          <p className="font-body text-[16px] italic text-muted-foreground">
            {practice
              ? 'A record of what you have done: what you captured, the sprint cards you passed and your days in the Arena.'
              : 'What you have captured or added from a professor, written up for you to read.'}
          </p>
          {practice && (
            <p className={cn(smallCaps, 'pt-sm font-medium text-muted-foreground')}>
              Learning apps track what you consumed. ComeUnity tracks what you can actually do.
            </p>
          )}
        </div>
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
        <div className="mx-auto max-w-xl space-y-md py-3xl">
          <p className="font-body text-[17px] italic text-muted-foreground">
            Nothing to report yet. Send something with the extension, {practice ? 'answer a set in the Arena' : 'upload a file to your library'}, or add a professor's notes.
          </p>
          <div className="flex flex-wrap gap-lg">
            {skill !== 'all'
              ? <button onClick={() => setSkill('all')} className={link}>Back to the front page</button>
              : <>
                <button onClick={() => navigate('/library')} className={link}>Add to your library →</button>
                <button onClick={() => navigate('/professors')} className={link}>Find a professor →</button>
                {practice && <button onClick={() => navigate('/arena')} className={link}>Answer today's Arena set →</button>}
              </>}
          </div>
        </div>
      )}

      {lead && (
        <div className="grid gap-xl py-xl lg:grid-cols-3">
          <article className="space-y-md lg:col-span-2 lg:border-r lg:border-foreground/30 lg:pr-xl">
            <p className={kicker}>{section(lead)}</p>
            <h2 className="font-headline text-[36px] font-black leading-[1.04] tracking-tight sm:text-[52px]">
              <button onClick={() => open(lead)} className="text-left hover:underline">{lead.title}</button>
            </h2>
            <Byline item={lead} />
            {lead.kind === 'capture' && lead.image && <Photo image={lead.image} />}
            <p className="drop-cap font-body text-[18px] leading-[1.55]">{lead.excerpt}</p>
            <div className="flex flex-wrap items-center justify-between gap-md border-t border-foreground/30 pt-sm">
              <Relevance item={lead} max={4} />
              <button onClick={() => open(lead)} className={link}>
                {lead.kind === 'capture' ? 'Continue reading →' : lead.kind === 'card' ? 'Open the sprint board →' : 'Open the Arena →'}
              </button>
            </div>
          </article>

          {briefs.length > 0 && (
            <aside aria-label="Also in this edition" className="divide-y divide-foreground/30">
              {briefs.map(item => <div key={item.key} className="py-md first:pt-0 last:pb-0"><Story item={item} size="sm" /></div>)}
            </aside>
          )}
        </div>
      )}

      {below.length > 0 && <BohoScene band />}
      <Columns title="From your notebook" list={captures} />
      <Columns title="Off the sprint board" list={cards} />
      <Columns title="In the Arena" list={arena} />

      <Sheet open={!!opened} onOpenChange={o => !o && setOpened(null)}>
        <SheetContent className="paper w-full overflow-y-auto border-l bg-background p-0 sm:max-w-[640px]">
          {opened && (
            <article className="space-y-lg p-xl pt-2xl">
              <SheetHeader className="space-y-sm border-b-[3px] border-double pb-md text-left">
                <p className={kicker}>{section(opened.item)}</p>
                <SheetTitle className="font-headline text-[38px] font-black leading-[1.05] tracking-tight text-foreground">{opened.item.title}</SheetTitle>
                <SheetDescription className="font-body text-[14px] italic text-muted-foreground">{origin(opened.item)} · {day(opened.item.date)}</SheetDescription>
                <Relevance item={opened.item} max={4} />
              </SheetHeader>
              {opened.item.image && <Photo image={opened.item.image} />}
              {practice && <p className="border-l-2 pl-md font-body text-[14px] italic leading-relaxed text-muted-foreground">
                {opened.item.cards.length
                  ? <>Linked to {opened.item.cards.map(c => `${c.title} (${STATUS_LABEL[c.status] ?? c.status})`).join(', ')}.</>
                  : 'This capture is not linked to a sprint card.'}
              </p>}
              {!opened.source && (
                <p className="font-body text-[17px] italic leading-[1.65] text-muted-foreground">
                  Preparing the article… The first time a capture is opened this takes about twenty seconds.
                </p>
              )}
              {opened.source && (() => {
                const { summary, summaryMissing, body, url } = opened.source;
                const text = summary && !fullText ? summary : body;
                return (
                  <>
                    {summaryMissing && (
                      <p className="font-body text-[14px] italic text-muted-foreground">
                        The article for this capture could not be written just now, so this is its full text. Open it again to retry.
                      </p>
                    )}
                    <div className="space-y-md font-body text-[17px] leading-[1.65]">
                      {text.split(/\n{2,}/).map((para, i) => <p key={i} className={cn('whitespace-pre-wrap', i === 0 && 'drop-cap')}>{para}</p>)}
                    </div>
                    <div className="flex flex-wrap items-center gap-lg border-t border-foreground/30 pt-md">
                      {summary && (
                        <button onClick={() => setFullText(f => !f)} className={link}>
                          {fullText ? 'Back to the article' : 'Read the full text'}
                        </button>
                      )}
                      {url && (
                        <a href={url} target="_blank" rel="noreferrer" className={cn(smallCaps, 'inline-flex items-center gap-xs underline underline-offset-4')}>
                          Open the source <ExternalLink size={12} />
                        </a>
                      )}
                    </div>
                  </>
                );
              })()}
            </article>
          )}
        </SheetContent>
      </Sheet>
    </section>
  );
}
