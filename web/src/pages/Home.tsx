import { useEffect, useRef, useState } from 'react';
import { config } from '@comeunity/shared';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ChevronRight, GraduationCap, ShieldCheck, UserRound, type LucideIcon } from 'lucide-react';
import type { SessionUser } from '../auth';

// The first screen on every load: what the community is, then who is coming in.
// Dark and cinematic like the pitch page at /welcome, so it ignores the app's light/dark tokens.

export type Role = SessionUser['role'];

const INK = '#F4F3EF';
const DIM = 'rgba(244,243,239,0.55)';
const FAINT = 'rgba(244,243,239,0.28)';
const LINE = 'rgba(244,243,239,0.14)';
const TEAL = '#1FC1A1';

const PEOPLE = 2400;
const LINKS = 70;

// A globe of people: each point is a member, each arc one thing passed between two of them.
function CommunityGlobe() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Fibonacci sphere gives an even spread of points.
    const people = Array.from({ length: PEOPLE }, (_, i) => {
      const y = 1 - (i / (PEOPLE - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      const phi = i * Math.PI * (3 - Math.sqrt(5));
      return { x: Math.cos(phi) * r, y, z: Math.sin(phi) * r, lit: Math.random() < 0.1, tw: Math.random() * Math.PI * 2 };
    });
    const newLink = () => {
      const a = people[Math.floor(Math.random() * PEOPLE)];
      // Partners are near neighbours, so arcs read as local ties and not a tangle.
      const near = people.filter(p => p !== a && (p.x - a.x) ** 2 + (p.y - a.y) ** 2 + (p.z - a.z) ** 2 < 0.14);
      return { a, b: near[Math.floor(Math.random() * near.length)] ?? people[0], t: 0, speed: 0.004 + Math.random() * 0.006 };
    };
    const links = Array.from({ length: LINKS }, () => ({ ...newLink(), t: Math.random() }));

    let w = 0, h = 0, raf = 0, angle = 0.6;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      // The globe sits low and to the right, cropped by the edges, like a planet seen from orbit.
      const narrow = w < 720;
      const R = narrow ? w * 0.7 : Math.min(w * 0.33, h * 0.62);
      const cx = narrow ? w * 0.62 : w * 0.7;
      const cy = narrow ? h * 0.8 : h * 0.56;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      const tilt = 0.35, ct = Math.cos(tilt), st = Math.sin(tilt);
      const project = (p: { x: number; y: number; z: number }, lift = 1) => {
        const x = (p.x * cos + p.z * sin) * lift, z0 = (-p.x * sin + p.z * cos) * lift, y0 = p.y * lift;
        return { x: cx + x * R, y: cy + (y0 * ct - z0 * st) * R, z: y0 * st + z0 * ct };
      };

      // A thin atmosphere: bright at the limb, gone a little way out.
      const glow = ctx.createRadialGradient(cx, cy, R * 0.6, cx, cy, R * 1.3);
      glow.addColorStop(0, 'rgba(31,193,161,0.02)');
      glow.addColorStop(0.62, 'rgba(31,193,161,0.16)');
      glow.addColorStop(0.66, 'rgba(31,193,161,0.07)');
      glow.addColorStop(1, 'rgba(31,193,161,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(31,193,161,0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.stroke();

      for (const p of people) {
        const q = project(p);
        const front = q.z > 0;
        const twinkle = 0.75 + 0.25 * Math.sin(p.tw + angle * 9);
        ctx.fillStyle = p.lit ? TEAL : INK;
        // Points dim toward the limb, which is what makes the disc read as a sphere.
        ctx.globalAlpha = (front ? (p.lit ? 1 : 0.2 + 0.5 * q.z) : 0.06) * twinkle;
        ctx.beginPath();
        ctx.arc(q.x, q.y, (p.lit ? 2 : 1.1) * (front ? 1 : 0.7), 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.lineWidth = 1;
      for (const link of links) {
        const steps = 18, head = Math.min(1, link.t * 1.4);
        ctx.beginPath();
        let visible = false;
        for (let i = 0; i <= steps * head; i++) {
          const s = i / steps;
          const mid = { x: link.a.x + (link.b.x - link.a.x) * s, y: link.a.y + (link.b.y - link.a.y) * s, z: link.a.z + (link.b.z - link.a.z) * s };
          const len = Math.hypot(mid.x, mid.y, mid.z) || 1;
          // Normalise back onto the sphere and lift the middle, so the tie arcs above the surface.
          const q = project({ x: mid.x / len, y: mid.y / len, z: mid.z / len }, 1 + 0.06 * Math.sin(Math.PI * s));
          if (q.z < 0) continue;
          visible ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y);
          visible = true;
        }
        ctx.strokeStyle = TEAL;
        ctx.globalAlpha = 0.8 * Math.sin(Math.PI * Math.min(1, link.t));
        ctx.stroke();
        link.t += link.speed;
        if (link.t >= 1) Object.assign(link, newLink());
      }
      ctx.globalAlpha = 1;

      angle += 0.0009;
      if (!reduced) raf = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize); };
  }, []);

  return <canvas ref={ref} aria-hidden className="absolute inset-0 h-full w-full" />;
}

