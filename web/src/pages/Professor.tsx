import { useEffect, useRef, useState } from 'react';
import { config } from '@comeunity/shared';
import ExpertisePicker from '../components/ExpertisePicker';

interface Tag { skillId: string; relevance: number }
interface Material {
  id: number; title: string; description: string | null; type: string; url: string | null; addedAt: string; createdBy: string; reviewStatus: string;
  passages: number; studentsReached: number; tags: Tag[]; aligned: boolean;
}
interface Attached { name: string; state: 'reading' | 'added' | 'duplicate' | 'failed'; note: string }
interface Data { material: Material[]; expertise: string[]; subscribers: number; skills: { id: string; name: string }[]; alignmentThreshold: number }

const TYPES = [{ id: 'slides', label: 'Slides or lecture notes' }, { id: 'article', label: 'Article' }, { id: 'pdf', label: 'PDF text' }, { id: 'video', label: 'Video transcript' }];
const FILE_TYPES = config.upload.extensions.map(e => `.${e}`);
const MAX_MB = config.upload.maxBytes / 1024 / 1024;
const kicker = 'font-mono text-xs uppercase tracking-wider text-ink-tertiary';
const field = 'block w-full rounded-md border border-default bg-surface px-md py-sm text-md outline-none placeholder:text-ink-quaternary focus:border-teal';
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

// What students see under the professor's name. Someone who has given none yet is asked for it.
function Expertise({ areas, suggestions, onSaved }: { areas: string[]; suggestions: string[]; onSaved: (areas: string[]) => void }) {
  // The list being edited, or null when it is only shown.
  const [draft, setDraft] = useState<string[] | null>(null);
  const [error, setError] = useState('');
  const save = async () => {
    setError('');
    try {
      const res = await fetch('/api/professor/expertise', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expertise: draft }) });
      const body = await res.json();
      if (!res.ok) return setError(body.error ?? 'That change was not saved.');
      onSaved(body.expertise);
      setDraft(null);
    } catch {
      setError('The API is not reachable.');
    }
  };
  const quiet = 'press rounded-md border border-default px-md py-xs text-sm text-ink-secondary hover:text-ink-primary';
  if (!draft) {
    return (
      <div className="flex flex-wrap items-center gap-md">
        <p className="min-w-0 break-words text-base text-ink-secondary">{areas.length ? areas.join(' · ') : 'Students can’t see what you teach yet.'}</p>
        <button type="button" onClick={() => setDraft(areas)} className={quiet}>{areas.length ? 'Edit expertise' : 'Add your expertise'}</button>
      </div>
    );
  }
  return (
    <div className="max-w-2xl space-y-md rounded-sm border border-subtle bg-surface p-lg">
      <ExpertisePicker suggestions={suggestions} value={draft} onChange={setDraft} />
      {error && <p role="alert" className="text-sm text-rose">{error}</p>}
      <div className="flex gap-sm">
        <button type="button" onClick={save} disabled={!draft.length} className="rounded-md bg-teal px-lg py-sm text-base font-semibold text-canvas disabled:opacity-50">Save expertise</button>
        <button type="button" onClick={() => { setDraft(null); setError(''); }} className={quiet}>Cancel</button>
      </div>
    </div>
  );
}

