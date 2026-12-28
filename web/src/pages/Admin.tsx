import { useCallback, useEffect, useState } from 'react';
import { Check, RotateCcw, Undo2, X } from 'lucide-react';
import { config } from '@comeunity/shared';
import AskRatings from './AskRatings';
import Documents from './Documents';
import Students from './Students';
import AnimatedTabs from '../ported/stratedge/components/AnimatedTabs';

type Status = 'approved' | 'needs_review' | 'rejected';
type Counts = Record<Status, number>;
interface Question {
  id: number; skillId: string; skillName: string; difficulty: number; storyPoints: number; format: string; prompt: string;
  options: string[] | null; answerKey: any; rubric: string[] | null; reviewStatus: Status;
}
interface Primer { id: number; title: string; skillName: string; difficulty: number; body: string; reviewStatus: Status }
interface Generated extends Omit<Question, 'reviewStatus' | 'storyPoints'> { studentName: string; sourceTitle: string | null; createdBy: string }
interface Coverage { skillId: string; name: string; byDifficulty: { difficulty: number; approved: number; needsReview: number; rejected: number }[] }
interface Professor { id: number; name: string; email: string; createdAt: string; sources: number; emailVerifiedAt: string | null; expertise: string[] }
type Kind = 'documents' | 'students' | 'questions' | 'primers' | 'generated' | 'professors' | 'ratings';

const KINDS = [{ id: 'documents', label: 'Documents' }, { id: 'questions', label: 'Question bank' }, { id: 'primers', label: 'Primers' }, { id: 'generated', label: 'From captures' }, { id: 'professors', label: 'Professors' }, { id: 'students', label: 'Students' }, { id: 'ratings', label: 'Ask ratings' }];
// These load their own content and have no review status.
const OWN = ['documents', 'professors', 'students', 'ratings'];
// Fewer approved questions than this at a skill and difficulty is flagged as thin.
const THIN = 1;
const FILTERS = [
  { id: 'needs_review', label: 'Needs review' },
  { id: 'approved', label: 'Approved' },
  { id: 'rejected', label: 'Rejected' },
];

function answerText(q: Pick<Question, 'format' | 'options' | 'answerKey'>): string {
  if (q.format === 'mcq') return q.options?.[q.answerKey.correct] ?? '';
  if (q.format === 'numeric') return `${q.answerKey.value}${q.answerKey.unit ? ` ${q.answerKey.unit}` : ''}`;
  return q.answerKey.model_answer;
}

const reviewButton = 'flex items-center gap-xs rounded-sm border border-subtle px-sm py-xs text-sm';

function ReviewButtons({ current, onReview }: { current: Status; onReview: (status: Status) => void }) {
  if (current !== 'needs_review') {
    return (
      <div className="flex shrink-0 gap-xs">
        <button onClick={() => onReview('needs_review')} className={`${reviewButton} hover:border-amber hover:text-amber`}><Undo2 size={12} /> Back to review</button>
      </div>
    );
  }
  return (
    <div className="flex shrink-0 gap-xs">
      <button onClick={() => onReview('approved')} aria-label="Approve" className="flex items-center gap-xs rounded-sm border border-subtle px-sm py-xs text-sm hover:border-teal hover:text-teal"><Check size={12} /> Approve</button>
      <button onClick={() => onReview('rejected')} aria-label="Reject" className="flex items-center gap-xs rounded-sm border border-subtle px-sm py-xs text-sm hover:border-rose hover:text-rose"><X size={12} /> Reject</button>
    </div>
  );
}

const field = 'block w-full rounded-md border border-subtle bg-surface px-md py-sm text-base outline-none focus:border-teal';

