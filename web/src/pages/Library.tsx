import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Check, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { config } from '@comeunity/shared';
import { Badge } from '@/components/ui/badge';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { professorName } from '@/lib/professor';

interface Tag { skillId: string; relevance: number }
interface Captured { id: number; title: string; type: string; url: string | null; capturedAt: string; passages: number; professor: string | null; tags: Tag[]; aligned: boolean }
interface Library { captured: Captured[]; skills: { id: string; name: string }[]; alignmentThreshold: number }

interface Uploaded { name: string; state: 'reading' | 'saved' | 'duplicate' | 'failed'; note: string }

const TYPE_LABEL: Record<string, string> = { youtube: 'Video', article: 'Article', pdf: 'PDF', doc: 'Document', slides: 'Slides', video: 'Video' };
const FILE_TYPES = config.upload.extensions.map(e => `.${e}`);
const MAX_MB = config.upload.maxBytes / 1024 / 1024;

// The Library's look follows the HypeWire news-platform reference: a cream page, condensed
// display type and pastel blocks. There are no photos, so each skill gets a colour.
const PASTELS = ['bg-pastel-sky', 'bg-pastel-lavender', 'bg-pastel-yellow', 'bg-pastel-pink', 'bg-pastel-mint', 'bg-pastel-clay'];
// How many skills the hero lists as big one-click filters.
const HERO_SKILLS = 4;

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const pill = 'rounded-full border-0 bg-white px-[10px] py-[3px] text-[11px] font-medium text-foreground shadow-none hover:bg-white';