const eyebrow = 'text-xs tracking-[0.02em]';
const solid = 'inline-flex items-center gap-3 rounded-[2px] px-5 py-3 text-sm font-medium text-black transition-opacity hover:opacity-85';
const ghost = 'inline-flex items-center gap-3 rounded-[2px] px-5 py-3 text-sm transition-colors hover:bg-white/25';

// The three places an answer is prepared from. One is lit at a time, in turn or on hover.
const SOURCES = [
  { name: 'Core curriculum', line: 'What every candidate should know, reviewed before it reaches anyone' },
  { name: 'Your professor', line: 'Course slides and readings, cited by the professor\'s name' },
  { name: 'Your own notes', line: 'Videos, articles and PDFs you chose to keep, one click at a time' },
];
const RING = [{ cx: 200, cy: 150 }, { cx: 140, cy: 250 }, { cx: 260, cy: 250 }];

function Sources() {
  const [active, setActive] = useState(0);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held) return;
    const timer = setInterval(() => setActive(a => (a + 1) % SOURCES.length), 2600);
    return () => clearInterval(timer);
  }, [held]);

  return (
    <section id="community" className="mx-auto grid max-w-6xl items-center gap-16 px-6 py-32 sm:px-10 md:grid-cols-[1.1fr_1fr]">
      <div>
        <p className={eyebrow} style={{ color: DIM }}>The community</p>
        <h2 className="mt-4 text-[clamp(2.25rem,5vw,3.75rem)] font-light leading-[1.05] tracking-[-0.03em]">One batch.<br />Three kinds of knowing.</h2>
        <ul className="mt-12" onMouseLeave={() => setHeld(false)}>
          {SOURCES.map((s, i) => (
            <li
              key={s.name} onMouseEnter={() => { setActive(i); setHeld(true); }}
              className="grid gap-x-8 gap-y-1 border-t py-5 text-sm transition-opacity duration-500 sm:grid-cols-[9rem_1fr]"
              style={{ borderColor: LINE, opacity: active === i ? 1 : 0.38 }}
            >
              <span>{s.name}</span>
              <span>{s.line}</span>
            </li>
          ))}
        </ul>
      </div>
      <svg viewBox="0 0 400 400" role="img" aria-label="Three overlapping circles: the core curriculum, the professor's material and the student's own notes" className="mx-auto w-full max-w-md">
        {RING.map((c, i) => (
          <circle
            key={i} cx={c.cx} cy={c.cy} r={110} fill={TEAL} stroke={active === i ? TEAL : FAINT} strokeWidth={1}
            fillOpacity={active === i ? 0.16 : 0.02} style={{ transition: 'all 600ms ease' }}
          />
        ))}
        <circle cx={200} cy={217} r={5} fill={INK} />
        <text x={200} y={243} textAnchor="middle" fontSize={11} fill={DIM}>your answer</text>
      </svg>
    </section>
  );
}

const FIGURES = [
  { n: '3', line: 'sources behind every answer, each one named' },
  { n: '9', line: 'skills on one map the whole batch shares' },
  { n: '1', line: 'click to keep something. Nothing is collected in the background' },
];

const ROLES: { role: Role; icon: LucideIcon; name: string; line: string }[] = [
  { role: 'student', icon: UserRound, name: 'Student', line: config.features.practice ? 'Keep what you study, ask questions, and get tested on what you can actually do.' : 'Keep what you study, and ask questions about it.' },
  { role: 'professor', icon: GraduationCap, name: 'Professor', line: 'Add your course material. Your subscribers can read it, and answers cite it under your name.' },
  { role: 'admin', icon: ShieldCheck, name: 'Admin', line: 'Review the core curriculum and the question bank before they reach the batch.' },
];

interface Props {
  // Whoever is still signed in from last time, if anyone.
  user: SessionUser | null;
  onContinue: () => void;
  onChoose: (role: Role) => void;
}

