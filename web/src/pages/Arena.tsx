import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Check, ChevronRight, X } from 'lucide-react';
import NumberFlow from '@number-flow/react';

interface Question {
  id: number; skillId: string; skillName: string; format: 'mcq' | 'numeric' | 'open'; prompt: string;
  options: string[] | null; unit: string | null; difficulty: number; storyPoints: number; layer: string;
  source: { chunkId: number; sourceId: number; title: string; lake: string } | null;
}
interface Attempt { score: number; correct: number; xpAwarded: number }
type Part = 'generic' | 'personal' | 'gap' | 'retest';
type CardChange = { kind: 'done' | 'retest_passed'; nextRetestAt: string } | { kind: 'retest_failed' };
interface Item { question: Question; attempt: Attempt | null; part?: Part; card?: { id: number; title: string } | null }
interface Xp { level: number; xp: number; nextLevelAt: number | null }
interface Today {
  day: string; items: Item[]; xp: Xp; llmConfigured: boolean;
  mix: { size: number; personalShare: number; taggedChunks: number; fullGraphChunks: number; counts: Record<Part, number>; approvedBank: number };
}
interface Section { chunkId: number; number: number; skillId: string; opening: string; questions: number; answered: number; passed: boolean }
interface Run { sourceId: number; title: string; lake: string; capturedAt: string; sections: Section[] }
interface Result {
  score: number; correct: boolean; gradedBy: 'exact' | 'tolerance' | 'gemini' | 'offline'; feedback: string;
  citation: { sourceTitle: string; excerpt: string } | null;
  reveal: { correctIndex?: number; value?: number; unit?: string | null; rubric?: string[]; modelAnswer?: string | null };
  xpAwarded: number; alreadyPaid: boolean; xp: Xp;
  card: { title: string; status: string; mastery: { answered: number; required: number; average: number; hasHardQuestion: boolean } } | null;
  cardChange: CardChange | null;
}

const PART_LABEL: Record<Part, string> = { generic: 'Bank', personal: 'From your material', gap: 'Gap', retest: 'Re-test' };
const GRADED_BY: Record<Result['gradedBy'], string> = {
  exact: 'Scored exactly', tolerance: 'Scored within tolerance', gemini: 'Graded against the rubric', offline: 'Graded offline',
};
const kicker = 'font-mono text-xs uppercase tracking-wider text-ink-tertiary';
const button = 'press rounded-sm border border-teal bg-teal px-md py-xs text-sm text-canvas disabled:opacity-40';

function XpBar({ xp }: { xp: Xp }) {
  const share = xp.nextLevelAt ? Math.min(1, xp.xp / xp.nextLevelAt) : 1;
  return (
    <div className="w-56 space-y-[4px]" aria-label={`Level ${xp.level}, ${xp.xp} XP`}>
      <div className="flex justify-between font-mono text-xs text-ink-secondary">
        <span>Level {xp.level}</span>
        <span><NumberFlow value={xp.xp} locales="en-US" />{xp.nextLevelAt ? ` / ${xp.nextLevelAt.toLocaleString('en-US')}` : ''} XP</span>
      </div>
      <div className="h-[6px] overflow-hidden rounded-sm bg-raised">
        <div className="h-full origin-left bg-teal transition-transform duration-500 ease-[var(--ease-out)]" style={{ transform: `scaleX(${share})` }} />
      </div>
    </div>
  );
}

