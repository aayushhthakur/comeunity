import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { config } from '@comeunity/shared';
import { professorName } from '@/lib/professor';

type Lake = 'generic' | 'professor' | 'personal';
interface Citation { n: number; sourceId: number; title: string; lake: Lake; quote: string; passage?: string; owner?: string | null; url?: string | null; about?: string | null }
interface Rating { liked: boolean; reason: string | null }
interface Answer {
  id: number; question: string; answer: string; answeredBy: 'gemini' | 'offline' | 'none';
  citations: Citation[]; cards: { cardId: number; title: string; moved: boolean }[]; askedAt: string;
  follows?: string | null;
  explore?: { sourceId: number; title: string } | null;
  ideas?: string[] | null;
  rating?: Rating | null;
  lookedIn?: Lake[] | null;
}

const LAKE_LABEL: Record<Lake, string> = { generic: 'Core curriculum', professor: 'An expert', personal: 'Your notes' };
const LAKE_TONE: Record<Lake, string> = { generic: 'border-subtle text-ink-secondary', professor: 'border-teal text-teal', personal: 'border-amber text-amber' };
// Whose the source is: the professor by name, so their material reads apart from the student's own.
const from = (c: Citation) => (c.lake === 'professor' && c.owner ? professorName(c.owner) : LAKE_LABEL[c.lake]);
// What each library is called where the student chooses which ones a question may use.
const LIBRARIES: [Lake, string][] = [['generic', 'Core curriculum'], ['professor', 'Experts you subscribe to'], ['personal', 'Your notes']];
const libraryNames = (lakes: Lake[]) => LIBRARIES.filter(([id]) => lakes.includes(id)).map(([, label]) => label).join(' and ');
// The choice stays on this device until it is changed.
const CHOICE = 'ask-libraries';
const savedChoice = (): Lake[] => {
  try {
    const saved = JSON.parse(localStorage.getItem(CHOICE) ?? '[]');
    const known = LIBRARIES.map(([id]) => id).filter(id => Array.isArray(saved) && saved.includes(id));
    if (known.length) return known;
  } catch { /* An unreadable choice counts as none. */ }
  return LIBRARIES.map(([id]) => id);
};
const chip = 'rounded-sm border px-sm py-[1px] font-mono text-xs';

// The answer, with each [n] marker turned into a chip that names where that claim came from.
function AnswerText({ item }: { item: Answer }) {
  const parts = item.answer.split(/(\[\d+(?:,\s*\d+)*\])/);
  return (
    <>
      {parts.map((part, i) => {
        if (i % 2 === 0) return part;
        const cited = part.slice(1, -1).split(',').map(n => item.citations.find(c => c.n === Number(n))).filter((c): c is Citation => Boolean(c));
        return cited.map(c => (
          <a key={`${i}-${c.n}`} href={`#ask-${item.id}-source-${c.n}`} className={`mx-[2px] whitespace-nowrap align-baseline no-underline ${chip} ${LAKE_TONE[c.lake]}`}>
            {c.n} · {from(c)}
          </a>
        ));
      })}
    </>
  );
}
const kicker = 'font-mono text-xs uppercase tracking-wider text-ink-tertiary';
const MAX_CHARS = 500;

interface CaseView { title: string; subject: string; sections: { name: string; text: string; solution: boolean }[] }

// Offers a case like the question. It opens in place, solution included: Ask is for help,
// and practising a case belongs elsewhere.
function ExploreCase({ askId, title }: { askId: number; title: string }) {
  const [view, setView] = useState<CaseView | null>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const toggle = async () => {
    if (view) return setOpen(o => !o);
    setLoading(true);
    try {
      const res = await fetch(`/api/ask/${askId}/case`);
      const body = await res.json();
      if (!res.ok) return toast.error(body.error ?? 'That case could not be opened.');
      setView(body);
      setOpen(true);
    } catch {
      toast.error('The API is not reachable.');
    } finally {
      setLoading(false);
    }
  };
  const section = (s: CaseView['sections'][number]) => (
    <div key={s.name} className="space-y-xs">
      <h4 className={kicker}>{s.name}</h4>
      <p className="whitespace-pre-line text-sm leading-relaxed text-ink-secondary">{s.text}</p>
    </div>
  );
  return (
    <div className="space-y-md rounded-sm border border-teal p-md">
      <div className="flex flex-wrap items-center justify-between gap-md">
        <p className="text-sm text-ink-primary">I have a similar case in my library: <span className="font-serif text-md">{title}</span>. Would you like to explore it?</p>
        <button type="button" onClick={toggle} disabled={loading} aria-expanded={open}
          className="press shrink-0 rounded-md border border-teal px-md py-xs text-sm text-teal disabled:opacity-50">
          {loading ? 'Opening…' : open ? 'Close the case' : 'Explore the case'}
        </button>
      </div>
      {open && view && (
        <div className="space-y-md border-t border-subtle pt-md">
          {view.subject && <p className="text-xs text-ink-tertiary">{view.subject}</p>}
          {view.sections.map(section)}
        </div>
      )}
    </div>
  );
}