// The professor lake. Students who subscribe can read what is added here and keep a copy in
// their library. It also reaches every student through answers in Ask and questions in the Arena.
export default function ProfessorPage() {
  const [data, setData] = useState<Data | null>(null);
  const [title, setTitle] = useState('');
  const [type, setType] = useState('slides');
  const [text, setText] = useState('');
  const [link, setLink] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [attached, setAttached] = useState<Attached[]>([]);
  const [dragging, setDragging] = useState(false);
  // The material whose details are open for editing, and a problem with a change to one.
  const [editing, setEditing] = useState<number | null>(null);
  const [problem, setProblem] = useState<{ id: number; text: string } | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch('/api/professor/material').then(r => r.json()).then(setData).catch(() => setError('The API is not reachable.'));
  }, []);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/professor/material', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, type, text, url: link.trim() || undefined }) });
      const body = await res.json();
      if (!res.ok) return setError(body.error ?? 'That material was not added.');
      setData(d => d && { ...d, material: body.material });
      setTitle('');
      setText('');
      setLink('');
    } catch {
      setError('The API is not reachable.');
    } finally {
      setSaving(false);
    }
  };

  // Files go up one at a time. The server reads the text, sends pages that are pictures
  // to the image-reading model, and keeps only the text.
  const attach = async (files: File[]) => {
    for (const file of files) {
      const set = (state: Attached['state'], note: string) =>
        setAttached(list => [{ name: file.name, state, note }, ...list.filter(a => a.name !== file.name)]);
      set('reading', 'Reading the file. Scanned pages and pictures take a few seconds each.');
      if (file.size > config.upload.maxBytes) { set('failed', `That file is too large. The limit is ${MAX_MB} MB.`); continue; }
      try {
        const res = await fetch('/api/professor/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name) },
          body: file,
        });
        const body = await res.json();
        if (!res.ok) { set('failed', body.error ?? 'That file was not added.'); continue; }
        setData(d => d && { ...d, material: body.material });
        if (body.duplicate) { set('duplicate', 'Already in your lake.'); continue; }
        set('added', [
          `Added: ${body.characters.toLocaleString('en-US')} characters of text. Use Edit details below to rename it or say what it is about.`,
          body.imagesRead > 0 && `${plural(body.imagesRead, 'page or picture')} read as ${body.imagesRead === 1 ? 'an image' : 'images'}.`,
          body.imagesSkipped > 0 && `${plural(body.imagesSkipped, 'page or picture')} could not be read as ${body.imagesSkipped === 1 ? 'an image' : 'images'}.`,
        ].filter(Boolean).join(' '));
      } catch {
        set('failed', 'The API is not reachable.');
      }
    }
  };

  // Changes a material's title, description or link, or removes it. An empty link or
  // description clears it.
  const change = async (id: number, method: 'PATCH' | 'DELETE', fields?: Record<string, string>) => {
    setProblem(null);
    try {
      const res = await fetch(`/api/professor/material/${id}`, {
        method, headers: { 'Content-Type': 'application/json' }, body: fields ? JSON.stringify(fields) : undefined,
      });
      const body = await res.json();
      if (!res.ok) { setProblem({ id, text: body.error ?? 'That change was not saved.' }); return false; }
      setData(d => d && { ...d, material: body.material });
      return true;
    } catch {
      setProblem({ id, text: 'The API is not reachable.' });
      return false;
    }
  };
  const remove = (m: Material) => {
    if (window.confirm(`Remove "${m.title}" from your lake? Answers will stop citing it, but students who added it to their library keep their copy. This cannot be undone.`)) change(m.id, 'DELETE');
  };

  if (!data) return error ? <p className="text-rose">{error}</p> : <p className="text-ink-tertiary">Loading your material…</p>;
  const name = (id: string) => data.skills.find(s => s.id === id)?.name ?? id;

  return (
    <section className="space-y-xl">
      <header className="space-y-sm border-b border-subtle pb-lg">
        <h1 className="font-serif text-3xl">Course material</h1>
        <p className="max-w-2xl text-md text-ink-secondary">
          Students who subscribe to you can read the full text of what you add here and keep a copy in their library. It is
          also used to prepare answers for every student, subscribed or not.
        </p>
        <p className="font-mono text-xs text-ink-tertiary">{plural(data.subscribers, 'subscriber')}</p>
        <Expertise areas={data.expertise} suggestions={data.skills.map(s => s.name)} onSaved={expertise => setData(d => d && { ...d, expertise })} />
      </header>

      <div
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); attach([...e.dataTransfer.files]); }}
        className={`space-y-md rounded-sm border border-dashed p-lg transition-colors ${dragging ? 'border-teal bg-surface' : 'border-default'}`}>
        <p className={kicker}>Attach files</p>
        <div className="flex flex-wrap items-center justify-between gap-md">
          <p className="max-w-2xl text-base text-ink-secondary">
            Drop slides, PDFs or documents here, or choose them: {FILE_TYPES.join(', ')}, up to {MAX_MB} MB each.
            Text is read from the file. Scanned pages and pictures on slides are read by NVIDIA's image-reading model.
            Only the text is kept.
          </p>
          <button type="button" onClick={() => picker.current?.click()} className="press rounded-md bg-teal px-lg py-sm text-md font-semibold text-canvas">
            Choose files
          </button>
          <input ref={picker} type="file" multiple hidden accept={FILE_TYPES.join(',')} aria-label="Files to attach"
            onChange={e => { attach([...(e.target.files ?? [])]); e.target.value = ''; }} />
        </div>
        {attached.length > 0 && (
          <ul aria-live="polite" className="space-y-xs text-base">
            {attached.map(a => (
              <li key={a.name} className="flex flex-wrap items-baseline gap-x-sm">
                <span className="text-ink-primary">{a.name}</span>
                <span className={a.state === 'failed' ? 'text-rose' : a.state === 'added' ? 'text-teal' : 'text-ink-tertiary'}>{a.note}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <form onSubmit={add} className="space-y-md rounded-sm border border-subtle bg-surface p-lg">
        <div className="space-y-xs">
          <p className={kicker}>Or paste the material itself</p>
          <p className="max-w-2xl text-sm text-ink-tertiary">
            Paste the full text of lecture notes, an article or a transcript. To describe a file you attached, use Edit details on it below instead.
          </p>
        </div>
        <div className="grid gap-md md:grid-cols-[1fr_16rem]">
          <label className="block space-y-xs">
            <span className="text-base text-ink-secondary">Title</span>
            <input id="material-title" value={title} onChange={e => setTitle(e.target.value)} placeholder="Lecture 7: Price wars" className={field} />
          </label>
          <label className="block space-y-xs">
            <span className="text-base text-ink-secondary">Kind</span>
            <select value={type} onChange={e => setType(e.target.value)} className={field}>
              {TYPES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </label>
        </div>
        <label className="block space-y-xs">
          <span className="text-base text-ink-secondary">Link for students (optional)</span>
          <input value={link} onChange={e => setLink(e.target.value)} type="url" placeholder="https://…" className={field} />
        </label>
        <label className="block space-y-xs">
          <span className="text-base text-ink-secondary">Text</span>
          <textarea value={text} onChange={e => setText(e.target.value)} rows={8} placeholder="Paste the lecture notes, the article or the transcript." className={field} />
        </label>
        <div className="flex flex-wrap items-center gap-md">
          <button type="submit" disabled={saving || !title.trim() || !text.trim()} className="rounded-md bg-teal px-lg py-sm text-md font-semibold text-canvas disabled:opacity-50">
            {saving ? 'Adding…' : 'Add to the professor lake'}
          </button>
          {error && <span role="alert" className="text-base text-rose">{error}</span>}
        </div>
      </form>

      <div className="space-y-md">
        <h2 className="font-serif text-2xl">In your lake <span className="font-mono text-xs text-ink-tertiary">{data.material.length}</span></h2>
        {data.material.length === 0 && (
          <p className="text-ink-tertiary">
            Nothing added yet.{' '}
            <button type="button" onClick={() => document.getElementById('material-title')?.focus()} className="press text-teal underline underline-offset-4">
              Add your first material
            </button>
          </p>
        )}
        {data.material.map(m => (
          <article key={m.id} className="space-y-xs rounded-sm border border-subtle p-lg">
            <div className="flex flex-wrap items-start justify-between gap-md">
              <h3 className="font-serif text-xl">{m.title}</h3>
              <button type="button" onClick={() => { setProblem(null); setEditing(editing === m.id ? null : m.id); }}
                className="press rounded-md border border-default px-md py-xs text-sm text-ink-secondary hover:text-ink-primary">
                {editing === m.id ? 'Close' : 'Edit details'}
              </button>
            </div>
            {m.description && editing !== m.id && <p className="text-base text-ink-secondary">{m.description}</p>}
            <p className="font-mono text-xs text-ink-tertiary">
              {TYPES.find(t => t.id === m.type)?.label ?? m.type} · {day(m.addedAt)} · {plural(m.passages, 'passage')} · cited in answers to {plural(m.studentsReached, 'student')}
              {m.createdBy === 'ai' && ' · AI-drafted sample, needs review'}
            </p>
            <p className="text-sm text-ink-secondary">
              {m.tags.length === 0 ? 'No skills matched.' : m.tags.slice(0, 4).map((t, i) => (
                <span key={t.skillId} className={t.relevance >= data.alignmentThreshold ? 'text-ink-primary' : ''}>
                  {i > 0 && ' · '}{name(t.skillId)} {Math.round(t.relevance * 100)}%
                </span>
              ))}
            </p>
            {editing === m.id ? (
              <form
                onSubmit={async e => {
                  e.preventDefault();
                  const form = new FormData(e.currentTarget);
                  const fields = Object.fromEntries(['title', 'description', 'url'].map(k => [k, String(form.get(k) ?? '')]));
                  if (await change(m.id, 'PATCH', fields)) setEditing(null);
                }}
                className="space-y-sm pt-xs">
                <label className="block space-y-xs">
                  <span className="text-sm text-ink-secondary">Title</span>
                  <input name="title" defaultValue={m.title} maxLength={config.professor.titleMaxChars} required className={field} />
                </label>
                <label className="block space-y-xs">
                  <span className="text-sm text-ink-secondary">What it is about (optional, shown to students under the title)</span>
                  <textarea name="description" defaultValue={m.description ?? ''} rows={2} maxLength={config.professor.descriptionMaxChars}
                    placeholder="Notes on how corporate strategy is done, prepared for a case competition." className={field} />
                </label>
                <label className="block space-y-xs">
                  <span className="text-sm text-ink-secondary">Link students can open (optional)</span>
                  <input name="url" type="url" defaultValue={m.url ?? ''} placeholder="https://…" className={field} />
                </label>
                {/* Removing sits at the far end from saving, so one can't be pressed for the other. */}
                <div className="flex items-center gap-sm pt-xs">
                  <button type="button" onClick={() => remove(m)}
                    className="press mr-auto rounded-md px-md py-sm text-sm text-ink-secondary hover:text-rose">Remove from your lake</button>
                  <button type="submit" className="rounded-md bg-teal px-lg py-sm text-base font-semibold text-canvas">Save details</button>
                </div>
              </form>
            ) : m.url && <a href={m.url} target="_blank" rel="noreferrer" className="text-sm text-teal underline">{m.url}</a>}
            {problem?.id === m.id && <p role="alert" className="text-sm text-rose">{problem.text}</p>}
          </article>
        ))}
      </div>
    </section>
  );
}