export default function Home({ user, onContinue, onChoose }: Props) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div className="min-h-screen overflow-x-clip bg-black font-sans antialiased" style={{ color: INK }}>
      <nav
        className="fixed inset-x-0 top-0 z-30 flex items-center justify-between px-6 py-5 transition-colors duration-500 sm:px-10"
        style={{ background: scrolled ? 'rgba(0,0,0,0.7)' : 'transparent', backdropFilter: scrolled ? 'blur(12px)' : undefined }}
      >
        <span className="text-sm uppercase tracking-[0.45em]">ComeUnity</span>
        <div className="flex items-center gap-6 text-sm">
          <a href="#community" className="hidden transition-opacity hover:opacity-70 sm:inline" style={{ color: DIM }}>Community</a>
          <a href="#who" className="transition-opacity hover:opacity-70">{user ? 'Switch role' : 'Sign in'}</a>
        </div>
      </nav>

      <header className="relative flex h-[100svh] min-h-[560px] items-center overflow-hidden">
        <CommunityGlobe />
        <div className="pointer-events-none absolute inset-0" style={{ background: 'linear-gradient(to right, rgba(0,0,0,0.9) 0%, rgba(0,0,0,0.45) 42%, transparent 68%)' }} />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5" style={{ background: 'linear-gradient(to top, #000 8%, transparent)' }} />
        <div className="relative z-10 w-full px-6 sm:px-10">
          <motion.h1
            className="text-[clamp(3rem,6vw,4.25rem)] font-light leading-none tracking-[-0.035em]"
            initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1.2, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
          >
            ComeUnity
          </motion.h1>
          <motion.p
            className="mt-5 max-w-sm text-2xl font-light leading-snug tracking-[-0.01em]"
            initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1.2, delay: 0.45, ease: [0.16, 1, 0.3, 1] }}
          >
            Nobody gets placement-ready alone
          </motion.p>
          <motion.div className="mt-9 flex flex-wrap gap-2" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1, delay: 0.9 }}>
            {user
              ? <button type="button" onClick={onContinue} className={solid} style={{ background: INK }}>Continue as {user.name} <ChevronRight size={14} /></button>
              : <a href="#who" className={solid} style={{ background: INK }}>Come in <ChevronRight size={14} /></a>}
            {config.features.practice && <Link to="/welcome" className={ghost} style={{ background: 'rgba(255,255,255,0.15)' }}>How it works <ChevronRight size={14} /></Link>}
          </motion.div>
        </div>
        <p className="absolute bottom-10 left-6 z-10 flex gap-8 text-xs uppercase tracking-[0.4em] sm:left-10" style={{ color: DIM }}>
          <span>Students</span><span>Professors</span><span>Admins</span>
        </p>
      </header>

      <section className="mx-auto max-w-6xl px-6 py-32 sm:px-10">
        <p className="max-w-4xl text-[clamp(1.5rem,3.2vw,2.5rem)] font-light leading-[1.2] tracking-[-0.02em]">
          ComeUnity turns a batch into a study group that never loses its notes: what the professor taught,
          what each student found, and what everyone has to know, <span style={{ color: DIM }}>{config.features.practice ? 'kept in one place and tested, not just read.' : 'kept in one place, ready to ask.'}</span>
        </p>
      </section>

      <Sources />

      <section className="mx-auto grid max-w-6xl gap-y-14 px-6 py-24 sm:grid-cols-3 sm:px-10">
        {FIGURES.map(f => (
          <div key={f.n} className="border-t pr-10 pt-6" style={{ borderColor: LINE }}>
            <p className="text-[clamp(4rem,9vw,7rem)] font-light leading-none tracking-[-0.04em]">{f.n}</p>
            <p className="mt-4 max-w-[16rem] text-sm" style={{ color: DIM }}>{f.line}</p>
          </div>
        ))}
      </section>

      <section id="who" className="mx-auto max-w-6xl scroll-mt-16 px-6 pb-32 pt-24 sm:px-10">
        <p className={eyebrow} style={{ color: DIM }}>Come in</p>
        <h2 className="mt-4 text-[clamp(2.25rem,5vw,3.75rem)] font-light leading-[1.05] tracking-[-0.03em]">Who are you here as?</h2>
        <div className="mt-12 grid gap-px overflow-hidden rounded-[2px] md:grid-cols-3" style={{ background: LINE }}>
          {ROLES.map(({ role, icon: Icon, name, line }) => (
            <button
              key={role} type="button" onClick={() => onChoose(role)}
              className="group flex min-h-[15rem] flex-col items-start bg-black p-8 text-left transition-colors hover:bg-[#0c0f0e] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#1FC1A1]"
            >
              <Icon size={22} strokeWidth={1.25} style={{ color: TEAL }} />
              <span className="mt-8 text-3xl font-light tracking-[-0.02em]">{name}</span>
              <span className="mt-3 text-sm leading-relaxed" style={{ color: DIM }}>{line}</span>
              <span className="mt-auto inline-flex items-center gap-2 pt-8 text-sm opacity-60 transition-opacity group-hover:opacity-100">
                {user?.role === role ? `Continue as ${user.name}` : 'Sign in'} <ChevronRight size={14} />
              </span>
            </button>
          ))}
        </div>
      </section>

      <footer className="flex flex-wrap justify-between gap-4 border-t px-6 py-8 text-xs sm:px-10" style={{ borderColor: LINE, color: FAINT }}>
        <span className="uppercase tracking-[0.45em]">ComeUnity</span>
        <span>A demo on synthetic data.</span>
      </footer>
    </div>
  );
}
