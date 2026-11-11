import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowDown, ArrowRight, BookOpen, Clock, Flame, GraduationCap, Play } from 'lucide-react';
import { config } from '@comeunity/shared';

// Pitch landing page. Dark and cinematic on purpose, so it ignores the app's light/dark tokens.
// Every number on it comes from config or the seed, not from marketing copy.

const INK = '#F4F3EF';
const DIM = 'rgba(244,243,239,0.55)';
const FAINT = 'rgba(244,243,239,0.28)';
const TEAL = '#00D4AA';

type NodeState = 'mastered' | 'learning' | 'hollow' | 'untouched';

// Mirrors server/seed/skills.json and edges.json; states mirror the seeded demo student.
const SKILLS: { id: string; name: string; state: NodeState }[] = [
  { id: 'market-entry', name: 'Market entry', state: 'mastered' },
  { id: 'pricing', name: 'Pricing', state: 'mastered' },
  { id: 'profitability', name: 'Profitability', state: 'learning' },
  { id: 'competitive-dynamics', name: 'Competitive dynamics', state: 'learning' },
  { id: 'growth', name: 'Growth strategy', state: 'hollow' },
  { id: 'market-sizing', name: 'Market sizing', state: 'learning' },
  { id: 'operations', name: 'Operations', state: 'learning' },
  { id: 'mna', name: 'M&A', state: 'untouched' },
  { id: 'fit', name: 'Fit & behavioural', state: 'untouched' },
];
const EDGES: [string, string][] = [
  ['market-entry', 'pricing'], ['pricing', 'competitive-dynamics'], ['market-entry', 'competitive-dynamics'],
  ['profitability', 'pricing'], ['profitability', 'operations'], ['mna', 'growth'], ['mna', 'market-sizing'],
  ['growth', 'market-entry'], ['growth', 'market-sizing'], ['market-entry', 'market-sizing'], ['mna', 'profitability'],
];