// One question at a time: answer, see the score and where it came from, continue.
function Runner({ title, items, xp, onExit, onXp }: { title: string; items: Item[]; xp: Xp; onExit: () => void; onXp: (xp: Xp) => void }) {
  // Start at the first question not yet answered correctly.
  const [index, setIndex] = useState(() => Math.max(0, items.findIndex(i => i.attempt?.correct !== 1)));
  const [choice, setChoice] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [results, setResults] = useState<Record<number, Result>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [finished, setFinished] = useState(false);

  const item = items[index];
  const q = item.question;
  const ready = q.format === 'mcq' ? choice !== null : text.trim() !== '';

  const submit = useCallback(async () => {
    if (!ready || busy || result) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/arena/answer', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questionId: q.id, answer: q.format === 'mcq' ? choice : text }),
      });
      const body = await res.json();
      if (!res.ok) return setError(body.error ?? 'That answer could not be scored.');
      setResult(body);
      setResults(r => ({ ...r, [q.id]: body }));
      onXp(body.xp);
    } catch {
      setError('The API is not reachable.');
    } finally {
      setBusy(false);
    }
  }, [ready, busy, result, q, choice, text, onXp]);

  const next = useCallback(() => {
    if (index + 1 >= items.length) return setFinished(true);
    setIndex(index + 1);
    setChoice(null);
    setText('');
    setResult(null);
    setError('');
  }, [index, items.length]);

  // Number keys pick an option; Enter submits, then continues.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (finished) return;
      const typing = e.target instanceof HTMLTextAreaElement;
      if (e.key === 'Enter' && !e.shiftKey && !typing) { e.preventDefault(); result ? next() : submit(); }
      if (q.format === 'mcq' && !result && /^[1-9]$/.test(e.key) && Number(e.key) <= (q.options?.length ?? 0)) setChoice(Number(e.key) - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [q, result, finished, next, submit]);

  const back = <button onClick={onExit} className="inline-flex items-center gap-xs text-sm text-ink-secondary hover:text-ink-primary"><ArrowLeft size={14} />Back to the arena</button>;

  if (finished) {
    const done = Object.values(results);
    const xp = done.reduce((sum, r) => sum + r.xpAwarded, 0);
    return (
      <section className="mx-auto max-w-2xl space-y-lg">
        {back}
        <h1 className="font-serif text-3xl">{title}</h1>
        <p className="text-lg text-ink-secondary">
          {done.filter(r => r.correct).length} of {done.length} correct this run, {xp} XP earned.
        </p>
        <p className="text-sm text-ink-tertiary">Answers count towards each card's mastery bar. A card moves to Done when the bar is met.</p>
      </section>
    );
  }

  const optionClass = (i: number) => {
    if (result) {
      if (i === result.reveal.correctIndex) return 'border-teal text-teal';
      if (i === choice) return 'border-rose text-rose';
      return 'border-subtle text-ink-tertiary';
    }
    return i === choice ? 'border-teal bg-raised text-ink-primary' : 'border-subtle text-ink-secondary hover:text-ink-primary';
  };

  return (
    <section className="mx-auto max-w-2xl space-y-lg">
      <div className="flex items-center justify-between">
        {back}
        <XpBar xp={xp} />
      </div>
      <p className={kicker}>{title} · {index + 1} of {items.length}</p>
      <div className="flex gap-[3px]" aria-hidden>
        {items.map((it, i) => {
          const r = results[it.question.id];
          const state = r ? (r.correct ? 'bg-teal' : 'bg-rose') : it.attempt?.correct === 1 ? 'bg-teal/50' : i === index ? 'bg-ink-secondary' : 'bg-raised';
          return <span key={it.question.id} className={`h-[4px] flex-1 rounded-sm transition-colors duration-200 ${state}`} />;
        })}
      </div>

      <article className="space-y-md rounded-sm border border-subtle bg-surface p-lg">
        <p className={kicker}>
          {item.part ? `${PART_LABEL[item.part]} · ` : ''}{q.skillName} · difficulty {q.difficulty} · {q.storyPoints} pt
        </p>
        <h2 className="whitespace-pre-line font-serif text-xl">{q.prompt}</h2>
        {q.source && <p className="text-xs text-ink-tertiary">Written from {q.source.lake === 'professor' ? "your professor's material" : 'your capture'}: {q.source.title}</p>}

        {q.format === 'mcq' && (
          <div className="space-y-xs" role="radiogroup" aria-label="Options">
            {q.options!.map((option, i) => (
              <button key={i} role="radio" aria-checked={choice === i} disabled={Boolean(result)} onClick={() => setChoice(i)}
                className={`flex w-full items-start gap-sm rounded-sm border px-md py-sm text-left text-md transition-colors duration-150 ${optionClass(i)}`}>
                <span className="font-mono text-xs leading-6 text-ink-tertiary">{i + 1}</span>
                <span>{option}</span>
              </button>
            ))}
          </div>
        )}
        {q.format === 'numeric' && (
          <label className="block space-y-xs">
            <span className="block text-sm text-ink-secondary">Your answer, as a number</span>
            <span className="flex items-baseline gap-sm">
              <input value={text} onChange={e => setText(e.target.value)} disabled={Boolean(result)} inputMode="decimal" autoFocus
                className="w-48 rounded-sm border border-subtle bg-canvas px-md py-sm text-right font-mono text-md" />
              {q.unit && <span className="text-sm text-ink-secondary">{q.unit}</span>}
            </span>
          </label>
        )}
        {q.format === 'open' && (
          <label className="block space-y-xs">
            <span className="block text-sm text-ink-secondary">Your answer, in your own words</span>
            <textarea value={text} onChange={e => setText(e.target.value)} disabled={Boolean(result)} rows={6} autoFocus
              className="w-full rounded-sm border border-subtle bg-canvas px-md py-sm text-md" />
          </label>
        )}

        {error && <p className="text-sm text-rose">{error}</p>}
        {!result && <button onClick={submit} disabled={!ready || busy} className={button}>{busy ? 'Scoring…' : 'Check answer'}</button>}
      </article>

      {result && (
        <article className={`reveal space-y-md rounded-sm border p-lg ${result.correct ? 'border-teal' : 'border-rose'}`} aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-sm">
            <p className={`inline-flex items-center gap-xs text-lg ${result.correct ? 'text-teal' : 'text-rose'}`}>
              {result.correct ? <Check size={18} /> : <X size={18} />}
              {q.format === 'open' ? `${Math.round(result.score * 100)} of 100` : result.correct ? 'Correct' : 'Not quite'}
            </p>
            <p className="font-mono text-xs text-ink-secondary">
              {GRADED_BY[result.gradedBy]} · {result.xpAwarded > 0 ? `+${result.xpAwarded} XP` : result.alreadyPaid ? 'XP already earned on this question' : 'No XP'}
            </p>
          </div>
          {q.format === 'numeric' && <p className="text-md">Answer: <span className="font-mono">{result.reveal.value?.toLocaleString('en-US')} {result.reveal.unit ?? ''}</span></p>}
          {result.feedback && <p className="text-md text-ink-secondary">{result.feedback}</p>}
          {result.reveal.rubric && (
            <div className="space-y-xs">
              <p className={kicker}>What a full answer covers</p>
              <ul className="list-disc space-y-[2px] pl-lg text-sm text-ink-secondary">{result.reveal.rubric.map(point => <li key={point}>{point}</li>)}</ul>
            </div>
          )}
          {result.citation && (
            <blockquote className="border-l-2 border-subtle pl-md text-sm text-ink-secondary">
              “{result.citation.excerpt}”
              <footer className="pt-[2px] font-mono text-xs text-ink-tertiary">{result.citation.sourceTitle}</footer>
            </blockquote>
          )}
          {result.card && result.cardChange && (
            <p className={`rounded-sm border px-md py-sm text-sm ${result.cardChange.kind === 'retest_failed' ? 'border-rose text-rose' : 'border-teal text-teal'}`}>
              {result.cardChange.kind === 'done' && `“${result.card.title}” met its mastery bar and moved to Done. First re-test on ${new Date(result.cardChange.nextRetestAt).toLocaleDateString()}.`}
              {result.cardChange.kind === 'retest_passed' && `Re-test passed. “${result.card.title}” stays Done. Next re-test on ${new Date(result.cardChange.nextRetestAt).toLocaleDateString()}.`}
              {result.cardChange.kind === 'retest_failed' && `Re-test failed. “${result.card.title}” is reopened, and only answers from now on count towards it.`}
            </p>
          )}
          {result.card && result.card.status !== 'done' && (
            <p className="font-mono text-xs text-ink-tertiary">
              Card “{result.card.title}”: {result.card.mastery.answered} of {result.card.mastery.required} questions, average {Math.round(result.card.mastery.average * 100)}%
              {result.card.mastery.hasHardQuestion ? '' : ', no hard question yet'}
            </p>
          )}
          <button onClick={next} className={`${button} inline-flex items-center gap-xs`}>
            {index + 1 >= items.length ? 'Finish' : 'Continue'}<ChevronRight size={14} />
          </button>
        </article>
      )}
    </section>
  );
}

