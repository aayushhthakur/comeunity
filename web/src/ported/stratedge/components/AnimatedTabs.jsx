import { useId, useRef } from 'react';
import { LayoutGroup, motion, useReducedMotion } from 'framer-motion';

/**
 * AnimatedTabs — a segmented control whose selected background physically
 * travels (and stretches) between options on a spring.
 *
 * Shared motion token. Gryphon uses the identical values so the two apps read
 * as one system. For a damped, no-overshoot feel: { bounce: 0, duration: 0.18 }.
 */
export const TAB_SPRING = { type: 'spring', bounce: 0.2, duration: 0.3 };

const SIZES = {
  sm: { h: 26, px: 10, font: 11,   gap: 6, radius: 6, icon: 12 },
  md: { h: 32, px: 14, font: 12.5, gap: 7, radius: 8, icon: 14 },
};

function alpha(hex, a) {
  const h = String(hex).replace('#', '');
  const v = h.length === 3 ? h.split('').map((x) => x + x).join('') : h;
  const n = parseInt(v, 16);
  if (Number.isNaN(n)) return `rgba(31,193,161,${a})`;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/**
 * @param {{id: string, label: string, icon?: any, color?: string}[]} items
 * @param {string} value            currently selected id
 * @param {(id: string) => void} onChange
 * @param {string} [accent]         fallback accent when an item has no colour
 * @param {'sm'|'md'} [size]
 * @param {string} [ariaLabel]
 * @param {object} [style]          merged onto the container
 */
export default function AnimatedTabs({
  items = [],
  value,
  onChange,
  accent = '#1FC1A1',
  size = 'md',
  ariaLabel = 'Section switcher',
  style,
}) {
  const reduce = useReducedMotion();
  const s = SIZES[size] || SIZES.md;
  const uid = useId();
  const listRef = useRef(null);

  const idx = Math.max(0, items.findIndex((i) => i.id === value));

  const onKeyDown = (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    let next = idx;
    if (e.key === 'ArrowRight') next = (idx + 1) % items.length;
    if (e.key === 'ArrowLeft') next = (idx - 1 + items.length) % items.length;
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = items.length - 1;
    onChange?.(items[next].id);
    listRef.current?.querySelectorAll('[role="tab"]')[next]?.focus();
  };

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        gap: 2,
        padding: 3,
        borderRadius: s.radius + 4,
        background: 'rgba(255,255,255,0.03)',
        border: '1px solid rgba(255,255,255,0.07)',
        maxWidth: '100%',
        overflowX: 'auto',
        ...style,
      }}
    >
      <LayoutGroup id={uid}>
        {items.map((it, i) => {
          const active = it.id === value;
          const c = it.color || accent;
          const Icon = it.icon;
          return (
            <button
              key={it.id}
              role="tab"
              type="button"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              onClick={() => onChange?.(it.id)}
              style={{
                position: 'relative',
                height: s.h,
                padding: `0 ${s.px}px`,
                border: 0,
                background: 'none',
                cursor: 'pointer',
                borderRadius: s.radius,
                fontFamily: 'inherit',
                fontSize: s.font,
                fontWeight: 600,
                whiteSpace: 'nowrap',
                color: active ? c : 'rgba(226,232,240,0.5)',
                transition: 'color 160ms ease',
                flex: 'none',
              }}
            >
              {active && (
                <motion.span
                  layoutId={`tabpill-${uid}`}
                  aria-hidden="true"
                  transition={reduce ? { duration: 0 } : TAB_SPRING}
                  style={{
                    position: 'absolute',
                    inset: 0,
                    borderRadius: s.radius,
                    background: alpha(c, 0.15),
                    border: `1px solid ${alpha(c, 0.4)}`,
                    boxShadow: `0 0 18px ${alpha(c, 0.16)}`,
                  }}
                />
              )}
              <span
                style={{
                  position: 'relative',
                  zIndex: 1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: s.gap,
                }}
              >
                {Icon ? <Icon size={s.icon} /> : null}
                {it.label}
              </span>
            </button>
          );
        })}
      </LayoutGroup>
    </div>
  );
}