function Constellation() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Fibonacci sphere gives an even spread of skill nodes.
    const nodes = SKILLS.map((s, i) => {
      const y = 1 - (i / (SKILLS.length - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      const phi = i * Math.PI * (3 - Math.sqrt(5));
      return { ...s, x: Math.cos(phi) * r, y: y * 0.8, z: Math.sin(phi) * r };
    });
    const index = new Map(nodes.map((n, i) => [n.id, i]));
    const links = EDGES.map(([a, b]) => [index.get(a)!, index.get(b)!] as const);
    const dust = Array.from({ length: 260 }, () => ({
      x: Math.random() * 2 - 1, y: Math.random() * 2 - 1, z: Math.random(), tw: Math.random() * Math.PI * 2,
    }));
    const pulses = links.map(() => ({ t: Math.random(), speed: 0.0015 + Math.random() * 0.002 }));

    let w = 0, h = 0, raf = 0;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const frame = (time: number) => {
      const angle = reduced ? 0.6 : time * 0.00008;
      const tilt = 0.32;
      const scale = Math.min(w, h) * (w < 640 ? 0.36 : 0.32);
      const cx = w * (w < 640 ? 0.5 : 0.66), cy = h * (w < 640 ? 0.3 : 0.5);

      ctx.clearRect(0, 0, w, h);
      for (const d of dust) {
        const a = 0.15 + 0.35 * d.z * (reduced ? 1 : 0.6 + 0.4 * Math.sin(time * 0.001 + d.tw));
        ctx.fillStyle = `rgba(244,243,239,${a})`;
        ctx.fillRect((d.x * 0.5 + 0.5) * w, (d.y * 0.5 + 0.5) * h, d.z * 1.4, d.z * 1.4);
      }

      const proj = nodes.map(n => {
        const x1 = n.x * Math.cos(angle) - n.z * Math.sin(angle);
        const z1 = n.x * Math.sin(angle) + n.z * Math.cos(angle);
        const y1 = n.y * Math.cos(tilt) - z1 * Math.sin(tilt);
        const z2 = n.y * Math.sin(tilt) + z1 * Math.cos(tilt);
        const p = 2.6 / (2.6 + z2);
        return { sx: cx + x1 * scale * p, sy: cy + y1 * scale * p, depth: (1 - z2) / 2, p };
      });

      links.forEach(([a, b], i) => {
        const A = proj[a], B = proj[b];
        const depth = (A.depth + B.depth) / 2;
        ctx.strokeStyle = `rgba(0,212,170,${0.08 + depth * 0.22})`;
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(A.sx, A.sy); ctx.lineTo(B.sx, B.sy); ctx.stroke();
        const pulse = pulses[i];
        if (!reduced) pulse.t = (pulse.t + pulse.speed) % 1;
        const px = A.sx + (B.sx - A.sx) * pulse.t, py = A.sy + (B.sy - A.sy) * pulse.t;
        const g = ctx.createRadialGradient(px, py, 0, px, py, 6);
        g.addColorStop(0, `rgba(59,239,203,${0.35 + depth * 0.5})`);
        g.addColorStop(1, 'rgba(59,239,203,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, 6, 0, Math.PI * 2); ctx.fill();
      });

      const order = proj.map((p, i) => i).sort((a, b) => proj[a].depth - proj[b].depth);
      for (const i of order) {
        const n = nodes[i], P = proj[i];
        const r = (w < 640 ? 7 : 10) * P.p;
        const alpha = 0.35 + P.depth * 0.65;
        if (n.state === 'mastered' || n.state === 'learning') {
          const glow = ctx.createRadialGradient(P.sx, P.sy, 0, P.sx, P.sy, r * 4);
          glow.addColorStop(0, `rgba(0,212,170,${(n.state === 'mastered' ? 0.45 : 0.2) * alpha})`);
          glow.addColorStop(1, 'rgba(0,212,170,0)');
          ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(P.sx, P.sy, r * 4, 0, Math.PI * 2); ctx.fill();
        }
        ctx.beginPath(); ctx.arc(P.sx, P.sy, r, 0, Math.PI * 2);
        if (n.state === 'mastered') { ctx.fillStyle = `rgba(59,239,203,${alpha})`; ctx.fill(); }
        else if (n.state === 'learning') {
          ctx.fillStyle = `rgba(0,165,133,${alpha * 0.55})`; ctx.fill();
          ctx.strokeStyle = `rgba(59,239,203,${alpha})`; ctx.lineWidth = 1.5; ctx.stroke();
        } else if (n.state === 'hollow') {
          ctx.strokeStyle = `rgba(244,243,239,${alpha})`; ctx.lineWidth = 1.8; ctx.stroke();
        } else {
          ctx.fillStyle = `rgba(244,243,239,${alpha * 0.18})`; ctx.fill();
        }
        if (w >= 640 && P.depth > 0.45) {
          ctx.font = '12px "DM Sans", system-ui, sans-serif';
          ctx.fillStyle = `rgba(244,243,239,${(P.depth - 0.45) * 1.3})`;
          const flip = P.sx > w - 170;
          ctx.textAlign = flip ? 'right' : 'left';
          ctx.fillText(n.name, flip ? P.sx - r - 8 : P.sx + r + 8, P.sy + 4);
        }
      }
      if (!reduced) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize); };
  }, []);

  return <canvas ref={ref} className="absolute inset-0 h-full w-full" aria-hidden />;
}

function Reveal({ children, delay = 0, className = '' }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 32 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.3 }}
      transition={{ duration: 0.9, delay, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  );
}

function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="mb-5 font-mono text-[11px] uppercase tracking-[0.28em]" style={{ color: TEAL }}>{children}</p>;
}

