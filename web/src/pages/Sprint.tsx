import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, MotionConfig } from 'framer-motion';
import { toast } from 'sonner';
import { ExternalLink, Lock, Plus, Sparkles } from 'lucide-react';
import TagChip from '../components/TagChip';

// The sprint board. The Kanban layout and drag-and-drop come from StratEdge's
// SprintBoard (ported/stratedge/pages/SprintBoard.jsx); the cards and rules are ComeUnity's.
interface Link { sourceId: number; title: string; type: string; url: string | null; skillId: string; relevance: number }
interface Card {
  id: number; title: string; skillIds: string[]; storyPoints: number; status: string; nextRetestAt: string | null; retestDue: boolean;
  links: Link[]; mastery: { answered: number; required: number; average: number; hasHardQuestion: boolean };
}
interface Board {
  cards: Card[]; states: string[]; skills: { id: string; name: string }[]; storyPoints: number[];
  alignmentThreshold: number; masteryBar: number;
}

const COLS: Record<string, { label: string; hint: string }> = {
  backlog: { label: 'Backlog', hint: 'Planned, not started' },
  this_sprint: { label: 'This sprint', hint: 'Committed for this sprint' },
  in_progress: { label: 'In progress', hint: 'Being studied' },
  ready_to_verify: { label: 'Ready to verify', hint: 'You captured material. Not tested yet.' },
  done: { label: 'Done', hint: 'Passed the test' },
};
// Columns a student can move a card into by hand.
const MANUAL = ['backlog', 'this_sprint', 'in_progress', 'ready_to_verify'];
// A card travels to its new column instead of jumping, then keeps a teal edge for a moment.
const CARD_MOVE = { type: 'spring', duration: 0.45, bounce: 0.15 } as const;
const ARRIVED_MS = 1600;

