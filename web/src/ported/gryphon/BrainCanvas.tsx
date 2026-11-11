/**
 * BrainCanvas — ForceGraph2D neuron visualization.
 *
 * Visual encoding spec:
 *   score          → soma radius          [8,40] graph-units
 *   lastUpdated    → soma opacity/glow    exponential 60-day decay
 *   subScores      → nucleus color        weakest sub-score hue
 *   inputs[]       → dendrite stubs       bundled when count > BUNDLE_N; thickness = weight; color = blue (input side)
 *   selfScore      → gap halo ring        at selfScore radius; gap vs soma = miscalibration
 *   maturity       → myelin segments      density + thickness scale with maturity
 *   milestones     → nodes of Ranvier     one dot per milestone along axon
 *   edges (out)    → axon terminals       teal dot at soma edge per downstream target (output side)
 *   edge direction → gradient             teal at source (axon) → blue at target (dendrite)
 *   clusterId/lobe → spatial region       d3 cluster force + lobe hull blobs
 *
 * Lenses (primary radio — controls dominant channel):
 *   score · recency · gap · cluster
 * Secondary toggles:
 *   dendrites · myelin · nucleus
 *
 * Interactions:
 *   searchHit      → smooth zoom + highlight node
 *   fireTrigger    → pulse animation that propagates along outgoing edges
 */

import { useRef, useEffect, useCallback, useMemo } from 'react';
import ForceGraph2D from 'react-force-graph-2d';
import { tokens as tok, rgba, scoreColor } from './tokens';

// ── Data-contract types ───────────────────────────────────────────────────────

export interface BrainInput {
  date: string;
  source: string;
  weight: number;
}

export interface BrainCluster {
  id: string;
  label: string;
  lobe: string;
}

export interface BrainNodeDatum {
  id: string;
  label: string;
  clusterId: string;
  score: number;
  subScores: { depth: number; relevance: number; context: number };
  selfScore: number;
  inputs: BrainInput[];
  lastUpdated: string;
  maturity: number;
  milestones: number;
  type?: string;
  /** ComeUnity: only a demonstrated skill is filled. 'untested' draws a hollow ring, 'untouched' a faint dashed outline. */
  state?: 'demonstrated' | 'untested' | 'untouched';
  x?: number; y?: number; vx?: number; vy?: number; fx?: number; fy?: number;
}

export interface BrainLinkDatum {
  source: string | BrainNodeDatum;
  target: string | BrainNodeDatum;
  /** `related`/`contains` are emitted by the relatedness engine. */
  type: 'dependency' | 'semantic' | 'manual' | 'related' | 'contains';
  weight: number;
  /** 1 − R, the force layout's target link length. */
  distance?: number;
  channels?: { link_graph: number; concept_overlap: number; semantic: number };
  /** '' | 'core-cluster' | 'habit-link' | 'blind-spot'. */
  diagnostic?: string;
  coverage?: number;
}

/**
 * Lens model (Phase 3c). The PRIMARY encoding is invariant and NOT a lens:
 *   soma size = score, always. Nothing toggles it.
 * Everything else is an independent boolean lens layered on top:
 *   recency (opacity/glow fade by the decay clock) · gap (self-score halo) ·
 *   cluster (lobe hulls + ambient glow) · dendrites · myelin · nucleus.
 * Chrome (BrainView lens bar) reskin is Phase 3b's job; this file owns the MODEL.
 */
export interface BrainLenses {
  recency: boolean;
  gap: boolean;
  cluster: boolean;
  dendrites: boolean;
  myelin: boolean;
  nucleus: boolean;
  labels: 'auto' | 'always' | 'off';
}

/** Per-node recall state from GET /api/recall/summary — the one staleness clock (Phase 2). */
export interface RecallState {
  lastRecallScore: number | null;
  effectiveRecall: number | null;
  monthsDecayed: number;
  untested: boolean;
}

/** Full skill-universe.json shape — exported for mock/typing */
export interface BrainUniverse {
  generatedAt: string;
  clusters: BrainCluster[];
  nodes: BrainNodeDatum[];
  edges: BrainLinkDatum[];
}

interface Props {
  clusters: BrainCluster[];
  nodes: BrainNodeDatum[];
  links: BrainLinkDatum[];
  selectedId: string | null;
  onSelectNode: (id: string | null) => void;
  lenses: BrainLenses;
  width: number;
  height: number;
  /** Zoom + highlight this node slug when non-null */
  searchHit: string | null;
  /** Increment to trigger a fire animation starting at fireNodeId (random high-scorer if omitted) */
  fireTrigger: number;
  fireNodeId?: string;
  /** Per-node recall state keyed by node LABEL (from /api/recall/summary). Drives the recency lens. */
  recall?: Map<string, RecallState>;
  /** Ordered neuron LABELS forming a reasoning pathway. When set, those somas light up,
   *  the connecting links pulse in sequence, and all other neurons dim. Empty = normal render. */
  pathway?: string[];
}

// ── Visual constants ──────────────────────────────────────────────────────────

// Cluster hues, dendrite/terminal, glow & halo all live in tokens.glyph (the 3c seam) — 3c
// restyles the canvas by editing VALUES there, never here. Rendering LOGIC stays in this file.
const CLUSTER_COLORS: Record<string, string> = tok.glyph.cluster;