export default function LibraryPage() {
  const [data, setData] = useState<Library | null>(null);
  const [error, setError] = useState('');
  const [skill, setSkill] = useState('all');
  const [uploads, setUploads] = useState<Uploaded[]>([]);
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  const load = useCallback(() => {
    fetch('/api/library').then(r => r.json()).then(res => { setData(res); setError(''); }).catch(() => setError('The API is not reachable.'));
  }, []);

  // Coming back from the extension should show what was just sent.
  useEffect(() => {
    load();
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [load]);

  // Takes a capture and its passages out of the personal lake. Cards it helped move stay
  // where they are, and answered tests keep their history.
  const remove = async (source: Captured) => {
    if (!window.confirm(`Remove "${source.title}" from your library? Ask will stop using it. This cannot be undone.`)) return;
    try {
      const res = await fetch(`/api/library/${source.id}`, { method: 'DELETE' });
      const body = await res.json();
      if (!res.ok) return toast.error(body.error ?? 'That was not removed.');
      setData(body);
      toast.success('Removed from your library', { description: source.title });
    } catch {
      toast.error('The API is not reachable.');
    }
  };

  // Files go up one at a time: the server reads each one, keeps its text and tags it.
  const uploadFiles = async (files: File[]) => {
    for (const file of files) {
      // The list under the drop zone is the record; the toast is seen wherever the page is scrolled.
      const id = toast.loading(`Reading ${file.name}…`);
      const set = (state: Uploaded['state'], note: string, toBoard = false) => {
        setUploads(list => [{ name: file.name, state, note }, ...list.filter(u => u.name !== file.name)]);
        if (state === 'reading') return;
        const show = state === 'failed' ? toast.error : state === 'duplicate' ? toast.info : toast.success;
        show(file.name, { id, description: note, action: toBoard ? { label: 'Open the board', onClick: () => navigate('/sprint') } : undefined });
      };
      set('reading', 'Reading and tagging…');
      if (file.size > config.upload.maxBytes) { set('failed', `That file is too large. The limit is ${MAX_MB} MB.`); continue; }
      try {
        const res = await fetch('/api/library/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name) },
          body: file,
        });
        const body = await res.json();
        if (!res.ok) { set('failed', body.error ?? 'The file was not saved.'); continue; }
        const moved = (body.cards as { title: string; moved: boolean }[]).filter(c => config.features.practice && c.moved).map(c => c.title);
        set(body.duplicate ? 'duplicate' : 'saved', body.duplicate
          ? 'Already on your shelf.'
          : `${body.source.aligned ? 'Aligned' : 'Saved, not aligned to a skill'}.${moved.length ? ` Ready to verify: ${moved.join(', ')}.` : ''}`, moved.length > 0);
        load();
      } catch {
        set('failed', 'The API is not reachable.');
      }
    }
  };

  if (error) return <p className="text-rose">{error}</p>;
  if (!data) return <p className="text-ink-tertiary">Loading your Library…</p>;

  const name = (id: string) => data.skills.find(s => s.id === id)?.name ?? id;
  const pastel = (id?: string) => PASTELS[Math.max(0, data.skills.findIndex(s => s.id === id)) % PASTELS.length];
  const aligned = (t: Tag) => t.relevance >= data.alignmentThreshold;
  const topSkill = (source: Captured) => source.tags[0]?.skillId;
  const meta = (source: Captured) =>
    `${source.professor ? `From ${professorName(source.professor)} · ` : ''}${TYPE_LABEL[source.type] ?? source.type} · ${day(source.capturedAt)} · ${source.passages} ${source.passages === 1 ? 'passage' : 'passages'}`;

  const capturedSkills = [...new Set(data.captured.flatMap(s => s.tags.filter(aligned).map(t => t.skillId)))];
  // Skills the student has captured on come first, so the hero's big filters are their own.
  const heroSkills = [...capturedSkills, ...data.skills.map(s => s.id).filter(id => !capturedSkills.includes(id))].slice(0, HERO_SKILLS);
  const captured = skill === 'all' ? data.captured : data.captured.filter(s => s.tags.some(t => t.skillId === skill && aligned(t)));
  const [latest] = captured;

  const Cover = ({ skillId, label, className, size = 'md' }: { skillId?: string; label: string; className?: string; size?: 'sm' | 'md' | 'lg' }) => (
    <div className={cn('relative flex items-center justify-center overflow-hidden rounded-[14px]', pastel(skillId), className)}>
      <svg aria-hidden viewBox="0 0 200 200" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full text-foreground/15">
        {[30, 55, 80, 105, 130].map(r => <circle key={r} cx="100" cy="100" r={r} fill="none" stroke="currentColor" strokeWidth="1" />)}
      </svg>
      <span className={cn('relative px-md text-center font-display font-semibold uppercase leading-none text-foreground',
        size === 'sm' ? 'text-[11px]' : size === 'lg' ? 'text-[34px]' : 'text-[24px]')}>
        {label}
      </span>
    </div>
  );

  // Relevance of the source to each skill. Filled means aligned (at or above the threshold).
  const Tags = ({ source, max = 3 }: { source: Captured; max?: number }) => (
    source.tags.length === 0
      ? <p className="text-[12px] text-muted-foreground">No skills matched.</p>
      : (
        <div className="flex flex-wrap gap-xs">
          {source.tags.slice(0, max).map(t => (
            <Badge key={t.skillId} variant={aligned(t) ? 'default' : 'outline'}
              className={cn('rounded-full px-[9px] py-[2px] text-[11px] font-medium shadow-none', !aligned(t) && 'text-muted-foreground')}>
              {name(t.skillId)} {Math.round(t.relevance * 100)}%
            </Badge>
          ))}
        </div>
      )
  );

  const Aligned = ({ source, className }: { source: Captured; className?: string }) => (
    <Badge className={cn(pill, 'gap-[3px]', !source.aligned && 'bg-transparent text-muted-foreground ring-1 ring-inset ring-border hover:bg-transparent', className)}>
      {source.aligned ? <><Check size={11} />Aligned</> : 'Not aligned'}
    </Badge>
  );

  const SectionTitle = ({ children, count }: { children: React.ReactNode; count: number }) => (
    <h2 className="flex items-baseline gap-sm font-display text-[26px] font-semibold uppercase leading-none tracking-tight">
      {children}<span className="font-sans text-[13px] font-medium normal-case tracking-normal text-muted-foreground">{count}</span>
    </h2>
  );

  return (
    <section className="hype rounded-[28px] bg-background px-xl py-2xl font-sans sm:px-2xl">
      <header className="flex flex-wrap items-center justify-between gap-md">
        <p className="font-display text-[13px] font-medium uppercase tracking-wide">Your library</p>
        <Badge className="rounded-full border-0 bg-pastel-lavender px-md py-[4px] text-[12px] font-medium text-foreground shadow-none hover:bg-pastel-lavender">
          {data.captured.length} {data.captured.length === 1 ? 'item' : 'items'}
        </Badge>
      </header>

      <div className="grid items-center gap-2xl py-3xl lg:grid-cols-[1fr_auto_1fr]">
        <div className="space-y-lg">
          <h1 className="font-display text-[72px] font-semibold uppercase leading-[0.92] tracking-tight xl:text-[104px]">Your<br />shelf</h1>
          <p className="max-w-[36ch] text-[14px] leading-relaxed text-muted-foreground">
            What you sent with the extension, uploaded here or added from a professor, tagged against the skills map. A source is aligned when a skill
            scores {Math.round(data.alignmentThreshold * 100)}% or higher. The core curriculum
            is not listed here: ask a question and the answer draws on it.
          </p>
        </div>

        <div className="relative mx-auto w-[280px] sm:w-[320px]">
          <div aria-hidden className="absolute inset-0 rotate-[14deg] rounded-[18px] bg-pastel-pink" />
          <div aria-hidden className="absolute inset-0 rotate-[8deg] rounded-[18px] bg-pastel-mint" />
          <div aria-hidden className="absolute inset-0 -rotate-[5deg] rounded-[18px] bg-pastel-lavender" />
          <article className="relative space-y-md rounded-[18px] bg-pastel-sky p-sm pb-lg">
            {latest ? (
              <>
                <div className="relative">
                  <Cover skillId={topSkill(latest)} label={topSkill(latest) ? name(topSkill(latest)!) : 'Capture'} size="lg" className="aspect-[5/4] bg-white/60" />
                  <Badge className={cn(pill, 'absolute left-sm top-sm')}>Latest</Badge>
                  <Aligned source={latest} className="absolute right-sm top-sm bg-white ring-0" />
                </div>
                <div className="space-y-sm px-sm">
                  <p className="text-[11px] text-foreground/70">{meta(latest)}</p>
                  <div className="flex items-end justify-between gap-md">
                    <h2 className="font-display text-[22px] font-medium leading-tight">{latest.title}</h2>
                    {latest.url && (
                      <a href={latest.url} target="_blank" rel="noreferrer" aria-label={`Open ${latest.title}`}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-foreground text-background hover:bg-foreground/80">
                        <ArrowUpRight size={15} />
                      </a>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <>
                <Cover label="Empty" size="lg" className="aspect-[5/4] bg-white/60" />
                <p className="px-sm text-[13px] leading-relaxed">
                  {skill === 'all'
                    ? 'Nothing here yet. Upload a file below, or open a video, article or PDF and click Send to ComeUnity in the extension.'
                    : `Nothing is aligned on ${name(skill)} yet.`}
                </p>
              </>
            )}
          </article>
        </div>

        <nav aria-label="Top skills" className="flex flex-row flex-wrap gap-x-lg lg:flex-col lg:items-end">
          {heroSkills.map(id => (
            <button key={id} aria-pressed={skill === id} onClick={() => setSkill(skill === id ? 'all' : id)}
              className={cn('font-display text-[30px] font-semibold uppercase leading-[1.15] tracking-tight transition-colors xl:text-[44px]',
                skill === id ? 'rounded-full bg-pastel-sky px-md text-foreground' : 'text-foreground/15 hover:text-foreground/50')}>
              {name(id)}
            </button>
          ))}
        </nav>
      </div>

      <div
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); uploadFiles([...e.dataTransfer.files]); }}
        className={cn('mb-2xl space-y-md rounded-[18px] border-2 border-dashed border-foreground/20 p-lg transition-colors', dragging && 'border-foreground bg-pastel-yellow')}>
        <div className="flex flex-wrap items-center justify-between gap-md">
          <div className="space-y-xs">
            <h2 className="font-display text-[22px] font-semibold uppercase leading-none tracking-tight">Add your own files</h2>
            <p className="text-[13px] text-muted-foreground">
              Drop files here or choose them: {FILE_TYPES.join(', ')}, up to {MAX_MB} MB each. Only the text is kept, and only you can see it.
            </p>
          </div>
          <button onClick={() => picker.current?.click()}
            className="press inline-flex items-center gap-sm rounded-full bg-foreground px-lg py-[9px] text-[13px] font-medium text-background hover:bg-foreground/80">
            <Upload size={14} />Choose files
          </button>
          <input ref={picker} type="file" multiple hidden accept={FILE_TYPES.join(',')} aria-label="Files to upload"
            onChange={e => { uploadFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />
        </div>
        {uploads.length > 0 && (
          <ul aria-live="polite" className="space-y-xs text-[13px]">
            {uploads.map(u => (
              <li key={u.name} className="flex flex-wrap items-baseline gap-x-sm">
                <span className="font-medium">{u.name}</span>
                <span className={cn('text-muted-foreground', u.state === 'failed' && 'text-[#8C1D18]', u.state === 'saved' && 'text-foreground')}>{u.note}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ToggleGroup type="single" value={skill} onValueChange={v => setSkill(v || 'all')} aria-label="Skills" className="flex-wrap justify-start gap-sm">
        {['all', ...data.skills.map(s => s.id)].map(id => (
          <ToggleGroupItem key={id} value={id}
            className="h-auto rounded-full bg-secondary px-lg py-[7px] text-[13px] font-medium text-foreground hover:bg-secondary/70 hover:text-foreground data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">
            {id === 'all' ? 'All' : name(id)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      {captured.length > 0 && (
        <div className="space-y-lg pt-2xl">
          <SectionTitle count={captured.length}>Everything you saved</SectionTitle>
          <div className="grid gap-lg md:grid-cols-2">
            {captured.map(source => (
              <article key={source.id} className="flex items-center gap-md">
                <Cover skillId={topSkill(source)} label={TYPE_LABEL[source.type] ?? source.type} size="sm" className="h-[76px] w-[76px] shrink-0" />
                <div className="min-w-0 flex-1 space-y-xs">
                  <p className="flex flex-wrap items-center gap-sm text-[11px] text-muted-foreground">{meta(source)}<Aligned source={source} /></p>
                  <h3 className="font-display text-[19px] font-medium leading-tight">
                    {source.url
                      ? <a href={source.url} target="_blank" rel="noreferrer" className="hover:underline">{source.title} <ArrowUpRight size={13} className="inline align-baseline" /></a>
                      : source.title}
                  </h3>
                  <Tags source={source} />
                </div>
                <button type="button" onClick={() => remove(source)} aria-label={`Remove ${source.title}`} title="Remove from your library"
                  className="flex h-8 w-8 shrink-0 items-center justify-center self-start rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive">
                  <Trash2 size={15} />
                </button>
              </article>
            ))}
          </div>
        </div>
      )}

    </section>
  );
}
