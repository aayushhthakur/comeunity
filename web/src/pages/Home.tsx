import { useEffect, useState } from 'react';

type Health = { ok: boolean; llmConfigured: boolean } | null;

export default function HomePage() {
  const [health, setHealth] = useState<Health>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    fetch('/api/health').then(r => r.json()).then(setHealth).catch(() => setError(true));
  }, []);

  return (
    <section className="space-y-lg">
      <h1 className="font-serif text-4xl">Learning apps track what you consumed.</h1>
      <p className="text-lg text-ink-secondary">ComeUnity tracks what you can actually do.</p>
      <div className="rounded-lg border border-subtle bg-surface p-lg font-mono text-sm">
        API: {error ? 'unreachable' : health ? (health.ok ? 'up' : 'down') : 'checking…'}
        {health && ` · LLM key ${health.llmConfigured ? 'configured' : 'not set'}`}
      </div>
    </section>
  );
}