// ── Sagittal brain silhouette (Phase 3c) ──────────────────────────────────────
// The force layout is constrained inside a side-view (sagittal) brain outline, clusters
// pinned to anatomical lobe regions. Coordinate frame: +x = front (facing right), +y = down.
// Lobe centres sit where their lobe lives in the silhouette so clusters read as folded tissue.
const LOBE_CENTERS: Record<string, { x: number; y: number }> = {
  'parietal':        { x:   15, y: -155 }, // top-back  (Finance & Quant)
  'frontal':         { x:  190, y:  -80 }, // front-upper (Operations)
  'prefrontal':      { x:  220, y:   60 }, // front-lower / forehead (Strategy & Sustainability)
  'temporal':        { x:  115, y:  150 }, // bottom-front lobe (Economics)
  'basal_ganglia':   { x:   85, y:    5 }, // deep centre-front (Organization)
  'corpus_callosum': { x:  -35, y:  -25 }, // deep centre (Meta & Leverage)
  'occipital':       { x: -230, y:  -25 }, // back pole (Marketing & Consumer)
  'cerebellum':      { x: -205, y:  150 }, // back-bottom (meta overflow; unused by current data)
  'cortex':          { x:    0, y:  -40 }, // fallback
};

// Closed anchor polygon of the silhouette (clockwise). A smooth curve is traced through the
// midpoints with these as control points, giving an organic brain blob: frontal bulge (right),
// temporal lobe (bottom-front), brain-stem notch (bottom-centre), cerebellum + occipital (back).
const BRAIN_OUTLINE: Array<[number, number]> = [
  [-250, -150], [-120, -235], [ 60, -258], [ 210, -205],
  [ 320,  -95], [ 335,   30], [ 268,  120], [ 175,  188],
  [  92,  170], [  70,  268], [   8,  292], [ -70,  250],
  [-190,  235], [-292,  150], [-340,   20], [-320,  -70],
];
const BRAIN_CENTER = { x: 0, y: -15 };
// Containment polygon: the outline pulled 8% toward centre so nodes settle inside the drawn edge.
const CONTAIN_POLY: Array<[number, number]> = BRAIN_OUTLINE.map(
  ([x, y]) => [x + (BRAIN_CENTER.x - x) * 0.08, y + (BRAIN_CENTER.y - y) * 0.08],
);

/** Ray-cast point-in-polygon test. */
function insidePoly(px: number, py: number, poly: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}

/** Trace a smooth closed curve through the midpoints of `pts` (anchors as control points). */
function traceSmoothClosed(ctx: CanvasRenderingContext2D, pts: Array<[number, number]>): void {
  const n = pts.length;
  const mid = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const start = mid(pts[n - 1], pts[0]);
  ctx.moveTo(start[0], start[1]);
  for (let i = 0; i < n; i++) {
    const m = mid(pts[i], pts[(i + 1) % n]);
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]);
  }
  ctx.closePath();
}

const CLUSTER_STRENGTH = 0.26;
const LINK_DISTANCE = 170;
const LINK_STRENGTH = 0.04;
const CONTAIN_STRENGTH = 0.12; // gentle inward pull for nodes that drift outside the silhouette
const EDGE_INWARD = 0.16;      // edge control point bows this fraction toward BRAIN_CENTER (folded tissue)
const BUNDLE_N = 6;
// Anatomical colors: dendrites (input side) = blue, axon terminals (output side) = teal
const DENDRITE_COLOR = tok.glyph.dendrite.stroke;   // blue  — input side
const TERMINAL_COLOR = tok.glyph.axonTerminal.color; // teal  — output side

// ── Helpers ───────────────────────────────────────────────────────────────────

function somaR(score: number): number {
  return 8 + (score / 10) * 32; // [8, 40]
}

function selfR(selfScore: number): number {
  return 8 + (selfScore / 10) * 32;
}

// rgba() now lives in tokens.ts (imported above) so alpha compositing stays token-based.

// Documented fallback: file-date exponential, kept ONLY for untested notes (no recall clock yet).
function fileRecencyFactor(lastUpdated: string): number {
  const days = (Date.now() - new Date(lastUpdated).getTime()) / 86_400_000;
  return Math.exp(-days / tok.glyph.recency.fileFallbackDays);
}

/**
 * Freshness for the recency lens, on the ONE decay clock the review queue uses.
 * Returns { alpha, fresh01, untested } where fresh01∈[0,1] drives the earned glow.
 *   tested  → fade by monthsDecayed: full at 0mo, floor at ≥staleMonths.
 *   untested→ quiet floor (untestedAlpha), fresh01 forced low (no earned glow), gently nudged
 *             by file age so a brand-new untested note isn't identical to an ancient one.
 */
function freshness(n: BrainNodeDatum, recall: RecallState | undefined): { alpha: number; fresh01: number; untested: boolean } {
  const R = tok.glyph.recency;
  if (!recall || recall.untested) {
    const f = fileRecencyFactor(n.lastUpdated);
    return { alpha: R.untestedAlpha, fresh01: f * 0.28, untested: true };
  }
  const t = Math.min(1, Math.max(0, recall.monthsDecayed / R.staleMonths)); // 0 fresh → 1 stale
  const alpha = R.freshAlpha + (R.floorAlpha - R.freshAlpha) * t;
  return { alpha, fresh01: 1 - t, untested: false };
}

function nucleusColor(ss: { depth: number; relevance: number; context: number }): string {
  const w = Math.min(ss.depth, ss.relevance, ss.context);
  if (w >= 8) return tok.accent.successAlt;
  if (w >= 6) return tok.accent.success;
  if (w >= 4) return tok.accent.warn;
  return tok.accent.danger;
}

interface BundledInput { weight: number; count: number; }

function bundleInputs(inputs: BrainInput[]): BundledInput[] {
  if (inputs.length <= BUNDLE_N) return inputs.map(i => ({ weight: i.weight, count: 1 }));
  const groups: BundledInput[] = Array.from({ length: BUNDLE_N }, () => ({ weight: 0, count: 0 }));
  for (let i = 0; i < inputs.length; i++) {
    const g = i % BUNDLE_N;
    groups[g].weight += inputs[i].weight;
    groups[g].count++;
  }
  return groups.map(g => ({ weight: Math.min(2, g.weight), count: g.count }));
}

