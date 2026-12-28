import { useState } from 'react';
import { X } from 'lucide-react';
import { config } from '@comeunity/shared';

const { maxAreas, maxChars } = config.professor.expertise;
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

// A professor's areas of expertise: pick from the skills ComeUnity covers, or write others.
export default function ExpertisePicker({ suggestions, value, onChange }: { suggestions: string[]; value: string[]; onChange: (areas: string[]) => void }) {
  const [own, setOwn] = useState('');
  const full = value.length >= maxAreas;
  const toggle = (area: string) => {
    if (value.some(v => same(v, area))) onChange(value.filter(v => !same(v, area)));
    else if (!full) onChange([...value, area]);
  };
  const add = () => {
    const area = own.replace(/\s+/g, ' ').trim();
    if (!area || full) return;
    // Typing a suggestion's name picks that suggestion.
    if (!value.some(v => same(v, area))) onChange([...value, suggestions.find(s => same(s, area)) ?? area]);
    setOwn('');
  };
  const written = value.filter(v => !suggestions.some(s => same(s, v)));

  return (
    <fieldset className="space-y-sm">
      <legend className="text-base text-ink-secondary">Subject expertise</legend>
      <div className="flex flex-wrap gap-xs">
        {suggestions.map(s => {
          const on = value.some(v => same(v, s));
          return (
            <button key={s} type="button" aria-pressed={on} disabled={full && !on} onClick={() => toggle(s)}
              className={`rounded-md border px-sm py-xs text-sm disabled:opacity-40 ${on ? 'border-teal text-teal' : 'border-default text-ink-secondary hover:text-ink-primary'}`}>
              {s}
            </button>
          );
        })}
        {written.map(area => (
          <button key={area} type="button" onClick={() => toggle(area)} aria-label={`Remove ${area}`}
            className="inline-flex max-w-full items-center gap-xs rounded-md border border-teal px-sm py-xs text-left text-sm text-teal">
            <span className="min-w-0 break-words">{area}</span><X size={12} className="shrink-0" />
          </button>
        ))}
      </div>
      <div className="flex gap-sm">
        <input value={own} onChange={e => setOwn(e.target.value)} maxLength={maxChars} disabled={full} aria-label="Another area of expertise"
          // Enter adds the area instead of sending the form around it.
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
          placeholder="Another area, such as Supply chain"
          className="block w-full min-w-0 rounded-md border border-default bg-surface px-md py-sm text-md outline-none placeholder:text-ink-quaternary focus:border-teal disabled:opacity-40" />
        <button type="button" onClick={add} disabled={!own.trim() || full}
          className="rounded-md border border-default px-md py-sm text-base text-ink-secondary hover:text-ink-primary disabled:opacity-40">Add</button>
      </div>
      <p className="text-sm text-ink-tertiary">{full ? `That is the most you can list (${maxAreas}).` : 'Students see this when they choose professors.'}</p>
    </fieldset>
  );
}
