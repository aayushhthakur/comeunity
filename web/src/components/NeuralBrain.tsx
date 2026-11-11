import { useEffect, useMemo, useRef } from 'react';
import { config } from '@comeunity/shared';

// The skills graph drawn as a brain made of neurons. Each skill is one neuron: a cell
// body with branching dendrites. Seen whole, the dendrites fill a brain outline; zoomed
// in, one skill's neuron fills the view with its terminals and figures.
// Everything is drawn in code from a seed, so the picture is the same on every load.

export type SkillState = 'demonstrated' | 'untested' | 'untouched';
export interface BrainSkill { id: string; name: string; state: SkillState; mastery: number | null; figures: string[] }
export interface BrainEdge { from: string; to: string; weight: number; personal: boolean }

interface Props {
  skills: BrainSkill[];
  edges: BrainEdge[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  width: number;
  height: number;
}

type P = [number, number];
const B = config.graph.brain;

// Length of one dendrite segment, and the line widths (screen px at whole-brain zoom)
// dendrites taper through from trunk to tip.
const STEP = 7;
const WIDTHS = [2.6, 1.8, 1.2, 0.8, 0.5];
// The canvas units the whole-brain view has to fit.
const VIEW = { w: 1040, h: 800, cx: 0, cy: 30 };
const BG = '#06122b';

// Side view of a brain, facing left: frontal lobe, temporal lobe, stem notch, cerebellum.
const ANCHORS: P[] = [
  [-60, -300], [120, -310], [280, -250], [390, -140], [430, -10], [400, 110], [330, 190], [300, 260],
  [200, 300], [110, 270], [60, 210], [-10, 230], [-120, 250], [-250, 230], [-330, 150], [-400, 110],
  [-440, 10], [-420, -120], [-340, -220], [-210, -285],
];
// Where the first skills' cell bodies sit, one per lobe.
const SOMAS: P[] = [[-310, -40], [-190, -180], [0, -215], [190, -170], [320, -20], [215, 185], [-190, 140], [-50, -20], [120, 30]];
const STEM: P = [45, 225];

// A closed smooth curve through the midpoints of the anchors, sampled to a polygon.
function smooth(anchors: P[], per = 8): P[] {
  const out: P[] = [];
  const n = anchors.length;
  for (let i = 0; i < n; i++) {
    const a = anchors[i], b = anchors[(i + 1) % n], c = anchors[(i + 2) % n];
    const m1: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], m2: P = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2];
    for (let s = 0; s < per; s++) {
      const t = s / per, u = 1 - t;
      out.push([u * u * m1[0] + 2 * u * t * b[0] + t * t * m2[0], u * u * m1[1] + 2 * u * t * b[1] + t * t * m2[1]]);
    }
  }
  return out;
}
const OUTLINE = smooth(ANCHORS);

