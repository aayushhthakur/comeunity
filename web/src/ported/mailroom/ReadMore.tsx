import { ArrowRight } from 'lucide-react';

// Adapted from Mailroom (app/src/App.tsx).
export default function ReadMore({ onClick, label = 'Read more' }: { onClick: () => void; label?: string }) {
  return (
    <button onClick={onClick} className="group inline-flex items-center gap-sm font-mono text-xs font-semibold uppercase tracking-wider text-ink-primary hover:text-teal">
      {label}
      <ArrowRight size={14} className="transition-transform group-hover:translate-x-1" />
    </button>
  );
}