function resolvedId(node: string | BrainNodeDatum): string {
  return typeof node === 'object' && node !== null ? node.id : (node as string);
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function BrainCanvas({
  clusters, nodes, links, selectedId, onSelectNode, lenses,
  width, height, searchHit, fireTrigger, fireNodeId, pathway, recall,
}: Props) {
  const fgRef      = useRef<any>(null);
  const nodesRef   = useRef(nodes);
  nodesRef.current = nodes;
  const linksRef   = useRef<BrainLinkDatum[]>(links);
  linksRef.current = links;
  // Recall map read from a ref so the draw loop sees the latest without re-registering callbacks.
  const recallRef  = useRef<Map<string, RecallState> | undefined>(recall);
  recallRef.current = recall;

  // ── Fire animation state (refs to avoid re-render) ───────────────────────
  /** nodeId → start timestamp */
  const firingRef   = useRef<Map<string, number>>(new Map());
  /** "srcId→tgtId" → start timestamp */
  const pulsesRef   = useRef<Map<string, number>>(new Map());
  const animAlive   = useRef(false);
  const rafRef      = useRef<number | null>(null);

  // ── Pathway state (Solve view reasoning chain) ────────────────────────────
  const pathwayIds = useMemo(() => {
    if (!pathway || pathway.length === 0) return [] as string[];
    const byLabel = new Map(nodes.map(n => [n.label, n.id]));
    const ids: string[] = [];
    for (const label of pathway) {
      const id = byLabel.get(label);
      if (id && !ids.includes(id)) ids.push(id);
    }
    return ids;
  }, [pathway, nodes]);
  const pathwayIdsRef    = useRef<string[]>(pathwayIds);
  pathwayIdsRef.current  = pathwayIds;
  const pathwaySetRef    = useRef<Set<string>>(new Set(pathwayIds));
  pathwaySetRef.current  = new Set(pathwayIds);
  const pathwayActiveRef = useRef(pathwayIds.length > 0);
  pathwayActiveRef.current = pathwayIds.length > 0;
  /** connector index → pulse start timestamp */
  const pathPulseRef     = useRef<Map<number, number>>(new Map());
  const pathwayAnimStart = useRef(0);

  const clusterLobeMap = useMemo(
    () => new Map(clusters.map(c => [c.id, c.lobe])),
    [clusters],
  );

  const graphData = useMemo(() => ({ nodes, links }), [nodes, links]);

  // Respect the OS reduced-motion setting — when set, firing/pulse animation is suppressed
  // (static highlights still render, so a pathway is still readable, just not animated).
  const reducedMotion = useRef<boolean>(
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false,
  );

  // ── Animation loop (runs only while fire is active) ───────────────────────
  const startAnimLoop = useCallback(() => {
    if (animAlive.current || reducedMotion.current) return;
    animAlive.current = true;
    const tick = () => {
      const fg = fgRef.current;
      if (!fg) { animAlive.current = false; return; }
      const now = Date.now();
      for (const [id, t] of firingRef.current) if (now - t > 950) firingRef.current.delete(id);
      for (const [k, t] of pulsesRef.current)  if (now - t > 750) pulsesRef.current.delete(k);
      for (const [k, t] of pathPulseRef.current) if (now - t > 900) pathPulseRef.current.delete(k);
      try { fg.refresh?.(); } catch { /* ok */ }
      const pathwayIntro = pathwayAnimStart.current > 0 && now - pathwayAnimStart.current < 3500;
      if (firingRef.current.size > 0 || pulsesRef.current.size > 0 || pathPulseRef.current.size > 0 || pathwayIntro) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        animAlive.current = false;
        rafRef.current = null;
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  // ── Cleanup on unmount ────────────────────────────────────────────────────
  useEffect(() => () => {
    if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
  }, []);

  // ── Forces ────────────────────────────────────────────────────────────────
  useEffect(() => {
    const fg = fgRef.current;
    if (!fg) return;
    const t = setTimeout(() => {
      fg.d3Force('cluster', (alpha: number) => {
        for (const n of nodesRef.current) {
          if (n.x == null || n.y == null) continue;
          const lobe = clusterLobeMap.get(n.clusterId) ?? 'cortex';
          const c = LOBE_CENTERS[lobe] ?? LOBE_CENTERS['cortex'];
          const k = alpha * CLUSTER_STRENGTH;
          n.vx = (n.vx ?? 0) + (c.x - n.x) * k;
          n.vy = (n.vy ?? 0) + (c.y - n.y) * k;
        }
      });
      // Silhouette containment — nodes that drift outside the brain outline are pulled back toward
      // its centre, so the whole mass reads as a folded sagittal brain rather than a free cloud.
      fg.d3Force('contain', (alpha: number) => {
        for (const n of nodesRef.current) {
          if (n.x == null || n.y == null || n.fx != null) continue;
          if (insidePoly(n.x, n.y, CONTAIN_POLY)) continue;
          const k = alpha * CONTAIN_STRENGTH;
          n.vx = (n.vx ?? 0) + (BRAIN_CENTER.x - n.x) * k;
          n.vy = (n.vy ?? 0) + (BRAIN_CENTER.y - n.y) * k;
        }
      });
      const ch = fg.d3Force('charge');
      if (ch) ch.strength(-550);
      const lk = fg.d3Force('link');
      // Weak links: with a handful of skills the regions, not the links, should set the layout.
      if (lk) lk.distance(LINK_DISTANCE).strength(LINK_STRENGTH);
      fg.d3ReheatSimulation?.();
    }, 80);
    return () => clearTimeout(t);
  }, [graphData, clusterLobeMap]);

  // ── Fit on first load ─────────────────────────────────────────────────────
  // Frame the fixed brain SILHOUETTE (not the node bounding box) so the whole sagittal outline
  // is always visible with margin — node-box fit would zoom past the silhouette edges.
  useEffect(() => {
    if (nodes.length === 0 || width === 0 || height === 0) return;
    const t = setTimeout(() => {
      const fg = fgRef.current;
      if (!fg) return;
      const spanX = 760, spanY = 610; // silhouette bbox + margin, in graph units
      const z = Math.min(width / spanX, height / spanY);
      fg.centerAt?.(BRAIN_CENTER.x, BRAIN_CENTER.y, 800);
      fg.zoom?.(z, 800);
    }, 600);
    return () => clearTimeout(t);
  }, [nodes.length, width, height]);

  // ── Search hit → zoom + select ────────────────────────────────────────────
  useEffect(() => {
    if (!searchHit) return;
    const fg = fgRef.current;
    if (!fg) return;
    const n = nodesRef.current.find(n => n.id === searchHit);
    if (!n || n.x == null || n.y == null) return;
    fg.centerAt?.(n.x, n.y, 450);
    fg.zoom?.(3.0, 450);
    onSelectNode(searchHit);
  }, [searchHit, onSelectNode]);

  // ── Fire trigger ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (fireTrigger === 0 || reducedMotion.current) return; // no motion when reduced-motion is set
    const candidates = nodesRef.current.filter(n => n.x != null && n.y != null);
    if (candidates.length === 0) return;

    let startNode: BrainNodeDatum;
    if (fireNodeId) {
      startNode = candidates.find(n => n.id === fireNodeId)
        ?? [...candidates].sort((a, b) => b.score - a.score)[0];
    } else {
      const top = [...candidates].sort((a, b) => b.score - a.score).slice(0, 5);
      startNode = top[Math.floor(Math.random() * top.length)];
    }

    const now = Date.now();
    firingRef.current.set(startNode.id, now);

    const outEdges = linksRef.current.filter(l => resolvedId(l.source) === startNode.id);
    for (const edge of outEdges) {
      const tgtId = resolvedId(edge.target);
      const key = `${startNode.id}→${tgtId}`;
      setTimeout(() => {
        pulsesRef.current.set(key, Date.now());
        // Cascade fire to target after pulse completes
        setTimeout(() => {
          const tgt = nodesRef.current.find(n => n.id === tgtId);
          if (tgt) firingRef.current.set(tgtId, Date.now());
        }, 750);
      }, 200);
    }

    startAnimLoop();
  }, [fireTrigger, fireNodeId, startAnimLoop]);

  // ── Pathway light-up: stagger soma fires + traveling connector pulses ─────
  useEffect(() => {
    if (pathwayIds.length === 0) { pathwayAnimStart.current = 0; return; }
    const now = Date.now();
    pathwayAnimStart.current = now;
    const timers: ReturnType<typeof setTimeout>[] = [];
    pathwayIds.forEach((id, i) => {
      timers.push(setTimeout(() => { firingRef.current.set(id, Date.now()); startAnimLoop(); }, i * 240));
    });
    for (let i = 0; i < pathwayIds.length - 1; i++) {
      timers.push(setTimeout(() => { pathPulseRef.current.set(i, Date.now()); startAnimLoop(); }, i * 240 + 120));
    }
    startAnimLoop();
    // Frame the pathway nodes
    const fit = setTimeout(() => {
      const fg = fgRef.current;
      const pts = pathwayIds.map(id => nodesRef.current.find(n => n.id === id)).filter(Boolean) as BrainNodeDatum[];
      if (fg && pts.length) {
        const cx = pts.reduce((s, n) => s + (n.x ?? 0), 0) / pts.length;
        const cy = pts.reduce((s, n) => s + (n.y ?? 0), 0) / pts.length;
        fg.centerAt?.(cx, cy, 600);
      }
    }, 300);
    return () => { timers.forEach(clearTimeout); clearTimeout(fit); };
  }, [pathwayIds, startAnimLoop]);

  const handleNodeClick  = useCallback((n: BrainNodeDatum) => {
    onSelectNode(n.id === selectedId ? null : n.id);
  }, [selectedId, onSelectNode]);

  const handleBgClick = useCallback(() => onSelectNode(null), [onSelectNode]);

  // ── Cluster hull (pre-render) ─────────────────────────────────────────────
  const onRenderFramePre = useCallback((ctx: CanvasRenderingContext2D, globalScale: number) => {
    // Sagittal brain silhouette — drawn first, behind hulls and neurons. Soft tissue fill +
    // outline in neutral tokens so it frames the mass without competing with the glyph colours.
    {
      ctx.save();
      ctx.beginPath();
      traceSmoothClosed(ctx, BRAIN_OUTLINE);
      const g = ctx.createRadialGradient(BRAIN_CENTER.x, BRAIN_CENTER.y, 40, BRAIN_CENTER.x, BRAIN_CENTER.y, 380);
      g.addColorStop(0, rgba(tok.text.muted, 0.075));
      g.addColorStop(1, rgba(tok.text.muted, 0.02));
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = rgba(tok.text.muted, 0.34);
      ctx.lineWidth = 1.7 / globalScale;
      ctx.stroke();
      ctx.restore();
    }

    // Cluster hulls + labels are the CLUSTER lens — off by default; nothing drawn when off.
    if (!lenses.cluster) return;
    const opacity = 0.20;

    const byCluster = new Map<string, BrainNodeDatum[]>();
    for (const n of nodesRef.current) {
      if (n.x == null || n.y == null) continue;
      if (!byCluster.has(n.clusterId)) byCluster.set(n.clusterId, []);
      byCluster.get(n.clusterId)!.push(n);
    }
    for (const [cid, cnodes] of byCluster) {
      if (!cnodes.length) continue;
      const color = CLUSTER_COLORS[cid] ?? tok.text.muted;
      const cx = cnodes.reduce((s, n) => s + n.x!, 0) / cnodes.length;
      const cy = cnodes.reduce((s, n) => s + n.y!, 0) / cnodes.length;
      const spread = Math.max(40, Math.sqrt(
        cnodes.reduce((s, n) => s + (n.x! - cx) ** 2 + (n.y! - cy) ** 2, 0) / cnodes.length,
      ));
      ctx.beginPath();
      ctx.ellipse(cx, cy, spread + 48, spread + 36, 0, 0, 2 * Math.PI);
      ctx.fillStyle = rgba(color, opacity);
      ctx.fill();
      ctx.strokeStyle = rgba(color, opacity * 2.5);
      ctx.lineWidth = 1 / globalScale;
      ctx.stroke();

      const cluster = clusters.find(c => c.id === cid);
      const nameAlpha = Math.max(0, (0.6 - globalScale) / 0.6);
      if (nameAlpha > 0.04 && cluster) {
        ctx.font = `700 ${14 / globalScale}px ${tok.type.mono}`;
        ctx.textAlign = 'center';
        ctx.fillStyle = rgba(color, nameAlpha * 0.9);
        ctx.fillText(cluster.label, cx, cy - spread - 36 - 8 / globalScale);
        ctx.font = `${9 / globalScale}px ${tok.type.mono}`;
        ctx.fillStyle = rgba(color, nameAlpha * 0.55);
        ctx.fillText(cluster.lobe, cx, cy - spread - 36 + 10 / globalScale);
      }
    }
  }, [clusters, lenses.cluster]);

  // ── Link (axon) drawing ───────────────────────────────────────────────────
  const linkCanvasObject = useCallback((link: any, ctx: CanvasRenderingContext2D, globalScale: number) => {
    const s = link.source as BrainNodeDatum;
    const t = link.target as BrainNodeDatum;
    if (s.x == null || s.y == null || t.x == null || t.y == null) return;

    const bold  = link.weight > 0.7;
    const alpha = bold ? 0.50 : 0.32;
    const lw    = (bold ? 1.6 : 0.8) / globalScale;

    // Bezier midpoint — bowed toward the brain centroid so axons arc inward like folded tissue,
    // with a small perpendicular offset retained to separate reciprocal edges.
    const dx = t.x - s.x, dy = t.y - s.y;
    const len = Math.sqrt(dx * dx + dy * dy) + 1e-6;
    const midx = (s.x + t.x) / 2, midy = (s.y + t.y) / 2;
    const mx = midx + (BRAIN_CENTER.x - midx) * EDGE_INWARD - (dy / len) * len * 0.05;
    const my = midy + (BRAIN_CENTER.y - midy) * EDGE_INWARD + (dx / len) * len * 0.05;

    // Myelin sheath: density + thickness scale with maturity
    const avgMat = ((s.maturity ?? 0) + (t.maturity ?? 0)) / 2;
    if (lenses.myelin && avgMat > 0.25) {
      const segLen = 8 / globalScale;
      const gapLen = Math.max(1.5, 10 * (1 - avgMat)) / globalScale;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.quadraticCurveTo(mx, my, t.x, t.y);
      // Myelin uses the gradient color scheme as well
      const mGrad = ctx.createLinearGradient(s.x, s.y, t.x, t.y);
      mGrad.addColorStop(0, rgba(TERMINAL_COLOR, alpha * 0.45));
      mGrad.addColorStop(1, rgba(DENDRITE_COLOR, alpha * 0.45));
      ctx.strokeStyle = mGrad;
      ctx.lineWidth = (0.7 + avgMat * 2.0) / globalScale;
      ctx.setLineDash([segLen, gapLen]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Axon core: gradient teal (source/axon side) → blue (target/dendrite side)
    // Manual edges keep their distinctive green dashed style
    if (link.type === 'manual') {
      ctx.setLineDash([5 / globalScale, 3 / globalScale]);
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.quadraticCurveTo(mx, my, t.x, t.y);
      ctx.strokeStyle = rgba(tok.accent.successAlt, alpha);
      ctx.lineWidth = lw;
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      const grad = ctx.createLinearGradient(s.x, s.y, t.x, t.y);
      grad.addColorStop(0, rgba(TERMINAL_COLOR, alpha)); // teal at source (axon)
      grad.addColorStop(1, rgba(DENDRITE_COLOR, alpha)); // blue at target (dendrite)
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.quadraticCurveTo(mx, my, t.x, t.y);
      ctx.strokeStyle = grad;
      ctx.lineWidth = lw;
      ctx.stroke();
    }

    // Arrowhead on dependency edges
    if (link.type === 'dependency') {
      const sz = 5.5 / globalScale;
      const angle = Math.atan2(t.y - my, t.x - mx);
      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(-sz, -sz * 0.42);
      ctx.lineTo(0, 0);
      ctx.lineTo(-sz,  sz * 0.42);
      ctx.strokeStyle = rgba(DENDRITE_COLOR, alpha * 0.9); // blue arrow at target
      ctx.lineWidth = lw;
      ctx.stroke();
      ctx.restore();
    }

    // Nodes of Ranvier
    const rCount = Math.min(s.milestones ?? 0, 5);
    if (rCount > 0 && avgMat > 0.35) {
      for (let i = 1; i <= rCount; i++) {
        const tp = i / (rCount + 1);
        const bx = (1 - tp) ** 2 * s.x + 2 * (1 - tp) * tp * mx + tp ** 2 * t.x;
        const by = (1 - tp) ** 2 * s.y + 2 * (1 - tp) * tp * my + tp ** 2 * t.y;
        // Color interpolated along the gradient (teal → blue)
        const ranvierColor = tp < 0.5 ? TERMINAL_COLOR : DENDRITE_COLOR;
        ctx.beginPath();
        ctx.arc(bx, by, 1.8 / globalScale, 0, 2 * Math.PI);
        ctx.fillStyle = rgba(ranvierColor, 0.80);
        ctx.fill();
      }
    }

    // Fire propagation pulse dot
    const edgeKey = `${resolvedId(link.source)}→${resolvedId(link.target)}`;
    const pulseStart = pulsesRef.current.get(edgeKey);
    if (pulseStart !== undefined) {
      const elapsed = Date.now() - pulseStart;
      if (elapsed < 750) {
        const tp = elapsed / 750;
        const bx = (1 - tp) ** 2 * s.x + 2 * (1 - tp) * tp * mx + tp ** 2 * t.x;
        const by = (1 - tp) ** 2 * s.y + 2 * (1 - tp) * tp * my + tp ** 2 * t.y;
        const pa = Math.sin(Math.PI * tp);
        ctx.beginPath();
        ctx.arc(bx, by, 5.5 / globalScale, 0, 2 * Math.PI);
        ctx.fillStyle = rgba(tok.accent.warnBright, pa * 0.88);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(bx, by, 9 / globalScale, 0, 2 * Math.PI);
        ctx.fillStyle = rgba(tok.accent.warnBright, pa * 0.28);
        ctx.fill();
      }
    }
  }, [lenses.myelin]);

  // ── Neuron (soma + anatomy) ───────────────────────────────────────────────
  const nodeCanvasObject = useCallback((node: any, ctx: CanvasRenderingContext2D, globalScale: number) => {
    const n    = node as BrainNodeDatum;
    const x    = n.x ?? 0;
    const y    = n.y ?? 0;
    const r    = somaR(n.score);
    const sr   = selfR(n.selfScore);
    const color      = CLUSTER_COLORS[n.clusterId] ?? tok.text.muted; // cluster lens (glow/hulls) only
    const isGhost    = n.type === 'ghost';
    const isSelected = n.id === selectedId;
    const inPath     = pathwayActiveRef.current ? pathwaySetRef.current.has(n.id) : true;
    const fr         = freshness(n, recallRef.current?.get(n.label));

    // PRIMARY (invariant): fill = score ramp; SIZE = score (r above). No lens changes either.
    const somaFill = scoreColor(n.score);
    // Opacity: recency lens fades somas by the decay clock; off → near-solid.
    let somaAlpha = lenses.recency ? fr.alpha : 0.9;
    if (isGhost) somaAlpha *= 0.35;
    if (!inPath) somaAlpha *= 0.16; // dim neurons outside a lit pathway

    // 1. Cluster ambient glow (cluster lens) — in the node's cluster hue, texture behind the soma.
    if (lenses.cluster && inPath) {
      const gr = r * 3.0;
      const g = ctx.createRadialGradient(x, y, r * 0.5, x, y, gr);
      g.addColorStop(0, rgba(color, 0.26));
      g.addColorStop(1, rgba(color, 0));
      ctx.beginPath();
      ctx.arc(x, y, gr, 0, 2 * Math.PI);
      ctx.fillStyle = g;
      ctx.fill();
    }

    // 2. Recency EARNED glow — brightness comes from freshness of the MIND (fresh01), not the file.
    //    Untested notes earn almost none (fr.fresh01 forced low); they get a quiet ring instead (below).
    if (lenses.recency && !fr.untested) {
      const recAlpha = fr.fresh01 * 0.42;
      if (recAlpha > 0.02) {
        const glowR = r * 2.3;
        const g = ctx.createRadialGradient(x, y, r * 0.4, x, y, glowR);
        g.addColorStop(0, rgba(tok.glyph.somaGlow.color, recAlpha));
        g.addColorStop(1, rgba(tok.glyph.somaGlow.color, 0));
        ctx.beginPath();
        ctx.arc(x, y, glowR, 0, 2 * Math.PI);
        ctx.fillStyle = g;
        ctx.fill();
      }
    }

    // 3. Dendrite stubs — BLUE (input side), drawn before soma covers root
    if (lenses.dendrites && globalScale > 0.35 && inPath) {
      const bundles = bundleInputs(n.inputs ?? []);
      const baseLen = r * 1.15;
      // Degree-based quieting: a busy neuron's individual strands go fainter/shorter so it reads
      // as texture, not a hairball. Alpha falls from 0.44 (few inputs) toward 0.26 (many).
      const strandAlpha = Math.max(0.26, 0.46 - bundles.length * 0.032);
      for (let i = 0; i < bundles.length; i++) {
        const angle = (i / bundles.length) * 2 * Math.PI - Math.PI / 2;
        const { weight, count } = bundles[i];
        const w = Math.min(1, weight);
        const len = baseLen * (0.5 + w * 0.5);
        const thick = count > 1 ? Math.sqrt(count) : 1;
        const sx  = x + Math.cos(angle) * r;
        const sy  = y + Math.sin(angle) * r;
        const ex  = x + Math.cos(angle) * (r + len);
        const ey  = y + Math.sin(angle) * (r + len);
        const cpx = x + Math.cos(angle + 0.32) * (r + len * 0.55);
        const cpy = y + Math.sin(angle + 0.32) * (r + len * 0.55);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(cpx, cpy, ex, ey);
        ctx.strokeStyle = rgba(DENDRITE_COLOR, strandAlpha);
        ctx.lineWidth = (0.45 + w * 0.65) * thick / globalScale;
        ctx.stroke();
        // Branch tips on bundled stubs
        if (count > 1 && globalScale > 0.5) {
          const bl = 4 / globalScale;
          for (let b = 0; b < Math.min(count, 3); b++) {
            const ba = angle + (b - 1) * 0.28;
            ctx.beginPath();
            ctx.moveTo(ex, ey);
            ctx.lineTo(ex + Math.cos(ba) * bl, ey + Math.sin(ba) * bl);
            ctx.strokeStyle = rgba(DENDRITE_COLOR, strandAlpha * 0.8);
            ctx.lineWidth = 0.45 / globalScale;
            ctx.stroke();
          }
        }
        ctx.beginPath();
        ctx.arc(ex, ey, (0.9 * thick) / globalScale, 0, 2 * Math.PI);
        ctx.fillStyle = rgba(DENDRITE_COLOR, strandAlpha + 0.08);
        ctx.fill();
      }
    }

    // 4. Self-score gap ring (at selfScore radius) — GAP lens only. The gap between documented
    //    score and self-assessment is miscalibration; the ring sits at the self-score radius.
    if (lenses.gap && inPath) {
      const gap = n.score - n.selfScore;
      if (Math.abs(gap) > 0.6) {
        const ringColor = gap > 0 ? tok.accent.success : tok.accent.warn;
        const a = Math.min(0.92, 0.3 + Math.abs(gap) * 0.09);
        ctx.beginPath();
        ctx.arc(x, y, sr, 0, 2 * Math.PI);
        ctx.strokeStyle = rgba(ringColor, a);
        ctx.lineWidth   = 2.0 / globalScale;
        ctx.stroke();
      }
    }

    // 4b. Untested quiet ring — the recency lens marks never-tested notes with a dashed muted ring,
    //     so "never tested" reads differently from "tested and fading" (which fades its fill).
    if (lenses.recency && fr.untested && !isGhost && inPath && globalScale > 0.4) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, r + 3 / globalScale, 0, 2 * Math.PI);
      ctx.strokeStyle = rgba(tok.text.muted, 0.5);
      ctx.lineWidth = 1 / globalScale;
      ctx.setLineDash([3 / globalScale, 3 / globalScale]);
      ctx.stroke();
      ctx.restore();
    }

    // 5. Selection ring — the neuron "halo", coloured by the accent.primary seam (glyph.halo).
    //    Editing tokens.accent.primary re-colours both chrome panels AND this glyph.
    if (isSelected) {
      ctx.beginPath();
      ctx.arc(x, y, r + 5 / globalScale, 0, 2 * Math.PI);
      ctx.strokeStyle = rgba(tok.glyph.halo.color, 0.92);
      ctx.lineWidth   = tok.glyph.halo.width / globalScale;
      ctx.stroke();
    }

    // 5b. Pathway highlight ring (amber) for lit neurons
    if (pathwayActiveRef.current && inPath) {
      ctx.beginPath();
      ctx.arc(x, y, r + 3.5 / globalScale, 0, 2 * Math.PI);
      ctx.strokeStyle = rgba(tok.accent.warnBright, 0.9);
      ctx.lineWidth   = 2.2 / globalScale;
      ctx.stroke();
    }

    // 6. Fire animation — filled flash + expanding pulse rings. The flash makes a firing neuron
    //    unmissable even in a single still frame (the snapshot harness captures one).
    {
      const fireStart = firingRef.current.get(n.id);
      if (fireStart !== undefined) {
        const elapsed = Date.now() - fireStart;
        if (elapsed < 950) {
          const tp = elapsed / 950;
          // Soft filled flash halo around the firing soma (fades as the pulse travels out)
          const flashR = r * (1.6 + tp * 1.2);
          const fg = ctx.createRadialGradient(x, y, r * 0.6, x, y, flashR);
          fg.addColorStop(0, rgba(tok.accent.warnBright, (1 - tp) * 0.55));
          fg.addColorStop(1, rgba(tok.accent.warnBright, 0));
          ctx.beginPath();
          ctx.arc(x, y, flashR, 0, 2 * Math.PI);
          ctx.fillStyle = fg;
          ctx.fill();
          // First ring
          ctx.beginPath();
          ctx.arc(x, y, r + tp * r * 2.8, 0, 2 * Math.PI);
          ctx.strokeStyle = rgba(tok.accent.warnBright, (1 - tp) * 0.9);
          ctx.lineWidth   = (3.4 * (1 - tp)) / globalScale;
          ctx.stroke();
          // Second ring (offset in phase)
          if (tp > 0.28) {
            const tp2 = (tp - 0.28) / 0.72;
            ctx.beginPath();
            ctx.arc(x, y, r + tp2 * r * 2.8, 0, 2 * Math.PI);
            ctx.strokeStyle = rgba(tok.accent.orangeLight, (1 - tp2) * 0.55);
            ctx.lineWidth   = (2.0 * (1 - tp2)) / globalScale;
            ctx.stroke();
          }
        }
      }
    }

    // ComeUnity: a skill that was never tested has no mastery to show, so it gets no fill.
    const hollow = n.state === 'untested' || n.state === 'untouched';
    if (hollow) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      if (n.state === 'untested') {
        ctx.strokeStyle = rgba(tok.accent.warnBright, inPath ? 0.9 : 0.2);
        ctx.lineWidth = 2.4 / globalScale;
      } else {
        ctx.strokeStyle = rgba(tok.text.muted, inPath ? 0.55 : 0.15);
        ctx.lineWidth = 1 / globalScale;
        ctx.setLineDash([3 / globalScale, 3 / globalScale]);
      }
      ctx.stroke();
      ctx.restore();
    } else {
      // 7. Soma body
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.fillStyle = rgba(somaFill, somaAlpha);
      ctx.fill();

      // 8. Soma rim
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.strokeStyle = rgba(color, isGhost ? 0.32 : 0.60);
      ctx.lineWidth   = 0.7 / globalScale;
      ctx.stroke();

      // 9. Nucleus (weakest sub-score color)
      if (lenses.nucleus && n.subScores) {
        const nucR = r * 0.30;
        ctx.beginPath();
        ctx.arc(x, y, nucR, 0, 2 * Math.PI);
        ctx.fillStyle = rgba(nucleusColor(n.subScores), 0.80);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x, y, nucR, 0, 2 * Math.PI);
        ctx.strokeStyle = rgba(tok.text.white, 0.16);
        ctx.lineWidth   = 0.5 / globalScale;
        ctx.stroke();
      }

      // 10. Specular highlight
      ctx.beginPath();
      ctx.arc(x - r * 0.28, y - r * 0.32, r * 0.28, 0, 2 * Math.PI);
      ctx.fillStyle = rgba(tok.text.white, 0.09);
      ctx.fill();
    }

    // 11. Axon terminals — TEAL (output side), one dot per outgoing edge
    if (globalScale > 0.28 && inPath) {
      const out = linksRef.current
        .filter(l => resolvedId(l.source) === n.id)
        .slice(0, 8);
      for (const edge of out) {
        const tgt = edge.target as BrainNodeDatum;
        if (typeof tgt !== 'object' || tgt == null || tgt.x == null || tgt.y == null) continue;
        const ex = tgt.x - x, ey = tgt.y - y;
        const dist = Math.sqrt(ex * ex + ey * ey) + 1e-6;
        const tx = x + (ex / dist) * (r + 2 / globalScale);
        const ty = y + (ey / dist) * (r + 2 / globalScale);
        ctx.beginPath();
        ctx.arc(tx, ty, 2.5 / globalScale, 0, 2 * Math.PI);
        ctx.fillStyle = rgba(TERMINAL_COLOR, 0.72); // teal — output side
        ctx.fill();
      }
    }

    // 12. Label — pathway mode forces labels on lit neurons, hides the rest
    const showLabel = pathwayActiveRef.current
      ? inPath
      : (lenses.labels === 'always' || (lenses.labels === 'auto' && globalScale > 0.85));
    if (showLabel) {
      const fs = Math.max(3.5, 9 / globalScale);
      ctx.font      = `${fs}px ${tok.type.mono}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = rgba(tok.text.primary, 0.86);
      const lbl = n.label.length > 22 ? n.label.slice(0, 20) + '…' : n.label;
      ctx.fillText(lbl, x, y + r + 6 / globalScale);
    }
  }, [selectedId, lenses]);

  // ── Pathway connectors (drawn above nodes) ────────────────────────────────
  const onRenderFramePost = useCallback((ctx: CanvasRenderingContext2D, globalScale: number) => {
    const ids = pathwayIdsRef.current;
    if (ids.length < 2) return;
    const byId = new Map(nodesRef.current.map(n => [n.id, n]));
    for (let i = 0; i < ids.length - 1; i++) {
      const a = byId.get(ids[i]);
      const b = byId.get(ids[i + 1]);
      if (!a || !b || a.x == null || a.y == null || b.x == null || b.y == null) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const len = Math.sqrt(dx * dx + dy * dy) + 1e-6;
      const mx = (a.x + b.x) / 2 - (dy / len) * len * 0.10;
      const my = (a.y + b.y) / 2 + (dx / len) * len * 0.10;

      // Static amber dashed connector
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(mx, my, b.x, b.y);
      ctx.strokeStyle = rgba(tok.accent.warnBright, 0.55);
      ctx.lineWidth = 2.2 / globalScale;
      ctx.setLineDash([6 / globalScale, 5 / globalScale]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Traveling pulse along the connector during the intro animation
      const ps = pathPulseRef.current.get(i);
      if (ps !== undefined) {
        const el = Date.now() - ps;
        if (el < 900) {
          const tp = el / 900;
          const bx = (1 - tp) ** 2 * a.x + 2 * (1 - tp) * tp * mx + tp ** 2 * b.x;
          const by = (1 - tp) ** 2 * a.y + 2 * (1 - tp) * tp * my + tp ** 2 * b.y;
          const pa = Math.sin(Math.PI * tp);
          ctx.beginPath();
          ctx.arc(bx, by, 6 / globalScale, 0, 2 * Math.PI);
          ctx.fillStyle = rgba(tok.accent.warnPale, pa * 0.95);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(bx, by, 11 / globalScale, 0, 2 * Math.PI);
          ctx.fillStyle = rgba(tok.accent.warnBright, pa * 0.30);
          ctx.fill();
        }
      }
    }
  }, []);

  // Hit area = soma + margin
  const nodePointerAreaPaint = useCallback((node: any, color: string, ctx: CanvasRenderingContext2D, globalScale: number) => {
    const n = node as BrainNodeDatum;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(n.x ?? 0, n.y ?? 0, somaR(n.score) + 6 / globalScale, 0, 2 * Math.PI);
    ctx.fill();
  }, []);

  if (width === 0 || height === 0) return null;

  return (
    <ForceGraph2D
      ref={fgRef}
      graphData={graphData}
      width={width}
      height={height}
      backgroundColor={tok.bg.app}
      nodeId="id"
      linkSource="source"
      linkTarget="target"
      nodeCanvasObject={nodeCanvasObject}
      nodeCanvasObjectMode={() => 'replace'}
      nodePointerAreaPaint={nodePointerAreaPaint}
      linkCanvasObject={linkCanvasObject}
      linkCanvasObjectMode={() => 'replace'}
      onRenderFramePre={onRenderFramePre}
      onRenderFramePost={onRenderFramePost}
      onNodeClick={handleNodeClick as any}
      onBackgroundClick={handleBgClick}
      nodeLabel={(n: any) => (n as BrainNodeDatum).label}
      cooldownTicks={180}
      enableZoomInteraction
      enablePanInteraction
      enableNodeDrag
    />
  );
}
