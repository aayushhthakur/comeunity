import { useEffect, useState } from 'react';

interface Tag { skillId: string; relevance: number }
interface Material {
  id: number; title: string; type: string; url: string | null; addedAt: string; createdBy: string; reviewStatus: string;
  passages: number; studentsReached: number; tags: Tag[]; aligned: boolean;
}
interface Data { material: Material[]; skills: { id: string; name: string }[]; alignmentThreshold: number }

const TYPES = [{ id: 'slides', label: 'Slides or lecture notes' }, { id: 'article', label: 'Article' }, { id: 'pdf', label: 'PDF text' }, { id: 'video', label: 'Video transcript' }];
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
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/professor/material').then(r => r.json()).then(setData).catch(() => setError('The API is not reachable.'));
  }, []);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/professor/material', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, type, text }) });
      const body = await res.json();
      if (!res.ok) return setError(body.error ?? 'That material was not added.');
      setData(d => d && { ...d, material: body.material });
      setTitle('');
      setText('');
    } catch {
      setError('The API is not reachable.');
    } finally {
      setSaving(false);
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

      <form onSubmit={add} className="space-y-md rounded-sm border border-subtle bg-surface p-lg">
        <p className={kicker}>Add material</p>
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
          </article>
        ))}
      </div>
    </section>
  );
}