const REASONS = [['wrong', 'Something is wrong'], ['not_answered', "Didn't answer my question"], ['too_general', 'Too general'], ['wrong_case', "The case didn't fit"]] as const;

// What the student thought of the answer. It is saved for people to read and changes no answer.
function RateAnswer({ item }: { item: Answer }) {
  const [rating, setRating] = useState<Rating | null>(item.rating ?? null);
  const [saving, setSaving] = useState(false);
  const rate = async (next: Rating | null) => {
    setSaving(true);
    try {
      const res = await fetch(`/api/ask/${item.id}/rating`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(next ?? { liked: null }) });
      if (!res.ok) return toast.error('Your rating was not saved.');
      setRating(next);
    } catch {
      toast.error('The API is not reachable.');
    } finally {
      setSaving(false);
    }
  };
  // Pressing the chosen button again takes the rating back.
  const button = (liked: boolean, label: string, on: string) => (
    <button type="button" disabled={saving} aria-pressed={rating?.liked === liked} onClick={() => rate(rating?.liked === liked ? null : { liked, reason: null })}
      className={`press rounded-md border px-md py-xs text-sm disabled:opacity-50 ${rating?.liked === liked ? on : 'border-subtle text-ink-secondary'}`}>
      {label}
    </button>
  );
  return (
    <div className="space-y-sm border-t border-subtle pt-md">
      <div className="flex flex-wrap items-center gap-sm">
        {button(true, rating?.liked ? 'Liked' : 'Liked this answer?', 'border-teal text-teal')}
        {button(false, 'Not helpful', 'border-rose text-rose')}
        {rating && <span role="status" className="text-xs text-ink-tertiary">Saved. Thank you.</span>}
      </div>
      {rating && !rating.liked && (
        <div role="group" aria-label="What was the problem?" className="flex flex-wrap items-center gap-sm">
          <span className="text-sm text-ink-secondary">What was the problem?</span>
          {REASONS.filter(([id]) => id !== 'wrong_case' || item.explore).map(([id, label]) => (
            <button key={id} type="button" disabled={saving} aria-pressed={rating.reason === id} onClick={() => rate({ liked: false, reason: rating.reason === id ? null : id })}
              className={`press rounded-md border px-sm py-[2px] text-xs disabled:opacity-50 ${rating.reason === id ? 'border-rose text-rose' : 'border-subtle text-ink-tertiary'}`}>
              {label}
            </button>
          ))}
        </div>
      )}
      <p className="text-xs text-ink-tertiary">If you rate an answer, the ComeUnity admin can read it and your question, without your name.</p>
    </div>
  );
}