export default function ArenaPage() {
  const [today, setToday] = useState<Today | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [skills, setSkills] = useState<{ id: string; name: string }[]>([]);
  const [xp, setXp] = useState<Xp | null>(null);
  const [active, setActive] = useState<{ title: string; items: Item[] } | null>(null);
  const [opening, setOpening] = useState<number | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [t, r] = await Promise.all([fetch('/api/arena/today').then(res => res.json()), fetch('/api/arena/runs').then(res => res.json())]);
      setToday(t);
      setRuns(r.runs);
      setSkills(r.skills);
      setXp(r.xp);
      setError('');
    } catch {
      setError('The API is not reachable.');
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const enter = async (run: Run, section: Section) => {
    setOpening(section.chunkId);
    try {
      const res = await fetch(`/api/arena/runs/sections/${section.chunkId}`, { method: 'POST' });
      const body = await res.json();
      if (!res.ok) return setError(body.error ?? 'That passage could not be opened.');
      setActive({ title: `${run.title} · passage ${section.number}`, items: body.items });
    } catch {
      setError('The API is not reachable.');
    } finally {
      setOpening(null);
    }
  };

  if (error && !today) return <p className="text-rose">{error}</p>;
  if (!today || !xp) return <p className="text-ink-tertiary">Building today's set…</p>;
  if (active) return <Runner title={active.title} items={active.items} xp={xp} onXp={setXp} onExit={() => { setActive(null); load(); }} />;

  const { mix } = today;
  const skillName = (id: string) => skills.find(s => s.id === id)?.name ?? id;
  const answered = today.items.filter(i => i.attempt).length;
  const allCorrect = today.items.length > 0 && today.items.every(i => i.attempt?.correct === 1);

  return (
    <section className="space-y-xl">
      <header className="flex flex-wrap items-end justify-between gap-lg border-b border-subtle pb-lg">
        <div className="space-y-sm">
          <h1 className="font-serif text-3xl">Arena</h1>
          <p className="max-w-2xl text-md text-ink-secondary">
            Reading something is not the same as being able to use it. Answers here are scored, and only scored answers count towards a card.
          </p>
        </div>
        <XpBar xp={xp} />
      </header>

      {error && <p className="text-sm text-rose">{error}</p>}
      {mix.approvedBank === 0 && (
        <p className="rounded-sm border border-amber px-md py-sm text-sm text-amber">
          No bank questions are approved yet, so today's set holds only questions from your captures.{' '}
          <Link to="/admin" className="underline">Approve the bank in Admin</Link> and the set fills up.
        </p>
      )}
      {!today.llmConfigured && (
        <p className="rounded-sm border border-subtle px-md py-sm text-sm text-ink-secondary">
          No LLM key is set. Questions from captures are fill-the-gap questions written offline, and open answers are graded by key-word overlap with the rubric.
        </p>
      )}

      <div className="space-y-md">
        <div className="flex flex-wrap items-end justify-between gap-md">
          <div className="space-y-[2px]">
            <h2 className="font-serif text-2xl">Today's set</h2>
            <p className="font-mono text-xs text-ink-tertiary">
              {today.day} · {mix.counts.retest > 0 ? `${mix.counts.retest} re-test · ` : ''}{mix.counts.generic} bank · {mix.counts.personal} from captures · {mix.counts.gap} gap · personal share {Math.round(mix.personalShare * 100)}%
              {' '}({mix.taggedChunks} of {mix.fullGraphChunks} tagged passages)
            </p>
          </div>
          {today.items.length > 0 && (
            <button onClick={() => setActive({ title: "Today's set", items: today.items })} className={button}>
              {answered === 0 ? "Start today's set" : allCorrect ? 'Run it again' : 'Continue'} · {answered} of {today.items.length} answered
            </button>
          )}
        </div>
        {today.items.length === 0 && (
          <p className="text-ink-tertiary">
            Nothing to ask yet. Capture something, or approve the bank in Admin.{' '}
            <Link to="/library" className="text-teal underline underline-offset-4">Add something to your library</Link>
          </p>
        )}
        <ol className="divide-y divide-subtle rounded-sm border border-subtle">
          {today.items.map((item, i) => (
            <li key={item.question.id} className="flex items-center gap-md px-md py-sm">
              <span className="w-5 font-mono text-xs text-ink-tertiary">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate text-sm">{item.question.prompt}</span>
              <span className="hidden font-mono text-xs text-ink-tertiary sm:inline">{PART_LABEL[item.part!]} · {item.question.skillName}</span>
              <span className="w-4">
                {item.attempt && (item.attempt.correct ? <Check size={14} className="text-teal" aria-label="Correct" /> : <X size={14} className="text-rose" aria-label="Incorrect" />)}
              </span>
            </li>
          ))}
        </ol>
      </div>

      <div className="space-y-md">
        <div className="space-y-[2px]">
          <h2 className="font-serif text-2xl">Test what you captured and what your professor set</h2>
          <p className="text-sm text-ink-secondary">Each source is split into passages. A professor's passage is not shown before its test. Every passage gets its own short test: quick checks, then one question to explain in your own words.</p>
        </div>
        {runs.length === 0 && (
          <p className="text-ink-tertiary">
            No passages to test yet. Send an article or a transcript with the extension, or{' '}
            <Link to="/library" className="text-teal underline underline-offset-4">upload a file to your library</Link>.
          </p>
        )}
        {runs.map(run => (
          <article key={run.sourceId} className="space-y-sm rounded-sm border border-subtle bg-surface p-lg">
            <div className="flex flex-wrap items-baseline justify-between gap-sm">
              <h3 className="font-serif text-xl">
                {run.title}
                {run.lake === 'professor' && <span className="ml-sm font-mono text-xs text-teal">From your professor</span>}
              </h3>
              <span className="font-mono text-xs text-ink-tertiary">{run.sections.filter(s => s.passed).length} of {run.sections.length} passages passed</span>
            </div>
            <ol className="space-y-xs">
              {run.sections.map(section => (
                <li key={section.chunkId}>
                  <button onClick={() => enter(run, section)} disabled={opening !== null}
                    className="flex w-full items-center gap-md rounded-sm border border-subtle px-md py-sm text-left hover:border-teal disabled:opacity-60">
                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-sm border font-mono text-xs ${section.passed ? 'border-teal text-teal' : 'border-subtle text-ink-tertiary'}`}>
                      {section.passed ? <Check size={12} /> : section.number}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{section.opening || `Passage ${section.number}`}</span>
                      <span className="font-mono text-xs text-ink-tertiary">
                        {skillName(section.skillId)} · {opening === section.chunkId ? 'writing questions…' : section.questions === 0 ? 'not started' : `${section.answered} of ${section.questions} answered`}
                      </span>
                    </span>
                    <ChevronRight size={14} className="text-ink-tertiary" />
                  </button>
                </li>
              ))}
            </ol>
          </article>
        ))}
      </div>
    </section>
  );
}
