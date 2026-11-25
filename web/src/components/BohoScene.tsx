import { useRef, type ReactNode } from 'react';
import { motion, useReducedMotion, useScroll, useTransform, type MotionValue } from 'framer-motion';
import { config } from '@comeunity/shared';

// The feed's masthead: a Bohemian landscape seen through an arched window, drawn in
// layers that slide at their own speed as the page scrolls (config.feed.parallax), so
// the far hills sink behind the near ones and the fronds rise past them.
// Every layer is a full-size SVG on the same 1200 x 560 canvas, pinned to the bottom,
// so the layers line up at any width.

export const BOHO = {
  paper: '#F4EBDD',
  ink: '#3A2A1F',
  terracotta: '#A6492A',
  ochre: '#D59A3E',
  rose: '#D9A58C',
  sage: '#9AA57E',
  olive: '#5E6B45',
  frond: '#3F4A2E',
};

const W = 1200;
const H = 560;

function Layer({ y, children, className }: { y: MotionValue<string> | undefined; children: ReactNode; className?: string }) {
  return (
    <motion.svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice" aria-hidden
      className={`absolute inset-0 h-full w-full ${className ?? ''}`} style={{ y }}>
      {children}
    </motion.svg>
  );
}

// A palm frond: leaflets along a curved stem, longest near the middle.
function Frond({ from, control, to, leaflets = 16, length = 120, side = 1 }: {
  from: [number, number]; control: [number, number]; to: [number, number]; leaflets?: number; length?: number; side?: 1 | -1;
}) {
  const at = (t: number) => [0, 1].map(k => (1 - t) ** 2 * from[k] + 2 * (1 - t) * t * control[k] + t ** 2 * to[k]);
  const tangent = (t: number) => [0, 1].map(k => 2 * (1 - t) * (control[k] - from[k]) + 2 * t * (to[k] - control[k]));
  const leaves = [];
  for (let i = 1; i <= leaflets; i++) {
    const t = 0.12 + (i / leaflets) * 0.86;
    const [x, y] = at(t);
    const [dx, dy] = tangent(t);
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    const len = length * Math.sin(Math.PI * Math.min(0.95, t + 0.1)) * (1 - t * 0.35);
    for (const s of [-1, 1]) {
      const a = angle + s * 58 * side;
      leaves.push(
        <ellipse key={`${i}${s}`} cx={len / 2} cy={0} rx={len / 2} ry={len / 11}
          transform={`translate(${x} ${y}) rotate(${a})`} />,
      );
    }
  }
  return (
    <g fill={BOHO.frond}>
      <path d={`M${from} Q${control} ${to}`} stroke={BOHO.frond} strokeWidth={5} fill="none" strokeLinecap="round" />
      {leaves}
    </g>
  );
}

// A vine hanging from the top edge, with round leaves alternating down it.
function Vine({ x, drop }: { x: number; drop: number }) {
  const leaves = Array.from({ length: Math.floor(drop / 26) }, (_, i) => {
    const y = 14 + i * 26;
    const s = i % 2 ? 1 : -1;
    return <ellipse key={i} cx={x + s * 11 + Math.sin(i) * 4} cy={y} rx={10} ry={6} transform={`rotate(${s * 30} ${x + s * 11} ${y})`} />;
  });
  return (
    <g fill={BOHO.olive}>
      <path d={`M${x} 0 C ${x + 18} ${drop * 0.3}, ${x - 16} ${drop * 0.65}, ${x + 4} ${drop}`} stroke={BOHO.olive} strokeWidth={2.5} fill="none" />
      {leaves}
    </g>
  );
}

const Cypress = ({ x, base, h }: { x: number; base: number; h: number }) => (
  <path d={`M${x} ${base} C ${x - h * 0.16} ${base - h * 0.45}, ${x - h * 0.05} ${base - h * 0.85}, ${x} ${base - h} C ${x + h * 0.05} ${base - h * 0.85}, ${x + h * 0.16} ${base - h * 0.45}, ${x} ${base} Z`} />
);

const Bird = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <path d={`M${x} ${y} q${6 * s} ${-6 * s} ${12 * s} 0 q${6 * s} ${-6 * s} ${12 * s} 0`} stroke={BOHO.ink} strokeWidth={1.6} fill="none" strokeLinecap="round" />
);