function AnswerCard({ item, fresh, onRemove }: { item: Answer; fresh: boolean; onRemove: () => void }) {
  const moved = item.cards.filter(c => c.moved);
  return (
    <article className={`space-y-md rounded-sm border border-subtle bg-surface p-lg ${fresh ? 'reveal' : ''}`}>
      <div className="flex items-start justify-between gap-md">
        <div className="space-y-xs">
          {item.follows && <p className="text-xs text-ink-tertiary">Follow-up to “{item.follows}”</p>}
          <h3 className="font-serif text-xl">{item.question}</h3>
        </div>
        <button type="button" onClick={onRemove} aria-label={`Remove the answer to: ${item.question}`}
          className="press shrink-0 rounded-md border border-subtle px-md py-xs text-sm text-ink-tertiary hover:border-rose hover:text-rose">
          Remove
        </button>
      </div>
      <p className={`whitespace-pre-line text-md leading-relaxed ${item.answeredBy === 'none' ? 'text-ink-tertiary' : 'text-ink-primary'}`}><AnswerText item={item} /></p>
      {item.explore && <ExploreCase askId={item.id} title={item.explore.title} />}
      {item.citations.length > 0 && (
        <ol className="space-y-sm border-t border-subtle pt-md">
          {item.citations.map(c => (
            <li key={c.n} id={`ask-${item.id}-source-${c.n}`} className="flex gap-md text-sm">
              <span className="font-mono text-xs text-ink-tertiary">[{c.n}]</span>
              <div className="min-w-0 space-y-[2px]">
                <p className="flex flex-wrap items-center gap-sm">
                  <span className={`${chip} ${LAKE_TONE[c.lake]}`}>{from(c)}</span>
                  <span className="text-ink-primary">{c.title}</span>
                  {c.url && <a href={c.url} target="_blank" rel="noreferrer" className="text-teal underline">Open the source ↗</a>}
                </p>
                {c.about && <p className="text-xs text-ink-tertiary">{c.about}</p>}
                <p className="italic text-ink-secondary">“{c.quote}”</p>
                {c.passage && c.passage.length > c.quote.length && (
                  <details className="text-ink-secondary">
                    <summary className="cursor-pointer text-xs text-ink-tertiary hover:text-ink-secondary">Read the passage this came from</summary>
                    <p className="whitespace-pre-line pt-xs leading-relaxed">{c.passage}</p>
                  </details>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
      {item.ideas && (
        <section aria-labelledby={`ask-${item.id}-ideas`} className="space-y-sm rounded-sm border border-dashed border-default bg-canvas p-md">
          <h4 id={`ask-${item.id}-ideas`} className={kicker}>General ideas, not from your library</h4>
          {item.ideas.length > 0 ? (
            <>
              <ul className="list-disc space-y-xs pl-lg text-sm leading-relaxed text-ink-secondary">
                {item.ideas.map(idea => <li key={idea}>{idea}</li>)}
              </ul>
              <p className="text-xs text-ink-tertiary">No source backs these. Treat them as things to think about, and check them before you use them.</p>
            </>
          ) : <p className="text-sm text-ink-tertiary">No general ideas for this one. They suit questions about a business or a decision, not what something means.</p>}
        </section>
      )}
      {config.features.practice && item.answeredBy !== 'none' && (
        <p className="text-sm text-ink-secondary">
          {moved.length > 0
            ? <>Moved to Ready to verify: {moved.map(c => c.title).join('; ')}. Pass the test in the <Link to="/arena" className="underline">Arena</Link> to mark {moved.length === 1 ? 'it' : 'them'} Done.</>
            : item.cards.length > 0
              ? <>Linked to {item.cards.map(c => c.title).join('; ')}. No card moved.</>
              : 'No sprint card covers these sources, so no card moved.'}
        </p>
      )}
      <RateAnswer item={item} />
      <p className="font-mono text-xs text-ink-tertiary">
        {new Date(item.askedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
        {item.lookedIn && ` · Looked only in: ${libraryNames(item.lookedIn)}`}
        {item.answeredBy === 'offline' && ' · This answer is quoted from the sources, not written.'}
      </p>
    </article>
  );
}

// The only way a student reaches the core curriculum and the professor's material:
// ask, and read an answer that names where each part came from.
export default function AskPage() {
  const [history, setHistory] = useState<Answer[] | null>(null);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');
  // The answer that just arrived. Only that one animates in, not the history under it.
  const [freshId, setFreshId] = useState<number | null>(null);
  // Ask the next question without the earlier ones, so it is never read as a follow-up.
  const [newTopic, setNewTopic] = useState(false);
  // Adds ideas from outside the three libraries, in a part of their own. A new topic switches it off.
  const [ideas, setIdeas] = useState(false);
  // The libraries the next question may use. At least one stays on.
  const [libraries, setLibraries] = useState<Lake[]>(savedChoice);
  const navigate = useNavigate();
  const toggleLibrary = (id: Lake) => {
    const next = LIBRARIES.map(([l]) => l).filter(l => (l === id) !== libraries.includes(l));
    if (!next.length) return;
    setLibraries(next);
    localStorage.setItem(CHOICE, JSON.stringify(next));
  };

  useEffect(() => {
    fetch('/api/ask').then(r => r.json()).then(res => setHistory(res.asks)).catch(() => setError('The API is not reachable.'));
  }, []);

  // Takes a past answer out of the history. Sources it cited still count as read, and a
  // card it moved stays where it is.
  const remove = async (item: Answer) => {
    if (!window.confirm(`Remove your answer to "${item.question}"? This cannot be undone.`)) return;
    try {
      const res = await fetch(`/api/ask/${item.id}`, { method: 'DELETE' });
      const body = await res.json();
      if (!res.ok) return toast.error(body.error ?? 'That answer was not removed.');
      setHistory(body.asks);
    } catch {
      toast.error('The API is not reachable.');
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || asking) return;
    setAsking(true);
    setError('');
    try {
      const res = await fetch('/api/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question, newTopic, ideas, libraries }) });
      const body = await res.json();
      if (!res.ok) return setError(body.error ?? 'That question could not be answered.');
      setHistory(h => [body, ...(h ?? [])]);
      setFreshId(body.id);
      setQuestion('');
      setNewTopic(false);
      const moved = (body as Answer).cards.filter(c => c.moved);
      if (config.features.practice && moved.length) {
        toast.success('Moved to Ready to verify', {
          description: moved.map(c => c.title).join('; '),
          action: { label: 'Open the board', onClick: () => navigate('/sprint') },
        });
      }
    } catch {
      setError('The API is not reachable.');
    } finally {
      setAsking(false);
    }
  };

  return (
    <section className="space-y-xl">
      <header className="space-y-sm border-b border-subtle pb-lg">
        <h1 className="font-serif text-3xl">Ask</h1>
        <p className="max-w-2xl text-md text-ink-secondary">
          Answers are prepared from three places: the core curriculum, the <Link to="/professors" className="text-teal underline underline-offset-4">experts you subscribe to</Link> and your own notes.
          Each answer names its sources and quotes a line from each.
          {config.features.practice && ' A source cited in an answer can move a sprint card to Ready to verify. Only a test moves it to Done.'}
        </p>
      </header>

      <form onSubmit={submit} className="space-y-sm">
        <label htmlFor="ask-question" className={kicker}>Your question</label>
        <textarea
          id="ask-question" value={question} onChange={e => setQuestion(e.target.value)} rows={3} maxLength={MAX_CHARS}
          placeholder="How do I find the floor and the ceiling for a price?"
          className="block w-full rounded-md border border-default bg-surface px-md py-sm text-md outline-none placeholder:text-ink-quaternary focus:border-teal"
        />
        <fieldset className="flex flex-wrap items-center gap-sm">
          <legend className="float-left mr-xs text-sm text-ink-secondary">Look in</legend>
          {LIBRARIES.map(([id, label]) => {
            const on = libraries.includes(id);
            return (
              <button key={id} type="button" aria-pressed={on} disabled={on && libraries.length === 1} onClick={() => toggleLibrary(id)}
                className={`press rounded-md border px-md py-xs text-sm ${on ? 'border-teal text-teal' : 'border-subtle text-ink-tertiary line-through'}`}>
                {label}
              </button>
            );
          })}
        </fieldset>
        <div className="flex flex-wrap items-center gap-md">
          <button type="submit" disabled={asking || !question.trim()} className="press rounded-md bg-teal px-lg py-sm text-md font-semibold text-canvas disabled:opacity-50">
            {asking ? 'Preparing the answer…' : 'Ask'}
          </button>
          <label className="flex items-center gap-xs text-sm text-ink-secondary">
            <input type="checkbox" checked={newTopic} onChange={e => { setNewTopic(e.target.checked); if (e.target.checked) setIdeas(false); }} className="accent-teal" />
            Start a new topic
          </label>
          <button type="button" aria-pressed={ideas} onClick={() => setIdeas(on => !on)}
            className={`press rounded-md border px-md py-xs text-sm ${ideas ? 'border-teal text-teal' : 'border-subtle text-ink-secondary'}`}>
            General ideas: {ideas ? 'on' : 'off'}
          </button>
          {error && <span role="alert" className="text-base text-rose">{error}</span>}
        </div>
        <p className="text-xs text-ink-tertiary">
          Ask remembers your last few questions from the past half hour, so you can follow up with “and what about…”. Tick “Start a new topic” to ask without them.
          Turn on “General ideas” to also get ideas from outside your library, kept apart from the answer.
        </p>
      </form>

      <div className="space-y-md">
        {history === null && !error && <p className="text-ink-tertiary">Loading your questions…</p>}
        {history?.length === 0 && (
          <div className="space-y-sm">
            <p className="text-ink-tertiary">No questions asked yet.</p>
            <button type="button" onClick={() => document.getElementById('ask-question')?.focus()} className="press text-sm text-teal underline underline-offset-4">
              Ask your first question
            </button>
          </div>
        )}
        {history?.map(item => <AnswerCard key={item.id} item={item} fresh={item.id === freshId} onRemove={() => remove(item)} />)}
      </div>
    </section>
  );
}
