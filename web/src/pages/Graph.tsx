import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import BrainCanvas, { type BrainCluster, type BrainLenses, type BrainLinkDatum, type BrainNodeDatum } from '../ported/gryphon/BrainCanvas';

type State = 'demonstrated' | 'untested' | 'untouched';
interface Node {
  skillId: string; name: string; domain: string; state: State; rating: number | null; mastery: number | null;
  attempts: number; captures: number; primersRead: number;
}
interface Edge { from: string; to: string; weight: number; origin: 'shared' | 'personal' }
interface BlindSpot { skillId: string; name: string; captures: number; primersRead: number }
interface Graph { nodes: Node[]; edges: Edge[]; blindSpots: { untouched: BlindSpot[]; untested: BlindSpot[] } }
interface Plan {
  day: string; questions: number;
  skills: { skillId: string; name: string; rating: number; weight: number; weak: boolean; questions: number; storyPoints: number; retests: number }[];
  retests: { cardId: number; title: string; dueAt: string }[];
}

const kicker = 'font-mono text-xs uppercase tracking-wider text-ink-tertiary';
const lenses: BrainLenses = { recency: false, gap: false, cluster: false, dendrites: false, myelin: false, nucleus: false, labels: 'always' };
// Node size on the canvas for skills with no mastery to show.
const SIZE: Record<State, number> = { demonstrated: 0, untested: 3.5, untouched: 2 };
// Regions of the ported canvas, in the order skills are placed on them.
const REGIONS = ["parietal", "frontal", "prefrontal", "temporal", "cerebellum", "occipital", "corpus_callosum", "basal_ganglia", "cortex"];
const STATE_LABEL: Record<State, string> = { demonstrated: 'Tested', untested: 'Consumed, not tested', untouched: 'No content, no tests' };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const consumed = (s: { captures: number; primersRead: number }) =>
  [s.captures && plural(s.captures, 'capture'), s.primersRead && `${plural(s.primersRead, 'primer')} read`].filter(Boolean).join(', ');