// `band` draws the same landscape as a slim strip with no title, used as a divider
// further down the paper so the layers keep moving as the reader scrolls.
export default function BohoScene({ children, band = false }: { children?: ReactNode; band?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();
  // The masthead moves from the top of the page; a band moves across its whole pass through the screen.
  const { scrollYProgress } = useScroll({ target: ref, offset: band ? ['start end', 'end start'] : ['start start', 'end start'] });
  const depth = config.feed.parallax;
  // Each layer's travel, as a share of the scene's own height.
  const move = (share: number) => `${share * 100}%`;
  const ys = {
    sun: useTransform(scrollYProgress, [0, 1], ['0%', move(depth.sun)]),
    far: useTransform(scrollYProgress, [0, 1], ['0%', move(depth.farHills)]),
    mid: useTransform(scrollYProgress, [0, 1], ['0%', move(depth.midHills)]),
    title: useTransform(scrollYProgress, [0, 1], ['0%', move(depth.masthead)]),
    near: useTransform(scrollYProgress, [0, 1], ['0%', move(depth.nearHills)]),
    front: useTransform(scrollYProgress, [0, 1], ['0%', move(depth.foliage)]),
  };
  const titleFade = useTransform(scrollYProgress, [0, 0.7], [1, 0]);
  const y = (v: MotionValue<string>) => (still ? undefined : v);

  return (
    <div ref={ref}
      className={band ? 'relative h-[120px] overflow-hidden sm:h-[150px]' : 'relative h-[340px] overflow-hidden sm:h-[460px]'}
      // An arched window: the top corners curve in like the arches of the Bohemian style.
      style={{ borderRadius: band ? '6px' : '50% 50% 6px 6px / 34% 34% 6px 6px', background: `linear-gradient(180deg, #F7EEDF 0%, #F3DDC2 55%, #EDC9A6 100%)` }}>
      <Layer y={y(ys.sun)}>
        <circle cx={600} cy={300} r={96} fill={BOHO.ochre} opacity={0.18} />
        <circle cx={600} cy={300} r={70} fill={BOHO.ochre} />
        <Bird x={300} y={150} /><Bird x={340} y={176} s={0.7} /><Bird x={860} y={130} s={0.8} />
      </Layer>
      <Layer y={y(ys.far)}>
        <path fill={BOHO.rose} d="M0 372 C 150 322, 262 296, 384 330 S 604 292, 724 324 S 952 284, 1200 336 L1200 560 L0 560 Z" />
        <path fill="none" stroke={BOHO.terracotta} strokeOpacity={0.25} strokeWidth={1.5} d="M60 380 C 200 350, 300 340, 420 360 M760 350 C 880 330, 990 320, 1130 352" />
      </Layer>
      {children && (
        <div className="absolute inset-x-0 top-[17%] z-[1] px-md sm:top-[20%] sm:px-lg">
          <motion.div style={{ y: y(ys.title), opacity: still ? 1 : titleFade }}>{children}</motion.div>
        </div>
      )}
      <Layer y={y(ys.mid)} className="z-[2]">
        <path fill={BOHO.sage} d="M0 432 C 122 402, 242 384, 362 406 S 562 442, 702 412 S 982 372, 1200 414 L1200 560 L0 560 Z" />
        <g fill={BOHO.olive}>
          <Cypress x={812} base={402} h={92} /><Cypress x={840} base={404} h={70} /><Cypress x={292} base={404} h={78} />
        </g>
        <path fill="none" stroke={BOHO.olive} strokeOpacity={0.35} strokeWidth={1.5} d="M40 452 C 160 430, 260 424, 380 440 M640 446 C 760 424, 880 416, 1000 432" />
      </Layer>
      <Layer y={y(ys.near)} className="z-[3]">
        <path fill={BOHO.olive} d="M0 498 C 200 466, 382 478, 602 494 S 982 466, 1200 488 L1200 560 L0 560 Z" />
      </Layer>
      <Layer y={y(ys.front)} className="z-[4]">
        <Frond from={[-30, 600]} control={[60, 360]} to={[250, 250]} length={130} />
        <Frond from={[-20, 610]} control={[40, 470]} to={[170, 420]} leaflets={11} length={80} />
        <Frond from={[1230, 600]} control={[1140, 380]} to={[960, 290]} length={120} side={-1} />
        <Vine x={1130} drop={150} /><Vine x={1172} drop={220} />
        {/* On a phone the scene is cropped to its middle, so a smaller pair of fronds sits there. */}
        <g className="sm:hidden">
          <Frond from={[330, 600]} control={[360, 470]} to={[470, 400]} leaflets={11} length={70} />
          <Frond from={[870, 600]} control={[840, 470]} to={[730, 410]} leaflets={11} length={66} side={-1} />
        </g>
      </Layer>
    </div>
  );
}

// A story photo that drifts inside its frame as it crosses the screen (config.feed.photoDrift).
export function DriftPhoto({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const share = config.feed.photoDrift * 100;
  const y = useTransform(scrollYProgress, [0, 1], [`${-share}%`, `${share}%`]);
  return (
    <div ref={ref} className={`overflow-hidden ${className ?? ''}`}>
      <motion.img src={src} alt={alt} loading="lazy" style={{ y: still ? 0 : y, scale: still ? 1 : 1 + config.feed.photoDrift * 2 }}
        className="h-full w-full object-cover [filter:sepia(0.22)_saturate(0.9)]" />
    </div>
  );
}

// A small botanical sprig used beside section heads.
export const Sprig = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 48 20" aria-hidden className={className} fill={BOHO.olive}>
    <path d="M2 10 H46" stroke={BOHO.olive} strokeWidth={1.3} />
    {[10, 20, 30].map(x => (
      <g key={x}>
        <ellipse cx={x + 3} cy={6} rx={4.5} ry={2} transform={`rotate(-30 ${x + 3} 6)`} />
        <ellipse cx={x + 3} cy={14} rx={4.5} ry={2} transform={`rotate(30 ${x + 3} 14)`} />
      </g>
    ))}
    <circle cx={42} cy={10} r={2.4} fill={BOHO.terracotta} />
  </svg>
);
