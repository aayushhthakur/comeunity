import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';

/**
 * BorderTrail — a comet of light that runs around the inside of a container's
 * border while work is in flight.
 *
 * The parent MUST have `position: relative` and its own `borderRadius`; the
 * trail inherits the radius so it hugs whatever shape it is dropped into.
 *
 *   <div style={{ position: 'relative', borderRadius: 12, ... }}>
 *     <BorderTrail active={loading} radius={12} />
 *     ...
 *   </div>
 *
 * Mechanism: an `offset-path` rect drives a soft radial blob around the edge,
 * and a two-layer mask clips it to the 1px border ring so nothing bleeds into
 * the card interior.
 */

function alpha(hex, a) {
  const h = String(hex).replace('#', '');
  const v = h.length === 3 ? h.split('').map((x) => x + x).join('') : h;
  const n = parseInt(v, 16);
  if (Number.isNaN(n)) return `rgba(31,193,161,${a})`;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

const MASK = 'linear-gradient(transparent, transparent), linear-gradient(#000, #000)';

export default function BorderTrail({
  active = true,
  size = 90,
  color = '#1FC1A1',
  duration = 3.2,
  repeat = Infinity,
  radius = 12,
  onAnimationComplete,
}) {
  const reduce = useReducedMotion();

  return (
    <AnimatePresence>
      {active && (
        <motion.div
          key="trail"
          aria-hidden="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
          style={{
            pointerEvents: 'none',
            position: 'absolute',
            inset: 0,
            borderRadius: 'inherit',
            border: '1px solid transparent',
            maskClip: 'padding-box, border-box',
            maskComposite: 'intersect',
            maskImage: MASK,
            WebkitMaskClip: 'padding-box, border-box',
            WebkitMaskComposite: 'source-in',
            WebkitMaskImage: MASK,
          }}
        >
          {/* Reduced motion: a steady ring rather than a travelling comet. */}
          {reduce ? (
            <div style={{ position: 'absolute', inset: 0, boxShadow: `inset 0 0 0 1px ${alpha(color, 0.55)}` }} />
          ) : (
            <motion.div
              style={{
                position: 'absolute',
                width: size,
                aspectRatio: '1',
                offsetPath: `rect(0 auto auto 0 round ${radius}px)`,
                // Radial rather than linear: the blob translates around the path without
                // rotating, so a directional gradient would flip its head and tail on the
                // vertical edges. A tight, bright core reads as a comet once the mask has
                // cut it down to the 1px ring.
                background: `radial-gradient(circle, ${alpha(color, 1)} 0%, ${alpha(color, 0.9)} 22%, ${alpha(color, 0.25)} 48%, ${alpha(color, 0)} 68%)`,
                filter: `drop-shadow(0 0 6px ${alpha(color, 0.8)})`,
              }}
              animate={{ offsetDistance: ['0%', '100%'] }}
              transition={{ repeat, duration, ease: 'linear' }}
              onAnimationComplete={onAnimationComplete}
            />
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