export default function SprintPage() {
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState('');
  const [arrived, setArrived] = useState<number[]>([]);
  const statuses = useRef(new Map<number, string>());
  const loaded = useRef(false);
  const [dragId, setDragId] = useState<number | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState({ title: '', skillId: '', storyPoints: 3 });

  const call = useCallback(async (path: string, init?: RequestInit) => {
    try {
      const res = await fetch(`/api/sprint${path}`, { headers: { 'Content-Type': 'application/json' }, ...init });
      const body = await res.json();
      if (!res.ok) { toast.error(body.error ?? 'That did not work.'); return null; }
      setBoard(body); setError('');
      loaded.current = true;
      return body;
    } catch {
      // Once the board is on screen a failed call leaves it there.
      if (loaded.current) toast.error('The API is not reachable.'); else setError('The API is not reachable.');
      return null;
    }
  }, []);

  // A capture sent from the extension should show up when the student comes back.
  useEffect(() => {
    const load = () => { call(''); };
    load();
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [call]);

  // Mark the cards whose column changed, whether by hand, a capture or a test.
  useEffect(() => {
    if (!board) return;
    const changed = board.cards.filter(c => statuses.current.has(c.id) && statuses.current.get(c.id) !== c.status).map(c => c.id);
    statuses.current = new Map(board.cards.map(c => [c.id, c.status]));
    if (!changed.length) return;
    setArrived(changed);
    const t = setTimeout(() => setArrived([]), ARRIVED_MS);
    return () => clearTimeout(t);
  }, [board]);

  if (error) return <p className="text-rose">{error}</p>;
  if (!board) return <p className="text-ink-tertiary">Loading your sprint…</p>;

  const move = (id: number, status: string) => { call(`/cards/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }); };
  const breakDown = async () => {
    setBusy(true);
    const res = await call('/breakdown', { method: 'POST' });
    setBusy(false);
    if (res) toast.success(res.created.length ? `Added ${res.created.length} ${res.created.length === 1 ? 'card' : 'cards'} to the backlog for ${res.goal}.` : `Every skill in ${res.goal} already has a card.`);
  };
  const addCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await call('/cards', { method: 'POST', body: JSON.stringify(draft) })) { setAdding(false); setDraft({ title: '', skillId: '', storyPoints: 3 }); }
  };
  const name = (id: string) => board.skills.find(s => s.id === id)?.name ?? id;
  const points = (status: string) => board.cards.filter(c => c.status === status).reduce((n, c) => n + c.storyPoints, 0);

  return (
    <section className="space-y-lg">
      <header className="flex flex-wrap items-end justify-between gap-md">
        <div className="space-y-sm">
          <h1 className="font-serif text-3xl">Sprint board</h1>
          <p className="max-w-2xl text-md text-ink-secondary">
            Capturing material on a card's skill moves it to Ready to verify. Only a passed test moves it to Done.
          </p>
        </div>
        <div className="flex gap-sm">
          <button onClick={breakDown} disabled={busy} className="press inline-flex items-center gap-xs rounded-sm border border-subtle px-md py-xs text-sm hover:border-teal hover:text-teal disabled:opacity-50">
            <Sparkles size={13} />{busy ? 'Breaking down…' : 'Break down my goal'}
          </button>
          <button onClick={() => setAdding(a => !a)} className="press inline-flex items-center gap-xs rounded-sm bg-teal px-md py-xs text-sm font-semibold text-canvas">
            <Plus size={13} />Add card
          </button>
        </div>
      </header>

      {adding && (
        <form onSubmit={addCard} className="flex flex-wrap items-end gap-md rounded-lg border border-subtle bg-surface p-lg">
          <label className="min-w-[240px] flex-1 space-y-xs text-sm text-ink-secondary">Title
            <input required value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} className="block w-full rounded-sm border border-subtle bg-canvas px-sm py-xs text-md text-ink-primary" />
          </label>
          <label className="space-y-xs text-sm text-ink-secondary">Skill
            <select required value={draft.skillId} onChange={e => setDraft({ ...draft, skillId: e.target.value })} className="block rounded-sm border border-subtle bg-canvas px-sm py-xs text-md text-ink-primary">
              <option value="">Choose…</option>
              {board.skills.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label className="space-y-xs text-sm text-ink-secondary">Story points
            <select value={draft.storyPoints} onChange={e => setDraft({ ...draft, storyPoints: Number(e.target.value) })} className="block rounded-sm border border-subtle bg-canvas px-sm py-xs text-md text-ink-primary">
              {board.storyPoints.map(p => <option key={p}>{p}</option>)}
            </select>
          </label>
          <button className="press rounded-sm bg-teal px-md py-xs text-sm font-semibold text-canvas">Add to backlog</button>
        </form>
      )}

      <MotionConfig reducedMotion="user">
      <motion.div layoutScroll className="grid gap-md overflow-x-auto pb-sm" style={{ gridTemplateColumns: `repeat(${board.states.length}, minmax(220px, 1fr))` }}>
        {board.states.map(status => {
          const cards = board.cards.filter(c => c.status === status);
          const locked = status === 'done';
          return (
            <div key={status}
              onDragOver={e => { if (!locked) { e.preventDefault(); setOver(status); } }}
              onDragLeave={() => setOver(o => (o === status ? null : o))}
              onDrop={e => { e.preventDefault(); setOver(null); if (dragId !== null) move(dragId, status); setDragId(null); }}
              className={`min-h-[320px] space-y-sm rounded-lg border p-sm ${over === status ? 'border-teal' : 'border-subtle'} ${status === 'ready_to_verify' ? 'bg-surface' : ''}`}>
              <div className="space-y-[2px] px-xs pb-xs">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-xs text-sm font-semibold uppercase tracking-wider">{locked && <Lock size={11} className="text-ink-tertiary" />}{COLS[status]?.label ?? status}</h2>
                  <span className="font-mono text-xs text-ink-tertiary">{cards.length} · {points(status)} pts</span>
                </div>
                <p className="text-xs text-ink-tertiary">{COLS[status]?.hint}</p>
              </div>
              {cards.map(card => (
                // The wrapper carries the move between columns; the article inside keeps the browser's own drag.
                <motion.div key={card.id} layout layoutId={`card-${card.id}`} transition={CARD_MOVE}>
                <article draggable={!locked}
                  onDragStart={() => setDragId(card.id)} onDragEnd={() => { setDragId(null); setOver(null); }}
                  className={`space-y-sm rounded-md border bg-raised p-md transition-colors duration-300 ${arrived.includes(card.id) ? 'border-teal' : 'border-subtle'} ${locked ? '' : 'cursor-grab active:cursor-grabbing'} ${dragId === card.id ? 'opacity-50' : ''}`}>
                  <div className="flex items-start justify-between gap-sm">
                    <p className="text-md font-semibold leading-snug">{card.title}</p>
                    <span title="Story points" className="shrink-0 rounded-sm border border-subtle px-xs font-mono text-xs text-ink-secondary">{card.storyPoints}</span>
                  </div>
                  <div className="flex flex-wrap gap-xs">
                    {card.skillIds.map(id => <span key={id} className="rounded-sm bg-canvas px-sm py-[2px] font-mono text-xs text-ink-secondary">{name(id)}</span>)}
                  </div>
                  <p className="font-mono text-xs text-ink-tertiary">
                    {card.mastery.answered}/{card.mastery.required} answered
                    {card.mastery.answered > 0 && ` · ${Math.round(card.mastery.average * 100)}% (bar ${Math.round(board.masteryBar * 100)}%)`}
                  </p>
                  {card.links.length > 0 && (
                    <ul className="space-y-xs border-t border-subtle pt-sm">
                      {card.links.map(link => (
                        <li key={`${link.sourceId}-${link.skillId}`} className="space-y-[3px]">
                          <p className="text-sm text-ink-secondary">
                            {link.title}
                            {link.url && <a href={link.url} target="_blank" rel="noreferrer" aria-label={`Open ${link.title}`} className="ml-xs inline-block align-middle text-ink-tertiary hover:text-teal"><ExternalLink size={11} /></a>}
                          </p>
                          <TagChip tag={link} skills={board.skills} threshold={board.alignmentThreshold} />
                        </li>
                      ))}
                    </ul>
                  )}
                  {locked
                    ? card.nextRetestAt && (card.retestDue
                      ? <p className="font-mono text-xs text-amber">Re-test due. It is in today's Arena set.</p>
                      : <p className="font-mono text-xs text-ink-tertiary">Re-test {new Date(card.nextRetestAt).toLocaleDateString()}</p>)
                    : (
                      <label className="flex items-center gap-xs text-xs text-ink-tertiary">Move to
                        <select value={card.status} onChange={e => move(card.id, e.target.value)} className="rounded-sm border border-subtle bg-canvas px-xs py-[1px] text-xs text-ink-secondary">
                          {MANUAL.map(s => <option key={s} value={s}>{COLS[s].label}</option>)}
                        </select>
                      </label>
                    )}
                </article>
                </motion.div>
              ))}
              {cards.length === 0 && <p className="px-xs text-xs text-ink-tertiary">{locked ? 'Cards arrive here when a test is passed.' : 'Nothing here.'}</p>}
            </div>
          );
        })}
      </motion.div>
      </MotionConfig>
    </section>
  );
}