// Professors create their own account by confirming their email. The admin can also add one
// here, which skips that check, and passes on the password.
function Professors() {
  const [professors, setProfessors] = useState<Professor[] | null>(null);
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [added, setAdded] = useState('');

  const load = useCallback(() => {
    fetch('/api/admin/professors').then(r => r.json()).then(res => setProfessors(res.professors)).catch(() => setError('The API is not reachable.'));
  }, []);
  useEffect(load, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setAdded('');
    try {
      const res = await fetch('/api/admin/professors', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
      const body = await res.json();
      if (!res.ok) return setError(body.error ?? 'The professor was not added.');
      setAdded(`${body.professor.name} can now sign in as a professor with ${body.professor.email} and the password you set.`);
      setForm({ name: '', email: '', password: '' });
      load();
    } catch {
      setError('The API is not reachable.');
    } finally {
      setSaving(false);
    }
  };

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm(f => ({ ...f, [key]: e.target.value }));

  return (
    <div className="grid gap-lg lg:grid-cols-[minmax(0,22rem)_1fr]">
      <form onSubmit={submit} className="space-y-md self-start rounded-lg border border-subtle bg-surface p-lg">
        <h2 className="font-serif text-xl">Onboard a professor</h2>
        <p className="text-sm text-ink-secondary">Professors can create their own account from the home page. This makes one for them without checking their email. Pass the password on to them yourself: it is not emailed and cannot be shown again.</p>
        <label className="block space-y-xs text-sm">Name
          <input value={form.name} onChange={set('name')} required autoComplete="off" className={field} />
        </label>
        <label className="block space-y-xs text-sm">Email
          <input type="email" value={form.email} onChange={set('email')} required autoComplete="off" className={field} />
        </label>
        <label className="block space-y-xs text-sm">Password
          <input type="password" value={form.password} onChange={set('password')} required minLength={config.auth.minPasswordLength} autoComplete="new-password" className={field} />
          <span className="block text-xs text-ink-tertiary">At least {config.auth.minPasswordLength} characters.</span>
        </label>
        <button type="submit" disabled={saving} className="rounded-md bg-teal px-lg py-sm text-base font-semibold text-canvas disabled:opacity-40">
          {saving ? 'Adding…' : 'Add professor'}
        </button>
        {error && <p role="alert" className="text-sm text-rose">{error}</p>}
        {added && <p role="status" className="text-sm text-teal">{added}</p>}
      </form>

      <div className="space-y-sm">
        {professors?.length === 0 && <p className="text-ink-tertiary">No professors yet.</p>}
        {professors?.map(p => (
          <article key={p.id} className="flex flex-wrap items-baseline justify-between gap-md rounded-lg border border-subtle bg-surface p-lg">
            <div>
              <p className="text-md">{p.name}</p>
              <p className="font-mono text-xs text-ink-tertiary">{p.email} · {p.emailVerifiedAt ? <span className="text-teal">email confirmed</span> : 'email not confirmed'}</p>
              <p className="break-words text-sm text-ink-secondary">{p.expertise.length ? p.expertise.join(' · ') : 'No expertise given'}</p>
            </div>
            <p className="font-mono text-xs text-ink-tertiary">
              {p.sources} {p.sources === 1 ? 'source' : 'sources'} · added {new Date(p.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
            </p>
          </article>
        ))}
      </div>
    </div>
  );
}

export default function AdminPage({ onReset }: { onReset?: () => void }) {
  const [kind, setKind] = useState<Kind>('documents');
  const [filter, setFilter] = useState<Status>('needs_review');
  const [skill, setSkill] = useState('');
  const [items, setItems] = useState<(Question | Primer)[]>([]);
  const [generated, setGenerated] = useState<Generated[]>([]);
  const [coverage, setCoverage] = useState<Coverage[]>([]);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [error, setError] = useState('');
  const [resetting, setResetting] = useState(false);

  const load = useCallback(async () => {
    try {
      const [res, cover] = await Promise.all([
        OWN.includes(kind) ? null : fetch(`/api/admin/${kind}`).then(r => r.json()),
        fetch('/api/admin/coverage').then(r => r.json()),
      ]);
      if (kind === 'generated') setGenerated(res.questions);
      else if (!OWN.includes(kind)) { setItems(res[kind]); setCounts(res.counts); }
      setCoverage(cover.skills);
      setError('');
    } catch {
      setError('The API is not reachable.');
    }
  }, [kind]);

  const resetDemo = async () => {
    if (!window.confirm('Reset to the demo state? This deletes every document, note and answer and puts the demo data back. Sign-ins are kept.')) return;
    setResetting(true);
    const res = await fetch('/api/admin/demo-reset', { method: 'POST', headers: { 'X-ComeUnity-Confirm': 'demo-reset' } }).catch(() => null);
    setResetting(false);
    if (!res?.ok) return setError((await res?.json().catch(() => null))?.error ?? 'The reset did not run.');
    onReset ? onReset() : await load();
  };

  useEffect(() => { load(); }, [load]);

  const post = async (path: string, body?: unknown) => {
    const res = await fetch(`/api/admin/${kind}/${path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}),
    });
    if (!res.ok) setError('That change was not saved.');
    await load();
  };

  const visible = items.filter(item => item.reviewStatus === filter && (kind !== 'questions' || !skill || (item as Question).skillId === skill));
  const shownGenerated = generated.filter(q => !skill || q.skillId === skill);
  const empty = kind === 'generated' ? shownGenerated.length === 0 : visible.length === 0;

  return (
    <section className="space-y-lg">
      <header className="space-y-sm">
        <h1 className="font-serif text-3xl">Admin review</h1>
        <p className="max-w-2xl text-md text-ink-secondary">What students get from the shared library is decided here: the documents Ask may use, and the questions in daily sets.</p>
      </header>

      <details className="rounded-lg border border-subtle bg-surface p-lg">
        <summary className="cursor-pointer text-base">Approved bank questions by skill and difficulty</summary>
        <table className="mt-md w-full text-sm">
          <thead>
            <tr className="border-b border-subtle text-left font-mono text-xs text-ink-tertiary">
              <th className="py-xs font-normal">Skill</th>
              {[1, 2, 3, 4, 5].map(d => <th key={d} className="py-xs text-right font-normal">Difficulty {d}</th>)}
            </tr>
          </thead>
          <tbody>
            {coverage.map(c => (
              <tr key={c.skillId} className="border-b border-subtle">
                <td className="py-xs">{c.name}</td>
                {c.byDifficulty.map(d => (
                  <td key={d.difficulty} className={`py-xs text-right font-mono ${d.approved < THIN ? 'text-amber' : ''}`}
                    title={`${d.needsReview} need review, ${d.rejected} rejected`}>
                    {d.approved}{d.needsReview > 0 && <span className="text-ink-tertiary"> +{d.needsReview}</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-sm text-xs text-ink-tertiary">Approved, then +waiting for review. Amber means no approved question there. A card needs one question of difficulty 4 or above to reach Done.</p>
      </details>

      <div className="flex flex-wrap items-center gap-md">
        <AnimatedTabs items={KINDS} value={kind} onChange={(id: string) => setKind(id as Kind)} ariaLabel="Content type" />
        {kind !== 'generated' && !OWN.includes(kind) && <AnimatedTabs
          size="sm"
          items={FILTERS.map(f => ({ ...f, label: `${f.label} (${counts?.[f.id as Status] ?? 0})` }))}
          value={filter}
          onChange={(id: string) => setFilter(id as Status)}
          ariaLabel="Review status"
        />}
        {kind !== 'primers' && !OWN.includes(kind) && (
          <select value={skill} onChange={e => setSkill(e.target.value)} aria-label="Skill"
            className="rounded-md border border-subtle bg-surface px-md py-xs text-sm">
            <option value="">All skills</option>
            {coverage.map(c => <option key={c.skillId} value={c.skillId}>{c.name}</option>)}
          </select>
        )}
        <div className="ml-auto flex flex-wrap gap-sm">
          {kind !== 'generated' && !OWN.includes(kind) && (
            <button
              onClick={() => post('bulk-approve')}
              disabled={!counts?.needs_review}
              className="rounded-md bg-teal px-lg py-sm text-base font-semibold text-canvas disabled:opacity-40"
            >
              Approve all {counts?.needs_review ?? 0} for the demo
            </button>
          )}
          <button onClick={resetDemo} disabled={resetting}
            className="flex items-center gap-xs rounded-md border border-subtle px-lg py-sm text-base hover:border-rose hover:text-rose disabled:opacity-40">
            <RotateCcw size={14} /> {resetting ? 'Resetting…' : 'Reset to demo state'}
          </button>
        </div>
      </div>

      {kind === 'generated' && (
        <p className="max-w-2xl text-sm text-ink-secondary">
          Questions written from a student's own captures. They are asked only to that student and never enter the shared bank, so there is nothing to approve here.
        </p>
      )}
      {kind === 'documents' && <Documents />}
      {kind === 'professors' && <Professors />}
      {kind === 'students' && <Students />}
      {kind === 'ratings' && <AskRatings />}
      {error && <p className="text-rose">{error}</p>}
      {!error && empty && !OWN.includes(kind) && <p className="text-ink-tertiary">Nothing here.</p>}

      <div className="space-y-sm">
        {kind === 'questions' && (visible as Question[]).map(q => (
          <article key={q.id} className="space-y-sm rounded-lg border border-subtle bg-surface p-lg">
            <div className="flex items-start justify-between gap-md">
              <div className="space-y-xs">
                <p className="font-mono text-xs text-ink-tertiary">{q.skillName} · difficulty {q.difficulty} · {q.storyPoints} pts · {q.format}</p>
                <p className="text-md">{q.prompt}</p>
              </div>
              <ReviewButtons current={filter} onReview={status => post(`${q.id}/review`, { status })} />
            </div>
            {q.options && <ol className="list-decimal pl-lg text-base text-ink-secondary">{q.options.map(o => <li key={o}>{o}</li>)}</ol>}
            <p className="text-base"><span className="text-ink-tertiary">Answer: </span>{answerText(q)}</p>
            {q.answerKey.explanation && <p className="text-sm text-ink-secondary">{q.answerKey.explanation}</p>}
            {q.rubric && <ul className="list-disc pl-lg text-sm text-ink-secondary">{q.rubric.map(r => <li key={r}>{r}</li>)}</ul>}
          </article>
        ))}
        {kind === 'generated' && shownGenerated.map(q => (
          <article key={q.id} className="space-y-sm rounded-lg border border-subtle bg-surface p-lg">
            <p className="font-mono text-xs text-ink-tertiary">
              {q.studentName} · {q.skillName} · difficulty {q.difficulty} · {q.format}
              {q.sourceTitle && ` · from "${q.sourceTitle}"`}
            </p>
            <p className="text-md">{q.prompt}</p>
            {q.options && <ol className="list-decimal pl-lg text-base text-ink-secondary">{q.options.map(o => <li key={o}>{o}</li>)}</ol>}
            <p className="text-base"><span className="text-ink-tertiary">Answer: </span>{answerText(q)}</p>
          </article>
        ))}
        {kind === 'primers' && (visible as Primer[]).map(p => (
          <article key={p.id} className="space-y-sm rounded-lg border border-subtle bg-surface p-lg">
            <div className="flex items-start justify-between gap-md">
              <div className="space-y-xs">
                <p className="font-mono text-xs text-ink-tertiary">{p.skillName} · difficulty {p.difficulty}</p>
                <p className="text-md font-semibold">{p.title}</p>
              </div>
              <ReviewButtons current={filter} onReview={status => post(`${p.id}/review`, { status })} />
            </div>
            <p className="whitespace-pre-line text-base text-ink-secondary">{p.body}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
