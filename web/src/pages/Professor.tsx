import { useEffect, useRef, useState } from 'react';
import { config } from '@comeunity/shared';

interface Tag { skillId: string; relevance: number }
interface Material {
  id: number; title: string; type: string; url: string | null; addedAt: string; createdBy: string; reviewStatus: string;
  passages: number; studentsReached: number; tags: Tag[]; aligned: boolean;
}
interface Attached { name: string; state: 'reading' | 'added' | 'duplicate' | 'failed'; note: string }
interface Data { material: Material[]; skills: { id: string; name: string }[]; alignmentThreshold: number }

const TYPES = [{ id: 'slides', label: 'Slides or lecture notes' }, { id: 'article', label: 'Article' }, { id: 'pdf', label: 'PDF text' }, { id: 'video', label: 'Video transcript' }];
const FILE_TYPES = config.upload.extensions.map(e => `.${e}`);
const MAX_MB = config.upload.maxBytes / 1024 / 1024;
const kicker = 'font-mono text-xs uppercase tracking-wider text-ink-tertiary';
const field = 'block w-full rounded-md border border-default bg-surface px-md py-sm text-md outline-none placeholder:text-ink-quaternary focus:border-teal';
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

// The professor lake. What is added here is never listed to students: it reaches
// them through answers in Ask and questions in the Arena.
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
          `Added: ${body.characters.toLocaleString('en-US')} characters of text.`,
          body.imagesRead > 0 && `${plural(body.imagesRead, 'page or picture')} read as ${body.imagesRead === 1 ? 'an image' : 'images'}.`,
          body.imagesSkipped > 0 && `${plural(body.imagesSkipped, 'page or picture')} could not be read as ${body.imagesSkipped === 1 ? 'an image' : 'images'}.`,
        ].filter(Boolean).join(' '));
      } catch {
        set('failed', 'The API is not reachable.');
      }
    }
  };

  // The link students get under an answer that cites this material. An empty one removes it.
  const saveLink = async (id: number, url: string) => {
    setError('');
    try {
      const res = await fetch(`/api/professor/material/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: url.trim() }) });
      const body = await res.json();
      if (!res.ok) return setError(body.error ?? 'That link was not saved.');
      setData(d => d && { ...d, material: body.material });
    } catch {
      setError('The API is not reachable.');
    }
  };

  if (!data) return error ? <p className="text-rose">{error}</p> : <p className="text-ink-tertiary">Loading your material…</p>;
  const name = (id: string) => data.skills.find(s => s.id === id)?.name ?? id;

  return (
    <section className="space-y-xl">
      <header className="space-y-sm border-b border-subtle pb-lg">
        <h1 className="font-serif text-3xl">Course material</h1>
        <p className="max-w-2xl text-md text-ink-secondary">
          What you add here goes into the professor lake. Students cannot browse it. It is used to prepare answers to
          their questions and to write test questions, so a test covers the course and not only what a student saved.
        </p>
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
        <p className={kicker}>Or paste text</p>
        <div className="grid gap-md md:grid-cols-[1fr_16rem]">
          <label className="block space-y-xs">
            <span className="text-base text-ink-secondary">Title</span>
            <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Lecture 7: Price wars" className={field} />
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
        {data.material.length === 0 && <p className="text-ink-tertiary">Nothing added yet.</p>}
        {data.material.map(m => (
          <article key={m.id} className="space-y-xs rounded-sm border border-subtle p-lg">
            <h3 className="font-serif text-xl">{m.title}</h3>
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
            <form onSubmit={e => { e.preventDefault(); saveLink(m.id, new FormData(e.currentTarget).get('url') as string); }} className="flex flex-wrap items-center gap-sm pt-xs">
              <input key={m.url ?? ''} name="url" type="url" defaultValue={m.url ?? ''} placeholder="Link students can open: https://…" aria-label={`Link for ${m.title}`}
                className="min-w-0 flex-1 rounded-md border border-default bg-surface px-md py-xs text-sm outline-none placeholder:text-ink-quaternary focus:border-teal" />
              <button type="submit" className="press rounded-md border border-default px-md py-xs text-sm text-ink-secondary hover:text-ink-primary">Save link</button>
            </form>
          </article>
        ))}
      </div>
    </section>
  );
}
