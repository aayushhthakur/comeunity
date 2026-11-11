// Adapted from Mailroom (app/src/App.tsx): the small uppercase label above a story.
export default function Kicker({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <p className={`font-mono text-xs uppercase tracking-[0.2em] text-ink-tertiary ${className}`}>{children}</p>;
}
