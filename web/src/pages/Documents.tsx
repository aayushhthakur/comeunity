import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Check, ExternalLink, Undo2, X } from 'lucide-react';
import AnimatedTabs from '../ported/stratedge/components/AnimatedTabs';

type State = 'waiting' | 'unreviewed' | 'approved' | 'rejected';
type Permission = 'own' | 'granted' | 'open';
interface SourceRecord { url: string | null; author: string | null; permission: Permission | null; permissionNote: string | null; reviewBy: string | null }
interface Doc extends SourceRecord {
  id: number; title: string; words: number; kind: 'case' | 'guide' | 'note'; state: State;
  addedAt: string; reviewedAt: string | null; missing: string[]; releasing?: boolean;
}

const KIND = { case: 'Case', guide: 'Interviewer guide', note: 'Notes' };
const PERMISSION: Record<Permission, string> = { own: 'My own work', granted: 'The owner gave permission', open: 'Open licence' };
const VIEWS = [
  { id: 'waiting', label: 'Waiting', empty: 'Nothing is waiting. Documents you import appear here first.' },
  { id: 'unreviewed', label: 'In use, not reviewed', empty: 'Everything Ask can use has been reviewed.' },
  { id: 'approved', label: 'Approved', empty: 'Nothing has been approved yet.' },
  { id: 'due', label: 'Check again', empty: 'No review date has passed.' },
  { id: 'rejected', label: 'Rejected', empty: 'Nothing has been rejected.' },
];
// A full library has hundreds of documents, so they are shown this many at a time.
const PAGE = 50;

const today = () => new Date().toLocaleDateString('en-CA');
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const inView = (d: Doc, view: string) => (view === 'due' ? d.state !== 'rejected' && !!d.reviewBy && d.reviewBy <= today() : d.state === view);

const field = 'block w-full rounded-md border border-subtle bg-canvas px-md py-sm text-base outline-none focus:border-teal';
const button = 'flex items-center gap-xs rounded-sm border border-subtle px-sm py-xs text-sm disabled:opacity-40';
const primary = 'rounded-md bg-teal px-lg py-sm text-base font-semibold text-canvas disabled:opacity-40';

