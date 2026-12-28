import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { professorName } from '@/lib/professor';

interface Tag { skillId: string; relevance: number }
interface Professor { id: number; name: string; materials: number; subscribed: boolean; expertise: string[]; topics: string[] }
interface Material {
  id: number; title: string; description: string | null; type: string; url: string | null; addedAt: string;
  createdBy: string; reviewStatus: string; inLibrary: boolean; tags: Tag[];
}
interface Shelf { professor: Professor; materials: Material[]; skills: { id: string; name: string }[]; alignmentThreshold: number }

const TYPE_LABEL: Record<string, string> = { slides: 'Slides or lecture notes', article: 'Article', pdf: 'PDF', video: 'Video transcript', doc: 'Document' };
const primary = 'press rounded-md bg-teal px-lg py-sm text-base font-semibold text-canvas disabled:opacity-40';
const secondary = 'press rounded-md border border-default px-lg py-sm text-base text-ink-secondary hover:text-ink-primary disabled:opacity-40';
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Calls the API and returns its answer, or shows what went wrong and returns null.
async function call(method: string, path: string) {
  try {
    const res = await fetch(path, { method });
    const body = await res.json();
    if (res.ok) return body;
    toast.error(body.error ?? 'That did not work.');
  } catch {
    toast.error('The API is not reachable.');
  }
  return null;
}

function SubscribeButton({ professor, onChange }: { professor: Professor; onChange: (professor: Professor) => void }) {
  const [saving, setSaving] = useState(false);
  const toggle = async () => {
    setSaving(true);
    const body = await call(professor.subscribed ? 'DELETE' : 'PUT', `/api/professors/${professor.id}/subscription`);
    setSaving(false);
    if (!body) return;
    onChange(body.professor);
    if (professor.subscribed) toast.success(`Unsubscribed from ${professorName(professor.name)}`, { description: 'What you added to your library stays there.' });
    else toast.success(`Subscribed to ${professorName(professor.name)}`);
  };
  return (
    <button type="button" onClick={toggle} disabled={saving} className={professor.subscribed ? secondary : primary}
      aria-label={`${professor.subscribed ? 'Unsubscribe from' : 'Subscribe to'} ${professorName(professor.name)}`}>
      {professor.subscribed ? 'Unsubscribe' : 'Subscribe'}
    </button>
  );
}