function inside(x: number, y: number) {
  let hit = false;
  for (let i = 0, j = OUTLINE.length - 1; i < OUTLINE.length; j = i++) {
    const [xi, yi] = OUTLINE[i], [xj, yj] = OUTLINE[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Tree { paths: Path2D[]; tips: P[]; forks: P[] }

// Grows wavy, forking dendrites from one point. A branch stops at the brain outline
// or at the neuron's reach.
function growTree(seed: number, ox: number, oy: number, radius: number, dendrites: number, maxDepth: number, clip = true): Tree {
  const rand = rng(seed);
  const paths = WIDTHS.map(() => new Path2D());
  const tips: P[] = [], forks: P[] = [];
  const branch = (x: number, y: number, heading: number, steps: number, depth: number) => {
    let drift = 0, bucket = -1;
    for (let i = 0; i < steps; i++) {
      drift = drift * 0.8 + (rand() - 0.5) * 0.35;
      heading += drift;
      const nx = x + Math.cos(heading) * STEP, ny = y + Math.sin(heading) * STEP;
      if ((clip && !inside(nx, ny)) || Math.hypot(nx - ox, ny - oy) > radius) break;
      const b = Math.min(WIDTHS.length - 1, depth + (i / steps > 0.5 ? 1 : 0));
      if (b !== bucket) { paths[b].moveTo(x, y); bucket = b; }
      paths[b].lineTo(nx, ny);
      x = nx; y = ny;
      if (depth < maxDepth && i > 1 && i < steps - 2 && rand() < 0.14 - depth * 0.02) {
        forks.push([x, y]);
        const side = rand() < 0.5 ? -1 : 1;
        branch(x, y, heading + side * (0.4 + rand() * 0.7), Math.round((steps - i) * (0.6 + rand() * 0.5)), depth + 1);
        bucket = -1; // the fork moved the path's pen
      }
    }
    if (steps > 3) tips.push([x, y]);
  };
  for (let d = 0; d < dendrites; d++) {
    branch(ox, oy, ((d + rand() * 0.7) / dendrites) * Math.PI * 2, Math.round((radius / STEP) * (0.75 + rand() * 0.4)), 0);
  }
  return { paths, tips, forks };
}

// How much of a full neuron each state grows: an untouched skill is a sparse sketch.
const GROWTH: Record<SkillState, { dendrites: number; depth: number }> = {
  demonstrated: { dendrites: 1, depth: 0 },
  untested: { dendrites: 0.75, depth: 0 },
  untouched: { dendrites: 0.5, depth: -1 },
};

interface Neuron extends Tree { skill: BrainSkill; x: number; y: number; labelTips: P[] }
interface Axon { edge: BrainEdge; path: Path2D; pts: P[]; phase: number }

function placeSomas(count: number): P[] {
  const out = SOMAS.slice(0, count);
  const rand = rng(7);
  // More skills than lobes: put each extra one as far from the others as it will go.
  while (out.length < count) {
    let best: P = [0, 0], bestD = -1;
    for (let tries = 0; tries < 60; tries++) {
      const p: P = [-440 + rand() * 880, -310 + rand() * 620];
      if (!inside(p[0], p[1])) continue;
      const d = Math.min(...out.map(o => Math.hypot(o[0] - p[0], o[1] - p[1])));
      if (d > bestD) { best = p; bestD = d; }
    }
    out.push(best);
  }
  return out;
}

function build(skills: BrainSkill[], edges: BrainEdge[]) {
  const somas = placeSomas(skills.length);
  const neurons: Neuron[] = skills.map((skill, i) => {
    const [x, y] = somas[i];
    const g = GROWTH[skill.state];
    const tree = growTree(hash(skill.id), x, y, B.neuronRadius, Math.max(3, Math.round(B.dendrites * g.dendrites)), B.branchDepth + g.depth);
    // Spread the forks so the lit synapses are scattered over the whole neuron.
    const order = rng(hash(skill.id) ^ 0x9e3779b9);
    for (let j = tree.forks.length - 1; j > 0; j--) {
      const k = Math.floor(order() * (j + 1));
      [tree.forks[j], tree.forks[k]] = [tree.forks[k], tree.forks[j]];
    }
    // Figures sit on terminals part-way out, so they stay in view when the neuron is
    // centred, and are kept apart so the labels do not collide.
    const reach = (t: P) => Math.hypot(t[0] - x, t[1] - y);
    const far = tree.tips.filter(t => reach(t) < B.neuronRadius * 0.62 && reach(t) > B.neuronRadius * 0.25).sort((a, b) => reach(b) - reach(a));
    const labelTips: P[] = [];
    for (const t of far) {
      if (labelTips.length >= skill.figures.length) break;
      if (labelTips.every(l => Math.abs(l[1] - t[1]) > 26 || Math.abs(l[0] - t[0]) > 150)) labelTips.push(t);
    }
    return { ...tree, skill, x, y, labelTips };
  });
  const at = new Map(neurons.map(n => [n.skill.id, n]));

  const axons: Axon[] = [];
  for (const edge of edges) {
    const a = at.get(edge.from), b = at.get(edge.to);
    if (!a || !b) continue;
    const rand = rng(hash(`${edge.from}>${edge.to}>${edge.personal}`));
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    const px = -dy / len, py = dx / len;
    const bow = (rand() - 0.5) * len * 0.35, f1 = 2 + rand() * 3, f2 = 5 + rand() * 4, p1 = rand() * 6, p2 = rand() * 6;
    const pts: P[] = [];
    const path = new Path2D();
    for (let i = 0; i <= 48; i++) {
      const t = i / 48, env = Math.sin(Math.PI * t);
      const off = env * (bow + 9 * Math.sin(f1 * Math.PI * t + p1) + 4 * Math.sin(f2 * Math.PI * t + p2));
      const p: P = [a.x + dx * t + px * off, a.y + dy * t + py * off];
      pts.push(p);
      if (i === 0) path.moveTo(p[0], p[1]); else path.lineTo(p[0], p[1]);
    }
    axons.push({ edge, path, pts, phase: rand() });
  }

  // Faint tissue that fills the outline between the neurons, and the stem trailing out.
  const filler = growTree(11, 0, 0, 2000, 0, 0);
  const rand = rng(23);
  for (let placed = 0; placed < 46;) {
    const x = -440 + rand() * 880, y = -310 + rand() * 620;
    if (!inside(x, y)) continue;
    const t = growTree(Math.floor(rand() * 1e9), x, y, 110, 4, 2);
    t.paths.forEach((p, i) => filler.paths[Math.min(WIDTHS.length - 1, i + 2)].addPath(p));
    placed++;
  }
  const stem = new Path2D();
  const sr = rng(31);
  let [sx, sy] = STEM, heading = 1.9, drift = 0;
  stem.moveTo(sx, sy);
  for (let i = 0; i < 34; i++) {
    drift = drift * 0.8 + (sr() - 0.5) * 0.3;
    heading += drift + (2.5 - heading) * 0.05;
    sx += Math.cos(heading) * STEP; sy += Math.sin(heading) * STEP;
    stem.lineTo(sx, sy);
  }

  const outline = new Path2D();
  OUTLINE.forEach(([x, y], i) => (i ? outline.lineTo(x, y) : outline.moveTo(x, y)));
  outline.closePath();
  return { neurons, axons, filler, stem, outline };
}

const mix = (a: number[], b: number[], t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const rgba = (c: number[], a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const DIM_BLUE = [110, 155, 250], ICE = [236, 243, 255], AMBER = [255, 190, 110], SLATE = [135, 155, 190], SPARK = [255, 226, 232];
const tint = (s: BrainSkill) => (s.state === 'demonstrated' ? mix(DIM_BLUE, ICE, s.mastery ?? 0) : s.state === 'untested' ? AMBER : SLATE);
const strength = (s: BrainSkill) => (s.state === 'demonstrated' ? 0.55 + 0.45 * (s.mastery ?? 0) : s.state === 'untested' ? 0.5 : 0.32);
const somaRadius = (s: BrainSkill) => (s.state === 'demonstrated' ? 5 + 6 * (s.mastery ?? 0) : s.state === 'untested' ? 7 : 6);
const smoothstep = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

interface Cam { k: number; x: number; y: number }

export default function NeuralBrain({ skills, edges, selectedId, onSelect, width, height }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scene = useMemo(() => build(skills, edges), [skills, edges]);

  const fit = useMemo<Cam>(() => {
    const k = Math.min(width / VIEW.w, height / VIEW.h);
    return { k, x: width / 2 - VIEW.cx * k, y: height / 2 - VIEW.cy * k };
  }, [width, height]);

  const cam = useRef<Cam>(fit);
  const target = useRef<Cam>(fit);
  const live = useRef({ scene, selectedId, fit, width, height });
  live.current = { scene, selectedId, fit, width, height };

  useEffect(() => { cam.current = { ...fit }; target.current = { ...fit }; }, [fit]);

  // Selecting a skill flies the view to its neuron.
  useEffect(() => {
    const n = scene.neurons.find(x => x.skill.id === selectedId);
    if (!n) return;
    const k = Math.max(cam.current.k, fit.k * B.focusZoom);
    target.current = { k, x: width / 2 - n.x * k, y: height / 2 - n.y * k };
  }, [selectedId, scene, fit, width, height]);

  const zoomAt = (sx: number, sy: number, factor: number) => {
    const { fit } = live.current;
    const c = target.current;
    const k = Math.min(fit.k * B.maxZoom, Math.max(fit.k * 0.8, c.k * factor));
    const wx = (sx - c.x) / c.k, wy = (sy - c.y) / c.k;
    target.current = { k, x: sx - wx * k, y: sy - wy * k };
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0;

    const draw = (time: number) => {
      frame = requestAnimationFrame(draw);
      const { scene, selectedId, fit, width, height } = live.current;
      const c = cam.current, t = target.current;
      const ease = still ? 1 : 0.14;
      c.k += (t.k - c.k) * ease; c.x += (t.x - c.x) * ease; c.y += (t.y - c.y) * ease;

      const dpr = window.devicePixelRatio || 1;
      const rel = c.k / fit.k;
      // Lines thicken as the view zooms in, but more slowly than the picture grows.
      const px = Math.pow(rel, 0.45) / c.k;
      const detail = smoothstep(B.detailZoom * 0.75, B.detailZoom, rel);
      const world = () => ctx.setTransform(dpr * c.k, 0, 0, dpr * c.k, dpr * c.x, dpr * c.y);
      const screen = () => ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const at = (p: P): P => [p[0] * c.k + c.x, p[1] * c.k + c.y];

      screen();
      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = 'rgba(120,160,255,0.06)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0.5; x < width; x += 72) { ctx.moveTo(x, 0); ctx.lineTo(x, height); }
      for (let y = 0.5; y < height; y += 72) { ctx.moveTo(0, y); ctx.lineTo(width, y); }
      ctx.stroke();

      world();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.save();
      ctx.shadowColor = 'rgba(70,120,255,0.55)';
      ctx.shadowBlur = 70 * dpr * Math.min(rel, 2);
      ctx.fillStyle = 'rgba(60,105,225,0.09)';
      ctx.fill(scene.outline);
      ctx.restore();

      ctx.strokeStyle = rgba(DIM_BLUE, 0.16);
      scene.filler.paths.forEach((p, i) => { ctx.lineWidth = WIDTHS[i] * px; ctx.stroke(p); });
      ctx.strokeStyle = rgba(DIM_BLUE, 0.5);
      ctx.lineWidth = 1.6 * px;
      ctx.stroke(scene.stem);

      // Links between skills: solid for shared links, dashed for the student's own.
      for (const a of scene.axons) {
        const on = !selectedId || a.edge.from === selectedId || a.edge.to === selectedId;
        const w = (0.7 + 1.2 * a.edge.weight) * px;
        ctx.setLineDash(a.edge.personal ? [7 * px, 6 * px] : []);
        ctx.strokeStyle = rgba(a.edge.personal ? [120, 230, 215] : ICE, on ? 0.1 : 0.03);
        ctx.lineWidth = w * 3;
        ctx.stroke(a.path);
        ctx.strokeStyle = rgba(a.edge.personal ? [120, 230, 215] : ICE, on ? 0.55 : 0.14);
        ctx.lineWidth = w;
        ctx.stroke(a.path);
      }
      ctx.setLineDash([]);

      for (const n of scene.neurons) {
        const s = n.skill;
        const fade = selectedId && selectedId !== s.id ? 0.5 : 1;
        const colour = tint(s), alpha = strength(s) * fade;
        if (s.state === 'untouched') ctx.setLineDash([4 * px, 5 * px]);
        ctx.strokeStyle = rgba(colour, alpha * 0.13);
        n.paths.forEach((p, i) => { if (i < 3) { ctx.lineWidth = WIDTHS[i] * px * 3.6; ctx.stroke(p); } });
        ctx.strokeStyle = rgba(colour, alpha);
        n.paths.forEach((p, i) => { ctx.lineWidth = WIDTHS[i] * px; ctx.stroke(p); });
        ctx.setLineDash([]);

        // Lit synapses: the share of a tested neuron's forks that glow is its mastery.
        if (s.state === 'demonstrated') {
          const lit = Math.round(n.forks.length * (s.mastery ?? 0));
          for (const [r, a] of [[4.2, 0.16], [1.5, 0.95]] as const) {
            ctx.fillStyle = rgba(SPARK, a * fade);
            ctx.beginPath();
            for (let i = 0; i < lit; i++) { const f = n.forks[i]; ctx.moveTo(f[0] + r * px, f[1]); ctx.arc(f[0], f[1], r * px, 0, Math.PI * 2); }
            ctx.fill();
          }
        }
      }

      // Signals travelling along the links.
      if (!still) {
        ctx.fillStyle = rgba(ICE, 0.95);
        ctx.beginPath();
        for (const a of scene.axons) {
          if (selectedId && a.edge.from !== selectedId && a.edge.to !== selectedId) continue;
          const u = ((time / 4200) * (0.6 + a.edge.weight) + a.phase) % 1;
          const p = a.pts[Math.floor(u * (a.pts.length - 1))];
          ctx.moveTo(p[0] + 2.4 * px, p[1]);
          ctx.arc(p[0], p[1], 2.4 * px, 0, Math.PI * 2);
        }
        ctx.fill();
      }

      screen();
      const grow = Math.pow(rel, 0.4);
      ctx.textBaseline = 'middle';
      for (const n of scene.neurons) {
        const s = n.skill;
        const picked = selectedId === s.id;
        const fade = selectedId && !picked ? 0.5 : 1;
        const colour = tint(s);
        const [x, y] = at([n.x, n.y]);
        const r = somaRadius(s) * grow;

        // Terminals and figures appear once the view is close enough to read them.
        if (detail > 0) {
          ctx.strokeStyle = rgba(colour, 0.75 * detail * fade);
          ctx.fillStyle = rgba(colour, 0.9 * detail * fade);
          ctx.lineWidth = 1;
          ctx.beginPath();
          for (const tip of n.tips) { const [tx, ty] = at(tip); ctx.moveTo(tx + 3.2, ty); ctx.arc(tx, ty, 3.2, 0, Math.PI * 2); }
          ctx.stroke();
          ctx.beginPath();
          for (const tip of n.tips) { const [tx, ty] = at(tip); ctx.moveTo(tx + 1.1, ty); ctx.arc(tx, ty, 1.1, 0, Math.PI * 2); }
          ctx.fill();

          ctx.font = '10px "JetBrains Mono", ui-monospace, monospace';
          ctx.textAlign = 'left';
          // Neurons overlap, so with one selected only its own figures are shown.
          if (!selectedId || picked) n.labelTips.forEach((tip, i) => {
            const [tx, ty] = at(tip);
            ctx.strokeStyle = rgba(ICE, 0.9 * detail * fade);
            ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.arc(tx, ty, 6, 0, Math.PI * 2); ctx.stroke();
            // Labels read outward from the cell body.
            const side = tip[0] < n.x ? -1 : 1;
            ctx.textAlign = side < 0 ? 'right' : 'left';
            ctx.lineWidth = 3; ctx.strokeStyle = BG;
            ctx.strokeText(s.figures[i].toUpperCase(), tx + 11 * side, ty);
            ctx.fillStyle = rgba(ICE, 0.85 * detail * fade);
            ctx.fillText(s.figures[i].toUpperCase(), tx + 11 * side, ty);
          });
        }

        // The cell body carries the state: filled = tested, ring = consumed, dashed = nothing yet.
        if (picked) {
          ctx.strokeStyle = rgba(ICE, 0.9);
          ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.arc(x, y, r + 6, 0, Math.PI * 2); ctx.stroke();
        }
        if (s.state === 'demonstrated') {
          ctx.fillStyle = rgba(colour, 0.18 * fade);
          ctx.beginPath(); ctx.arc(x, y, r * 2.2, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = rgba(ICE, fade);
          ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        } else {
          ctx.fillStyle = BG;
          ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = rgba(colour, fade);
          ctx.lineWidth = s.state === 'untested' ? 2.2 : 1.4;
          ctx.setLineDash(s.state === 'untouched' ? [3, 3] : []);
          ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
          ctx.setLineDash([]);
        }

        ctx.font = `600 ${Math.round(12 + 3 * detail)}px "DM Sans", system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 4; ctx.strokeStyle = rgba([6, 18, 43], 0.9);
        ctx.strokeText(s.name, x, y + r + 14);
        ctx.fillStyle = rgba(ICE, (picked ? 1 : 0.88) * fade);
        ctx.fillText(s.name, x, y + r + 14);
      }
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);

  // The wheel zooms around the pointer; React's wheel listener is passive, so it is added here.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const box = canvas.getBoundingClientRect();
      zoomAt(e.clientX - box.left, e.clientY - box.top, Math.exp(-e.deltaY * 0.0016));
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, []);

  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const hit = (e: React.PointerEvent) => {
    const box = e.currentTarget.getBoundingClientRect();
    const c = cam.current;
    const wx = (e.clientX - box.left - c.x) / c.k, wy = (e.clientY - box.top - c.y) / c.k;
    const reach = Math.max(B.neuronRadius * 0.4, 26 / c.k);
    let best: Neuron | null = null, bestD = reach;
    for (const n of scene.neurons) {
      const d = Math.hypot(n.x - wx, n.y - wy);
      if (d < bestD) { best = n; bestD = d; }
    }
    return best;
  };

  const control = 'grid h-8 min-w-8 place-items-center rounded-sm border border-white/15 bg-[#0b1b3d]/90 px-sm font-mono text-xs text-[#dfe8ff] hover:bg-[#13295a]';
  const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;

  return (
    <div className="relative" style={{ width, height, background: BG }}>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={`Brain map of ${skills.length} skills, one neuron per skill. ${skills.map(s => s.name).join(', ')}.`}
        width={Math.round(width * dpr)} height={Math.round(height * dpr)}
        style={{ width, height, touchAction: 'none', cursor: 'grab' }}
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, moved: false }; }}
        onPointerMove={e => {
          const d = drag.current;
          if (!d) { e.currentTarget.style.cursor = hit(e) ? 'pointer' : 'grab'; return; }
          const dx = e.clientX - d.x, dy = e.clientY - d.y;
          if (!d.moved && Math.hypot(dx, dy) < 4) return;
          d.moved = true; d.x = e.clientX; d.y = e.clientY;
          const t = target.current;
          target.current = { k: t.k, x: t.x + dx, y: t.y + dy };
          cam.current = { ...cam.current, x: cam.current.x + dx, y: cam.current.y + dy };
        }}
        onPointerUp={e => {
          const d = drag.current;
          drag.current = null;
          if (d && !d.moved) onSelect(hit(e)?.skill.id ?? null);
        }}
        onPointerCancel={() => { drag.current = null; }}
      />
      <p className="pointer-events-none absolute bottom-sm left-md font-mono text-[10px] uppercase tracking-[0.14em] text-[#9fb4e8]/70">
        Scroll to zoom · drag to move · click a neuron
      </p>
      <div className="absolute bottom-sm right-sm flex gap-xs">
        <button type="button" className={control} aria-label="Zoom out" onClick={() => zoomAt(width / 2, height / 2, 1 / 1.5)}>−</button>
        <button type="button" className={control} aria-label="Zoom in" onClick={() => zoomAt(width / 2, height / 2, 1.5)}>+</button>
        <button type="button" className={control} onClick={() => { onSelect(null); target.current = { ...fit }; }}>Whole brain</button>
      </div>
    </div>
  );
}