async function send(path: string, body: unknown) {
  const res = await fetch(`/api/admin/documents${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .catch(() => { throw new Error('The API is not reachable.'); });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? 'That change was not saved.');
  return json;
}

// The source record. For one document it starts from what is stored and saves every field;
// for several it starts empty and saves only what was filled in.
function RecordForm({ ids, from, onSaved }: { ids: number[]; from?: SourceRecord; onSaved: () => Promise<void> }) {
  const [form, setForm] = useState({
    author: from?.author ?? '', permission: from?.permission ?? '', permissionNote: from?.permissionNote ?? '', url: from?.url ?? '', reviewBy: from?.reviewBy ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm(f => ({ ...f, [key]: e.target.value }));
  const filled = Object.fromEntries(Object.entries(form).filter(([, v]) => from || v.trim()));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await send('/record', { ids, record: filled });
      await onSaved();
      toast.success(ids.length === 1 ? 'Source record saved' : `Source record saved on ${ids.length} documents`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-md">
      <div className="grid gap-md md:grid-cols-2">
        <label className="space-y-xs text-sm">Who wrote it
          <input value={form.author} onChange={set('author')} className={field} />
        </label>
        <label className="space-y-xs text-sm">Why we may use it
          <select value={form.permission} onChange={set('permission')} className={field}>
            <option value="">{from ? 'Not recorded' : 'Leave as it is'}</option>
            {Object.entries(PERMISSION).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label className="space-y-xs text-sm">{form.permission === 'open' ? 'Which licence' : form.permission === 'granted' ? 'Who gave permission, and when' : 'Permission note (optional)'}
          <input value={form.permissionNote} onChange={set('permissionNote')} className={field} />
        </label>
        <label className="space-y-xs text-sm">Link to the original (optional)
          <input value={form.url} onChange={set('url')} placeholder="https://" className={field} />
        </label>
        <label className="space-y-xs text-sm">Check again on (optional)
          <input type="date" value={form.reviewBy} onChange={set('reviewBy')} className={field} />
        </label>
      </div>
      <div className="flex items-center gap-md">
        <button type="submit" disabled={saving || !Object.keys(filled).length} className={primary}>
          {saving ? 'Saving…' : from ? 'Save record' : `Save on ${ids.length} ${ids.length === 1 ? 'document' : 'documents'}`}
        </button>
        {!from && <p className="text-sm text-ink-tertiary">Fields you leave empty stay as they are on each document.</p>}
        {error && <p role="alert" className="text-sm text-rose">{error}</p>}
      </div>
    </form>
  );
}

function Opened({ doc, onSaved }: { doc: Doc; onSaved: () => Promise<void> }) {
  const [body, setBody] = useState<string | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let gone = false;
    fetch(`/api/admin/documents/${doc.id}`).then(async r => { if (!r.ok) throw new Error(); return r.json(); })
      .then(res => { if (!gone) setBody(res.document.body); }).catch(() => { if (!gone) setError('The text could not be loaded.'); });
    return () => { gone = true; };
  }, [doc.id]);
  return (
    <div className="space-y-lg border-t border-subtle pt-md">
      <RecordForm ids={[doc.id]} from={doc} onSaved={onSaved} />
      {error ? <p className="text-rose">{error}</p> : (
        <div tabIndex={0} role="region" aria-label={`Text of ${doc.title}`}
          className="max-h-[60vh] overflow-y-auto whitespace-pre-line break-words rounded-md bg-canvas p-md text-base leading-relaxed text-ink-secondary">
          {body ?? 'Loading the text…'}
        </div>
      )}
    </div>
  );
}

// Every document in the core curriculum but the primers: where it came from, and whether
// Ask may use it.
export default function Documents() {
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [view, setView] = useState('waiting');
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [open, setOpen] = useState<number | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [busy, setBusy] = useState<Set<number>>(new Set());
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/documents');
      if (!res.ok) throw new Error();
      setDocs((await res.json()).documents);
      setError('');
    } catch {
      setError('The documents could not be loaded.');
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const visible = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return (docs ?? []).filter(d => inView(d, view) && words.every(w => `${d.title} ${d.author ?? ''} ${KIND[d.kind]}`.toLowerCase().includes(w)));
  }, [docs, view, query]);
  // Only what is on the list now is changed, never a tick left behind by an earlier search.
  const chosen = visible.filter(d => picked.has(d.id)).map(d => d.id);

  const show = (next: () => void) => { next(); setPicked(new Set()); setOpen(null); setShown(PAGE); };
  const toggle = (id: number) => setPicked(p => { const next = new Set(p); if (!next.delete(id)) next.add(id); return next; });

  const review = async (doc: Doc, status: 'approved' | 'needs_review' | 'rejected') => {
    setBusy(b => new Set(b).add(doc.id));
    try {
      await send(`/${doc.id}/review`, { status });
      toast.success(status === 'approved' ? 'Approved. Ask can use it now.' : status === 'rejected' ? 'Rejected. Ask no longer uses it.' : "Back in the waiting area. Ask can't use it.");
      setOpen(o => (o === doc.id ? null : o));
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      await load();
      setBusy(b => { const next = new Set(b); next.delete(doc.id); return next; });
    }
  };

  if (!docs) return <p className={error ? 'text-rose' : 'text-ink-tertiary'}>{error || 'Loading the documents…'}</p>;

  return (
    <div className="space-y-lg">
      <p className="max-w-2xl text-base text-ink-secondary">
        A new document waits here, and Ask can't use it until you approve it. Nothing in it is sent to the AI service before then.
        Documents stored before this page existed stay in use until you review them. Primers have their own tab.
      </p>
      <div className="flex flex-wrap items-center gap-md">
        <AnimatedTabs size="sm" items={VIEWS.map(v => ({ id: v.id, label: `${v.label} (${docs.filter(d => inView(d, v.id)).length})` }))}
          value={view} onChange={(id: string) => show(() => setView(id))} ariaLabel="Document status" />
        <input type="search" value={query} onChange={e => show(() => setQuery(e.target.value))} placeholder="Search titles and authors" aria-label="Search titles and authors"
          className="min-w-[14rem] flex-1 rounded-md border border-subtle bg-surface px-md py-xs text-sm outline-none focus:border-teal" />
      </div>
      {error && <p role="alert" className="text-rose">{error}</p>}

      {visible.length > 0 && (
        <label className="flex w-fit items-center gap-sm text-sm text-ink-secondary">
          <input type="checkbox" checked={chosen.length === visible.length} onChange={e => setPicked(new Set(e.target.checked ? visible.map(d => d.id) : []))} />
          {chosen.length ? `${chosen.length} of ${visible.length} selected` : `Select all ${visible.length}`}
        </label>
      )}
      {chosen.length > 0 && (
        <div className="space-y-md rounded-lg border border-teal/40 bg-surface p-lg">
          <h2 className="text-md font-semibold">Set the source record on {chosen.length} {chosen.length === 1 ? 'document' : 'documents'}</h2>
          <RecordForm key={view} ids={chosen} onSaved={async () => { await load(); setPicked(new Set()); }} />
        </div>
      )}
      {visible.length === 0 && <p className="text-ink-tertiary">{query ? 'No document here matches your search.' : VIEWS.find(v => v.id === view)!.empty}</p>}

      <div className="space-y-sm">
        {visible.slice(0, shown).map(d => {
          const working = busy.has(d.id) || d.releasing;
          return (
            <article key={d.id} className="space-y-md rounded-lg border border-subtle bg-surface p-lg">
              <div className="flex flex-wrap items-start justify-between gap-md">
                <div className="flex min-w-0 flex-1 basis-64 items-start gap-md">
                  <input type="checkbox" checked={picked.has(d.id)} onChange={() => toggle(d.id)} aria-label={`Select ${d.title}`} className="mt-xs" />
                  <div className="min-w-0 space-y-xs">
                    <p className="font-mono text-xs text-ink-tertiary">{KIND[d.kind]} · about {d.words.toLocaleString('en-IN')} words · added {day(d.addedAt)}</p>
                    <button onClick={() => setOpen(open === d.id ? null : d.id)} aria-expanded={open === d.id} className="block break-words text-left text-md font-semibold hover:text-teal">{d.title}</button>
                    <p className="break-words text-sm text-ink-secondary">
                      {[d.author, d.permission && PERMISSION[d.permission], d.permissionNote].filter(Boolean).join(' · ')}
                      {d.url && <a href={d.url} target="_blank" rel="noreferrer" className="ml-sm inline-flex items-center gap-xs text-teal hover:underline">Original <ExternalLink size={12} /></a>}
                    </p>
                    {d.missing.length > 0 && d.state !== 'rejected' && <p className="text-sm text-amber">To approve it, record {d.missing.join(' and ')}.</p>}
                    {d.reviewBy && <p className={`text-sm ${d.reviewBy <= today() ? 'text-amber' : 'text-ink-tertiary'}`}>Check again on {day(d.reviewBy)}</p>}
                  </div>
                </div>
                <div className="flex shrink-0 gap-xs">
                  {working ? <p role="status" className="text-sm text-ink-tertiary">Saving. A long document can take a few minutes…</p> : (
                    <>
                      {(d.state === 'waiting' || d.state === 'unreviewed') && (
                        <button onClick={() => review(d, 'approved')} disabled={d.missing.length > 0} className={`${button} hover:border-teal hover:text-teal`}><Check size={12} /> Approve</button>
                      )}
                      {d.state !== 'rejected' && <button onClick={() => review(d, 'rejected')} className={`${button} hover:border-rose hover:text-rose`}><X size={12} /> Reject</button>}
                      {(d.state === 'approved' || d.state === 'rejected') && (
                        <button onClick={() => review(d, 'needs_review')} className={`${button} hover:border-amber hover:text-amber`}><Undo2 size={12} /> Back to waiting</button>
                      )}
                    </>
                  )}
                </div>
              </div>
              {open === d.id && <Opened doc={d} onSaved={load} />}
            </article>
          );
        })}
      </div>
      {visible.length > shown && <button onClick={() => setShown(n => n + PAGE)} className={`${button} mx-auto px-lg py-sm`}>Show {Math.min(PAGE, visible.length - shown)} more</button>}
    </div>
  );
}