const STAGES = [
  { name: 'Capture', body: 'One click in the browser extension saves the YouTube video, article or PDF you are studying. Nothing is sent unless you click.' },
  { name: 'Store and tag', body: 'The content is split into passages and tagged against the skills map, each with a relevance score.' },
  { name: 'Match', body: 'Content that lines up with a skill on your plan moves that card to Ready to verify. Reading alone never marks it done.' },
  { name: 'Generate', body: 'Your daily set mixes reviewed core questions, variations grounded in what you captured, and gap questions on skills you have not touched.' },
  { name: 'Evaluate', body: 'Multiple-choice and numeric answers are scored exactly. Open answers are graded against a rubric, with feedback that points back to the source.' },
  { name: 'Update', body: 'Your rating on each skill moves after every answer. A card is done only when you clear the mastery bar.' },
  { name: 'Adjust', body: "Tomorrow's plan and feed shift toward your weakest skills, and spaced re-tests check that what you proved has stuck." },
];

function Loop() {
  const [active, setActive] = useState(0);
  return (
    <section id="loop" className="relative mx-auto grid max-w-6xl gap-10 px-4 py-32 sm:px-8 md:grid-cols-[1fr_1.3fr] md:gap-20">
      <div className="md:sticky md:top-32 md:h-fit">
        <Eyebrow>The loop</Eyebrow>
        <h2 className="font-serif text-5xl leading-[1.05] sm:text-6xl">Seven stages.<br /><span style={{ color: DIM }}>One closed loop.</span></h2>
        <div className="mt-12 hidden h-px w-full md:block" style={{ background: 'rgba(244,243,239,0.12)' }}>
          <motion.div className="h-px" style={{ background: TEAL }} animate={{ width: `${((active + 1) / STAGES.length) * 100}%` }} transition={{ duration: 0.6 }} />
        </div>
      </div>
      <ol>
        {STAGES.map((s, i) => (
          <motion.li
            key={s.name}
            onViewportEnter={() => setActive(i)}
            viewport={{ margin: '-45% 0px -45% 0px' }}
            className="border-t py-10"
            style={{ borderColor: 'rgba(244,243,239,0.1)' }}
            animate={{ opacity: active === i ? 1 : 0.35 }}
            transition={{ duration: 0.5 }}
          >
            <h3 className="text-3xl font-light tracking-tight">{s.name}</h3>
            <p className="mt-3 max-w-md text-[15px] leading-relaxed" style={{ color: DIM }}>{s.body}</p>
          </motion.li>
        ))}
      </ol>
    </section>
  );
}

