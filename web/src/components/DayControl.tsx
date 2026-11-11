import { useCallback, useEffect, useState } from 'react';
import { FastForward } from 'lucide-react';

interface Clock { day: string; dayOffset: number; retestsDue: { cardId: number; title: string }[]; set?: { questions: number } }

// The demo clock. Moving it forward a day makes re-tests fall due and builds the
// next daily set, so the adjust stage can be shown without waiting a real day.
export default function DayControl({ refreshKey, onAdvance }: { refreshKey: number; onAdvance: () => void }) {
  const [clock, setClock] = useState<Clock | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  const load = useCallback(() => {
    fetch('/api/clock').then(r => r.json()).then(setClock).catch(() => setClock(null));
  }, []);
  useEffect(load, [load, refreshKey]);

  const advance = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/clock/advance', { method: 'POST' });
      if (!res.ok) throw new Error();
      const next: Clock = await res.json();
      setClock(next);
      const due = next.retestsDue.length;
      setNote(`New set of ${next.set?.questions ?? 0} built. ${due === 0 ? 'No re-tests due.' : `${due} re-test${due === 1 ? '' : 's'} due: ${next.retestsDue.map(r => r.title).join('; ')}.`}`);
      onAdvance();
    } catch {
      setNote('The day could not be moved.');
    } finally {
      setBusy(false);
    }
  };

  if (!clock) return null;
  return (
    <div className="ml-auto flex flex-wrap items-center gap-md">
      {note && <span role="status" className="text-sm text-ink-secondary">{note}</span>}
      <span className="font-mono text-xs text-ink-tertiary">
        {clock.day}{clock.dayOffset > 0 && ` · simulated day +${clock.dayOffset}`}
      </span>
      <button onClick={advance} disabled={busy}
        className="flex items-center gap-xs rounded-md border border-subtle px-md py-xs text-sm hover:border-teal hover:text-teal disabled:opacity-40">
        <FastForward size={12} /> Simulate next day
      </button>
    </div>
  );
}