// Every professor, for a student to choose from. What each one shared opens once subscribed.
export default function ProfessorsPage() {
  const [professors, setProfessors] = useState<Professor[] | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch('/api/professors').then(r => r.json()).then(res => setProfessors(res.professors)).catch(() => setError('The API is not reachable.'));
  }, []);

  const subscribeToAll = async () => {
    setSaving(true);
    const body = await call('PUT', '/api/professors/subscriptions');
    setSaving(false);
    if (!body) return;
    setProfessors(body.professors);
    toast.success('Subscribed to every professor');
  };

  if (error) return <p className="text-rose">{error}</p>;
  if (!professors) return <p className="text-ink-tertiary">Loading professors…</p>;

  return (
    <section className="space-y-xl">
      <header className="space-y-sm border-b border-subtle pb-lg">
        <h1 className="font-serif text-3xl">Professors</h1>
        <p className="max-w-2xl text-md text-ink-secondary">
          Subscribe to a professor to read their notes and materials, and Ask will use them in your answers. Add the ones you want to your library, and each appears in your feed too.
        </p>
        {professors.length > 1 && professors.some(p => !p.subscribed) && (
          <button type="button" onClick={subscribeToAll} disabled={saving} className={secondary}>Subscribe to all {professors.length}</button>
        )}
      </header>
      {professors.length === 0 && <p className="text-ink-tertiary">No professors have joined yet.</p>}
      <div className="grid gap-md md:grid-cols-2">
        {professors.map(p => (
          <article key={p.id} className="flex flex-col gap-md rounded-lg border border-subtle bg-surface p-lg">
            <div className="flex-1 space-y-xs">
              <h2 className="font-serif text-xl">{professorName(p.name)}</h2>
              <p className="font-mono text-xs text-ink-tertiary">
                {p.materials ? plural(p.materials, 'material') : 'Nothing shared yet'}{p.subscribed && <span className="text-teal"> · Subscribed</span>}
              </p>
              {p.expertise.length > 0 && <p className="break-words text-base text-ink-primary">{p.expertise.join(' · ')}</p>}
              {p.topics.length > 0 && <p className="text-base text-ink-secondary">{p.expertise.length > 0 && 'Materials on '}{p.topics.join(' · ')}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-sm">
              {p.subscribed && <Link to={`/professors/${p.id}`} className={primary}>Open materials</Link>}
              <SubscribeButton professor={p} onChange={next => setProfessors(list => list && list.map(x => (x.id === next.id ? next : x)))} />
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

// One professor's notes and materials, for a subscriber to read and add to their library.
export function ProfessorMaterialsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [shelf, setShelf] = useState<Shelf | null>(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState<number | null>(null);
  // `body` is null while the text is being fetched.
  const [opened, setOpened] = useState<{ id: number; body: string | null } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/professors/${id}/materials`);
      const body = await res.json();
      if (res.ok) { setShelf(body); setError(''); } else setError(body.error ?? 'These materials could not be opened.');
    } catch {
      setError('The API is not reachable.');
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const read = async (m: Material) => {
    setOpened({ id: m.id, body: null });
    const found = await call('GET', `/api/professors/${id}/materials/${m.id}`);
    // Ignored if the student has closed the sheet or opened another material meanwhile.
    setOpened(o => (o?.id !== m.id ? o : found && { id: m.id, body: found.body }));
  };

  const add = async (m: Material) => {
    setAdding(m.id);
    const added = await call('POST', `/api/professors/${id}/materials/${m.id}/library`);
    setAdding(null);
    if (!added) return;
    setShelf(s => s && { ...s, materials: s.materials.map(x => (x.id === m.id ? { ...x, inLibrary: true } : x)) });
    toast.success('Added to your library and your feed', { description: m.title, action: { label: 'Open the feed', onClick: () => navigate('/') } });
  };

  const back = <Link to="/professors" className="inline-flex items-center gap-xs text-base text-ink-secondary hover:text-teal"><ArrowLeft size={14} />All professors</Link>;
  if (error) return <section className="space-y-md">{back}<p role="alert" className="text-md text-ink-secondary">{error}</p></section>;
  if (!shelf) return <p className="text-ink-tertiary">Loading materials…</p>;

  const { professor, materials } = shelf;
  const name = (skillId: string) => shelf.skills.find(s => s.id === skillId)?.name ?? skillId;
  const reading = materials.find(m => m.id === opened?.id);

  const AddButton = ({ material }: { material: Material }) => (
    material.inLibrary
      ? <span className="inline-flex items-center gap-xs px-sm py-sm text-base text-teal"><Check size={14} />In your library</span>
      : <button type="button" onClick={() => add(material)} disabled={adding !== null} className={primary}>{adding === material.id ? 'Adding…' : 'Add to library'}</button>
  );
  const about = (m: Material) => (
    <p className="font-mono text-xs text-ink-tertiary">
      {TYPE_LABEL[m.type] ?? m.type} · {day(m.addedAt)}{m.createdBy === 'ai' && m.reviewStatus === 'needs_review' && ' · AI-drafted sample, not reviewed'}
    </p>
  );

  return (
    <section className="space-y-xl">
      <header className="space-y-md border-b border-subtle pb-lg">
        {back}
        <div className="flex flex-wrap items-end justify-between gap-md">
          <div className="space-y-xs">
            <h1 className="font-serif text-3xl">{professorName(professor.name)}</h1>
            {professor.expertise.length > 0 && <p className="break-words text-base text-ink-secondary">{professor.expertise.join(' · ')}</p>}
            <p className="font-mono text-xs text-ink-tertiary">{plural(professor.materials, 'material')}</p>
          </div>
          <SubscribeButton professor={professor} onChange={next => { if (!next.subscribed) navigate('/professors'); }} />
        </div>
      </header>

      {materials.length === 0 && <p className="text-ink-tertiary">Nothing shared yet. New notes and materials will appear here.</p>}
      <div className="space-y-md">
        {materials.map(m => {
          const skills = m.tags.filter(t => t.relevance >= shelf.alignmentThreshold).slice(0, 4);
          return (
            <article key={m.id} className="flex flex-wrap items-center justify-between gap-md rounded-lg border border-subtle bg-surface p-lg">
              <div className="min-w-0 flex-1 basis-[20rem] space-y-xs">
                <h2 className="font-serif text-xl">{m.title}</h2>
                {m.description && <p className="text-base text-ink-secondary">{m.description}</p>}
                {about(m)}
                {skills.length > 0 && <p className="text-sm text-ink-secondary">{skills.map(t => name(t.skillId)).join(' · ')}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-sm">
                <button type="button" onClick={() => read(m)} aria-label={`Read ${m.title}`} className={secondary}>Read</button>
                <AddButton material={m} />
              </div>
            </article>
          );
        })}
      </div>

      <Sheet open={!!reading} onOpenChange={o => !o && setOpened(null)}>
        <SheetContent className="w-full overflow-y-auto border-l border-subtle bg-canvas p-0 text-ink-primary sm:max-w-[640px]">
          {reading && (
            <article className="space-y-lg p-xl pt-2xl">
              <SheetHeader className="space-y-sm border-b border-subtle pb-md text-left">
                <SheetTitle className="font-serif text-2xl font-normal text-ink-primary">{reading.title}</SheetTitle>
                <SheetDescription className="text-base text-ink-secondary">{professorName(professor.name)}{reading.description && ` · ${reading.description}`}</SheetDescription>
                {about(reading)}
              </SheetHeader>
              <div className="flex flex-wrap items-center gap-md">
                <AddButton material={reading} />
                {reading.url && (
                  <a href={reading.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-xs text-base text-teal underline underline-offset-4">
                    Open the original <ExternalLink size={13} />
                  </a>
                )}
              </div>
              {opened?.body == null
                ? <p className="text-ink-tertiary">Opening…</p>
                : <div className="space-y-md text-md leading-relaxed">{opened.body.split(/\n{2,}/).map((para, i) => <p key={i} className="whitespace-pre-wrap break-words">{para}</p>)}</div>}
            </article>
          )}
        </SheetContent>
      </Sheet>
    </section>
  );
}