function Journey() {
  const rows = [
    { label: 'Watched a market entry video', state: 'Ready to verify', width: 34, color: 'rgba(244,243,239,0.35)' },
    { label: `Scored ${config.mastery.minAverageScore * 100}%+, including a difficulty ${config.mastery.hardDifficulty} question`, state: 'Done', width: 72, color: TEAL },
    { label: `Passed re-tests at ${config.retest.intervalsDays.join(', ')} days`, state: 'Still done', width: 100, color: '#3BEFCB' },
  ];
  return (
    <section className="mx-auto max-w-6xl px-4 py-32 sm:px-8">
      <Reveal>
        <h2 className="max-w-3xl font-serif text-5xl leading-[1.05] sm:text-6xl">Watching gets you to the starting line.</h2>
        <p className="mt-6 max-w-xl text-[15px] leading-relaxed" style={{ color: DIM }}>
          Every skill on your plan is a card. Content moves it forward, but only answers you get right can mark it done, and a failed re-test reopens it.
        </p>
      </Reveal>
      <div className="mt-16 space-y-10">
        {rows.map((r, i) => (
          <div key={r.state}>
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-[15px]" style={{ color: DIM }}>{r.label}</span>
              <span className="font-mono text-xs uppercase tracking-[0.2em]" style={{ color: r.color }}>{r.state}</span>
            </div>
            <div className="h-[3px] w-full" style={{ background: 'rgba(244,243,239,0.08)' }}>
              <motion.div
                className="h-full"
                style={{ background: r.color, boxShadow: i > 0 ? `0 0 18px ${r.color}` : undefined }}
                initial={{ width: 0 }}
                whileInView={{ width: `${r.width}%` }}
                viewport={{ once: true, amount: 0.8 }}
                transition={{ duration: 1.4, delay: i * 0.25, ease: [0.16, 1, 0.3, 1] }}
              />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Compare() {
  // Each vanity metric gets a small looping animation of the thing being counted.
  const loop = { repeat: Infinity, ease: 'easeInOut' } as const;
  const theirs: { label: string; icon: ReactNode }[] = [
    { label: 'Videos watched', icon: <motion.span className="inline-flex" animate={{ scale: [1, 1.18, 1], opacity: [0.6, 1, 0.6] }} transition={{ ...loop, duration: 1.6 }}><Play size={20} /></motion.span> },
    { label: 'Minutes streamed', icon: <motion.span className="inline-flex" animate={{ rotate: 360 }} transition={{ repeat: Infinity, ease: 'linear', duration: 4 }}><Clock size={20} /></motion.span> },
    { label: 'Pages read', icon: <motion.span className="inline-flex" animate={{ rotateY: [0, 180, 360] }} transition={{ ...loop, duration: 2.4 }}><BookOpen size={20} /></motion.span> },
    { label: 'Daily streaks', icon: <motion.span className="inline-flex" animate={{ scaleY: [1, 1.2, 0.95, 1.1, 1], opacity: [0.7, 1, 0.8, 1, 0.7] }} style={{ originY: 1 }} transition={{ ...loop, duration: 1.2 }}><Flame size={20} /></motion.span> },
    { label: 'Courses completed', icon: <motion.span className="inline-flex" animate={{ rotate: [0, -12, 12, 0], y: [0, -3, 0] }} transition={{ ...loop, duration: 2 }}><GraduationCap size={20} /></motion.span> },
  ];
  const ours = ['Skills demonstrated', 'Hardest difficulty cleared', 'Re-tests passed over 30 days', 'Skills read but never tested', 'Skills you have not touched yet'];
  return (
    <section className="mx-auto max-w-6xl px-4 py-32 sm:px-8">
      <Reveal className="text-center">
        <h2 className="mx-auto max-w-3xl font-serif text-5xl leading-[1.05] sm:text-6xl">Measure what you can do, not what you watched.</h2>
      </Reveal>
      <div className="mt-16 grid gap-px overflow-hidden rounded-2xl md:grid-cols-2" style={{ background: 'rgba(244,243,239,0.1)' }}>
        <div className="bg-black p-8 sm:p-12">
          <p className="font-mono text-xs uppercase tracking-[0.2em]" style={{ color: FAINT }}>What learning apps track</p>
          <ul className="mt-8 space-y-5">
            {theirs.map((t, i) => (
              <Reveal key={t.label} delay={i * 0.06}>
                <li className="flex items-center gap-4 text-2xl font-light" style={{ color: FAINT }}>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center" style={{ color: DIM }} aria-hidden>{t.icon}</span>
                  {t.label}
                </li>
              </Reveal>
            ))}
          </ul>
        </div>
        <div className="p-8 sm:p-12" style={{ background: 'linear-gradient(160deg, rgba(0,212,170,0.12), #000 60%)' }}>
          <p className="font-mono text-xs uppercase tracking-[0.2em]" style={{ color: TEAL }}>What ComeUnity tracks</p>
          <ul className="mt-8 space-y-5">
            {ours.map((t, i) => (
              <Reveal key={t} delay={i * 0.06}><li className="text-2xl font-light">{t}</li></Reveal>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Numbers() {
  const stats = [
    { value: '1 click', label: 'to capture a video, article or PDF' },
    { value: `${config.mastery.minAverageScore * 100}%`, label: 'average score needed to mark a skill done' },
    { value: String(config.retest.intervalsDays.length), label: `spaced re-tests, at ${config.retest.intervalsDays.join(' / ')} days` },
    { value: String(SKILLS.length), label: 'consulting skills in the first map' },
  ];
  return (
    <section className="mx-auto grid max-w-6xl gap-y-16 px-4 py-32 sm:grid-cols-2 sm:px-8 lg:grid-cols-4">
      {stats.map((s, i) => (
        <Reveal key={s.label} delay={i * 0.1} className="border-l pl-6" >
          <div style={{ borderColor: 'rgba(244,243,239,0.12)' }}>
            <p className="text-6xl font-light tracking-tight">{s.value}</p>
            <p className="mt-3 max-w-[14rem] text-[14px] leading-snug" style={{ color: DIM }}>{s.label}</p>
          </div>
        </Reveal>
      ))}
    </section>
  );
}

function Lakes() {
  const lakes = [
    { name: 'Core lake', tag: 'Shared', body: 'Original primers and a reviewed question bank that every student starts from. AI-drafted questions enter it only after a person approves them.' },
    { name: 'Personal lake', tag: 'Yours', body: 'Everything you capture, tagged to your skills. It grounds your questions in the exact passage you studied and grows your share of personal practice.' },
    { name: 'Professor lake', tag: 'Planned', body: 'Course material from your faculty, so practice follows what your class is actually teaching.' },
  ];
  return (
    <section className="mx-auto max-w-6xl px-4 py-32 sm:px-8">
      <Reveal>
        <Eyebrow>Three lakes</Eyebrow>
        <h2 className="max-w-3xl font-serif text-5xl leading-[1.05] sm:text-6xl">What everyone should know, <span style={{ color: DIM }}>plus what you are studying.</span></h2>
      </Reveal>
      <div className="mt-16 grid gap-6 md:grid-cols-3">
        {lakes.map((l, i) => (
          <Reveal key={l.name} delay={i * 0.12}>
            <div className="h-full rounded-2xl border p-8" style={{ borderColor: 'rgba(244,243,239,0.1)', opacity: l.tag === 'Planned' ? 0.6 : 1 }}>
              <span className="font-mono text-[11px] uppercase tracking-[0.2em]" style={{ color: l.tag === 'Planned' ? FAINT : TEAL }}>{l.tag}</span>
              <h3 className="mt-4 text-2xl font-light">{l.name}</h3>
              <p className="mt-4 text-[14px] leading-relaxed" style={{ color: DIM }}>{l.body}</p>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

// Flat layout of the demo student's graph for the graph section.
const SAMPLE_POS: Record<string, [number, number]> = {
  'market-entry': [400, 200], pricing: [560, 120], 'competitive-dynamics': [580, 290],
  profitability: [720, 110], operations: [730, 300], growth: [250, 130],
  'market-sizing': [280, 300], mna: [110, 210], fit: [110, 360],
};

function SampleGraph() {
  return (
    <svg viewBox="0 0 840 420" className="mx-auto mt-16 w-full max-w-4xl" role="img" aria-label="Sample skill graph for one student">
      <defs>
        <radialGradient id="node-glow">
          <stop offset="0%" stopColor={TEAL} stopOpacity="0.45" />
          <stop offset="100%" stopColor={TEAL} stopOpacity="0" />
        </radialGradient>
      </defs>
      {EDGES.map(([a, b], i) => {
        const [x1, y1] = SAMPLE_POS[a], [x2, y2] = SAMPLE_POS[b];
        return (
          <g key={`${a}-${b}`}>
            <motion.line
              x1={x1} y1={y1} x2={x2} y2={y2} stroke={TEAL} strokeOpacity={0.25} strokeWidth={1}
              initial={{ pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true }}
              transition={{ duration: 1.2, delay: 0.4 + i * 0.06 }}
            />
            <circle r="3" fill="#3BEFCB" opacity="0.8">
              <animate attributeName="cx" values={`${x1};${x2}`} dur={`${3 + (i % 4)}s`} repeatCount="indefinite" />
              <animate attributeName="cy" values={`${y1};${y2}`} dur={`${3 + (i % 4)}s`} repeatCount="indefinite" />
            </circle>
          </g>
        );
      })}
      {SKILLS.map((s, i) => {
        const [x, y] = SAMPLE_POS[s.id];
        return (
          <motion.g
            key={s.id}
            initial={{ opacity: 0, scale: 0.4 }} whileInView={{ opacity: 1, scale: 1 }} viewport={{ once: true }}
            transition={{ duration: 0.6, delay: i * 0.08 }}
            style={{ transformOrigin: `${x}px ${y}px` }}
          >
            {(s.state === 'mastered' || s.state === 'learning') && <circle cx={x} cy={y} r={s.state === 'mastered' ? 44 : 30} fill="url(#node-glow)" />}
            {s.state === 'mastered' && <circle cx={x} cy={y} r={15} fill="#3BEFCB" />}
            {s.state === 'learning' && <circle cx={x} cy={y} r={13} fill="rgba(0,165,133,0.5)" stroke="#3BEFCB" strokeWidth={1.5} />}
            {s.state === 'hollow' && <circle cx={x} cy={y} r={13} fill="none" stroke={INK} strokeWidth={2} />}
            {s.state === 'untouched' && <circle cx={x} cy={y} r={11} fill="rgba(244,243,239,0.15)" />}
            <text x={x} y={y + 34} textAnchor="middle" fontSize="13" fill={s.state === 'untouched' ? FAINT : DIM} fontFamily='"DM Sans", system-ui, sans-serif'>{s.name}</text>
          </motion.g>
        );
      })}
    </svg>
  );
}

function GraphLegend() {
  const items = [
    { label: 'Proven', body: 'Rated from your answers.', node: <circle cx="20" cy="20" r="11" fill="#3BEFCB" /> },
    { label: 'Read, not tested', body: 'You studied it. Nobody has checked yet.', node: <circle cx="20" cy="20" r="11" fill="none" stroke={INK} strokeWidth="2" /> },
    { label: 'Blind spot', body: 'No content and no tests.', node: <circle cx="20" cy="20" r="11" fill="rgba(244,243,239,0.15)" /> },
  ];
  return (
    <section className="relative mx-auto max-w-6xl px-4 py-32 sm:px-8">
      <Reveal className="text-center">
        <Eyebrow>Your skill graph</Eyebrow>
        <h2 className="mx-auto max-w-3xl font-serif text-5xl leading-[1.05] sm:text-6xl">See the gap between reading and knowing.</h2>
      </Reveal>
      <SampleGraph />
      <div className="mt-16 grid gap-10 sm:grid-cols-3">
        {items.map((it, i) => (
          <Reveal key={it.label} delay={i * 0.12} className="text-center">
            <svg width="40" height="40" viewBox="0 0 40 40" className="mx-auto" aria-hidden>{it.node}</svg>
            <p className="mt-4 text-xl font-light">{it.label}</p>
            <p className="mt-2 text-[14px]" style={{ color: DIM }}>{it.body}</p>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

export default function Landing() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div className="min-h-screen overflow-x-clip bg-black font-sans antialiased" style={{ color: INK }}>
      <nav
        className="fixed inset-x-0 top-0 z-30 flex items-center justify-between px-4 py-5 transition-colors duration-500 sm:px-8"
        style={{ background: scrolled ? 'rgba(0,0,0,0.7)' : 'transparent', backdropFilter: scrolled ? 'blur(12px)' : undefined }}
      >
        <span className="font-mono text-sm uppercase tracking-[0.35em]">ComeUnity</span>
        <Link to="/" className="text-sm transition-opacity hover:opacity-70" style={{ color: DIM }}>Open the demo</Link>
      </nav>

      <header className="relative flex h-[100svh] min-h-[560px] items-end overflow-hidden">
        <Constellation />
        <div className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(ellipse 80% 60% at 66% 50%, rgba(0,212,170,0.10), transparent 70%)' }} />
        <div className="pointer-events-none absolute inset-0" style={{ background: 'linear-gradient(to right, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.4) 45%, transparent 70%)' }} />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2" style={{ background: 'linear-gradient(to top, #000 15%, transparent)' }} />
        <div className="relative z-10 w-full px-4 pb-20 sm:px-8 sm:pb-28">
          <motion.p
            className="font-mono text-[11px] uppercase tracking-[0.3em]" style={{ color: TEAL }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1.2, delay: 0.3 }}
          >
            An AI study guide
          </motion.p>
          <motion.h1
            className="mt-5 max-w-4xl text-[clamp(2.5rem,7vw,6rem)] font-light leading-[0.98] tracking-[-0.03em]"
            initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1.4, delay: 0.5, ease: [0.16, 1, 0.3, 1] }}
          >
            <span style={{ color: DIM }}>Learning apps track what you consumed.</span><br />
            ComeUnity tracks what you can <span className="font-serif italic" style={{ color: TEAL }}>actually do.</span>
          </motion.h1>
          <motion.div
            className="mt-10 flex flex-wrap gap-3"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1, delay: 1.2 }}
          >
            <Link to="/" className="inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-medium text-black transition-transform hover:scale-[1.03]" style={{ background: INK }}>
              Try the demo <ArrowRight size={16} />
            </Link>
            <a href="#loop" className="inline-flex items-center gap-2 rounded-full border px-6 py-3 text-sm transition-colors hover:bg-white/10" style={{ borderColor: 'rgba(244,243,239,0.3)' }}>
              See how it works <ArrowDown size={16} />
            </a>
          </motion.div>
        </div>
      </header>

      <section className="mx-auto max-w-5xl px-4 py-40 text-center sm:px-8">
        <Reveal>
          <p className="font-serif text-[clamp(2rem,4.5vw,3.75rem)] leading-[1.12]">
            Watching a case interview is not the same as cracking one.
            <span style={{ color: DIM }}> ComeUnity turns what you study into questions, checks your answers, and only counts a skill once you have shown it.</span>
          </p>
        </Reveal>
      </section>

      <Loop />
      <Journey />
      <Compare />
      <Numbers />
      <GraphLegend />
      <Lakes />

      <section className="relative overflow-hidden px-4 py-48 text-center sm:px-8">
        <div className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(ellipse 60% 50% at 50% 100%, rgba(0,212,170,0.18), transparent 70%)' }} />
        <Reveal className="relative">
          <Eyebrow>Starting with consulting placement prep</Eyebrow>
          <h2 className="mx-auto max-w-4xl text-[clamp(2.25rem,6vw,5rem)] font-light leading-[1.02] tracking-[-0.03em]">
            A study guide that knows what you know.
          </h2>
          <p className="mx-auto mt-6 max-w-lg text-[15px]" style={{ color: DIM }}>
            Consulting is the first map. The same loop works for any subject with skills you can test.
          </p>
          <Link to="/" className="mt-10 inline-flex items-center gap-2 rounded-full px-7 py-3.5 text-sm font-medium text-black transition-transform hover:scale-[1.03]" style={{ background: INK }}>
            Try the demo <ArrowRight size={16} />
          </Link>
        </Reveal>
      </section>

      <footer className="flex flex-wrap justify-between gap-4 border-t px-4 py-8 text-xs sm:px-8" style={{ borderColor: 'rgba(244,243,239,0.08)', color: FAINT }}>
        <span className="font-mono uppercase tracking-[0.3em]">ComeUnity</span>
        <span>Demo build. Seed content is AI-drafted and marked for review.</span>
      </footer>
    </div>
  );
}