export default function GraphPage() {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [graph, setGraph] = useState<Graph | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([fetch('/api/graph'), fetch('/api/graph/plan')])
      .then(async ([g, p]) => {
        if (!g.ok || !p.ok) throw new Error('The graph could not be loaded.');
        setGraph(await g.json());
        setPlan(await p.json());
      })
      .catch(err => setError(err.message));
  }, []);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [graph]);

  const canvas = useMemo(() => {
    if (!graph) return null;
    // One region of the canvas per skill, so the nodes spread out instead of piling up in one lobe.
    const clusters: BrainCluster[] = graph.nodes.map((n, i) => ({ id: n.skillId, label: n.name, lobe: REGIONS[i % REGIONS.length] }));
    const nodes: BrainNodeDatum[] = graph.nodes.map(n => {
      const score = n.mastery === null ? SIZE[n.state] : n.mastery * 10;
      return {
        id: n.skillId, label: n.name, clusterId: n.skillId, score, state: n.state,
        subScores: { depth: score, relevance: score, context: score }, selfScore: score,
        inputs: [], lastUpdated: '', maturity: score / 10, milestones: 0,
      };
    });
    // The canvas draws 'manual' links dashed, which marks the student's own edges.
    const links: BrainLinkDatum[] = graph.edges.map(e => ({ source: e.from, target: e.to, weight: e.weight, type: e.origin === 'personal' ? 'manual' : 'related' }));
    return { clusters, nodes, links };
  }, [graph]);

  if (error) return <p className="text-sm text-rose">{error}</p>;
  if (!graph || !plan || !canvas) return <p className="text-sm text-ink-tertiary">Loading the graph…</p>;

  const node = graph.nodes.find(n => n.skillId === selected);
  const edgesOf = (id: string) => graph.edges.filter(e => e.from === id || e.to === id);
  const name = (id: string) => graph.nodes.find(n => n.skillId === id)?.name ?? id;
  const tested = graph.nodes.filter(n => n.state === 'demonstrated').length;

  return (
    <section className="space-y-xl">
      <header className="space-y-sm border-b border-subtle pb-lg">
        <h1 className="font-serif text-3xl">Skills graph</h1>
        <p className="max-w-2xl text-md text-ink-secondary">
          A skill is filled in only once you have been tested on it. Reading or capturing something draws a ring, not a fill.
        </p>
        <p className="font-mono text-xs text-ink-tertiary">
          {tested} of {graph.nodes.length} skills tested · {graph.blindSpots.untested.length} consumed but not tested · {graph.blindSpots.untouched.length} untouched
        </p>
      </header>

      <div className="grid gap-lg lg:grid-cols-[1fr_18rem]">
        <div ref={box} className="overflow-hidden rounded-lg border border-subtle">
          {/* Mounted only once the width is known: the canvas sets up its layout forces on mount. */}
          {width > 0 && <BrainCanvas
            clusters={canvas.clusters} nodes={canvas.nodes} links={canvas.links}
            selectedId={selected} onSelectNode={setSelected}
            lenses={lenses} width={width} height={520}
            searchHit={null} fireTrigger={0}
          />}
        </div>

        <aside className="space-y-lg">
          <div className="space-y-sm">
            <p className={kicker}>Legend</p>
            <ul className="space-y-xs text-sm text-ink-secondary">
              <li className="flex items-center gap-sm"><span className="h-3 w-3 rounded-full bg-teal" />Filled: tested. Size and colour show mastery.</li>
              <li className="flex items-center gap-sm"><span className="h-3 w-3 rounded-full border-2 border-amber" />Hollow ring: consumed, not tested.</li>
              <li className="flex items-center gap-sm"><span className="h-3 w-3 rounded-full border border-dashed border-ink-tertiary" />Dashed outline: nothing yet.</li>
              <li className="flex items-center gap-sm"><span className="h-0 w-4 border-t border-ink-secondary" />Solid line: shared link, fixed weight.</li>
              <li className="flex items-center gap-sm"><span className="h-0 w-4 border-t border-dashed border-teal" />Dashed line: your link, from captures covering both skills.</li>
            </ul>
            <p className="text-xs text-ink-tertiary">Mastery is the score the adaptive rating model expects from you on a mid-difficulty question.</p>
          </div>

          <div className="space-y-sm rounded-sm border border-subtle p-md">
            {node ? (
              <>
                <p className={kicker}>{STATE_LABEL[node.state]}</p>
                <h2 className="font-serif text-xl">{node.name}</h2>
                {node.mastery !== null
                  ? <p className="text-sm text-ink-secondary">Mastery {Math.round(node.mastery * 100)}% · rating {node.rating} · {plural(node.attempts, 'answer')}</p>
                  : <p className="text-sm text-ink-secondary">{consumed(node) || 'No captures and no primers read.'} No answers yet, so no mastery is shown.</p>}
                <ul className="space-y-[2px] font-mono text-xs text-ink-tertiary">
                  {edgesOf(node.skillId).map(e => (
                    <li key={`${e.from}-${e.to}-${e.origin}`}>{name(e.from === node.skillId ? e.to : e.from)} · {e.origin} · {e.weight.toFixed(2)}</li>
                  ))}
                </ul>
              </>
            ) : <p className="text-sm text-ink-tertiary">Select a skill to see its rating and links.</p>}
          </div>
        </aside>
      </div>

      <div className="grid gap-xl lg:grid-cols-2">
        <div className="space-y-md">
          <h2 className="font-serif text-2xl">Blind spots</h2>
          <div className="space-y-sm">
            <p className={kicker}>Consumed but never tested</p>
            {graph.blindSpots.untested.length === 0
              ? <p className="text-sm text-ink-tertiary">None. Everything you have consumed has been tested.</p>
              : (
                <ul className="space-y-xs">
                  {graph.blindSpots.untested.map(s => (
                    <li key={s.skillId} className="flex items-baseline justify-between gap-md border-b border-subtle pb-xs text-sm">
                      <span>{s.name}</span><span className="font-mono text-xs text-amber">{consumed(s)}, 0 answers</span>
                    </li>
                  ))}
                </ul>
              )}
          </div>
          <div className="space-y-sm">
            <p className={kicker}>No content and no tests</p>
            {graph.blindSpots.untouched.length === 0
              ? <p className="text-sm text-ink-tertiary">None. Every skill has content or a test.</p>
              : (
                <ul className="space-y-xs">
                  {graph.blindSpots.untouched.map(s => (
                    <li key={s.skillId} className="border-b border-subtle pb-xs text-sm">{s.name}</li>
                  ))}
                </ul>
              )}
          </div>
          <p className="text-sm text-ink-tertiary">Test a blind spot in the <Link to="/arena" className="underline">Arena</Link>.</p>
        </div>

        <div className="space-y-md">
          <div className="space-y-[2px]">
            <h2 className="font-serif text-2xl">Tomorrow's plan</h2>
            <p className="font-mono text-xs text-ink-tertiary">{plan.day} · {plural(plan.questions, 'question')} · lowest-rated skills first</p>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-subtle text-left font-mono text-xs text-ink-tertiary">
                <th className="py-xs font-normal">Skill</th><th className="py-xs text-right font-normal">Rating</th>
                <th className="py-xs text-right font-normal">Questions</th><th className="py-xs text-right font-normal">Story points</th>
              </tr>
            </thead>
            <tbody>
              {plan.skills.map(s => (
                <tr key={s.skillId} className="border-b border-subtle">
                  <td className="py-xs">
                    {s.name}
                    {s.weak && <span className="ml-sm font-mono text-xs text-amber">weak</span>}
                    {s.retests > 0 && <span className="ml-sm font-mono text-xs text-teal">re-test</span>}
                  </td>
                  <td className="py-xs text-right font-mono">{s.rating}</td>
                  <td className="py-xs text-right font-mono">{s.questions}</td>
                  <td className="py-xs text-right font-mono">{s.storyPoints}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {plan.retests.length > 0 && (
            <p className="text-sm text-ink-secondary">
              Re-tests due: {plan.retests.map(r => r.title).join('; ')}. Failing one reopens the card.
            </p>
          )}
          <p className="text-xs text-ink-tertiary">
            The plan follows an adaptive rating model: each answer moves your rating on that skill, and lower-rated skills get more of the next set.
            A skill with no answers yet sits at the starting rating.
          </p>
        </div>
      </div>
    </section>
  );
}
