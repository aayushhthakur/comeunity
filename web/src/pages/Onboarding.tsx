import { useEffect, useState } from 'react';
import { config } from '@comeunity/shared';

type GoalType = 'course' | 'exam' | 'role';
interface Student { name: string; interests: string[]; goal: { type: GoalType; title: string; skillIds: string[] } | null }
interface Skill { id: string; name: string }
interface Coverage { passages: number; yours: number; skills: { skillId: string; passages: number }[] }

const GOAL_TYPES: { id: GoalType | 'none'; label: string }[] = [
  { id: 'none', label: 'No goal' },
  { id: 'course', label: 'A course' },
  { id: 'exam', label: 'An exam' },
  { id: 'role', label: 'A role' },
];
const GOAL_PLACEHOLDER: Record<GoalType, string> = { course: 'Strategy 101', exam: 'CFA Level 1', role: 'Consulting role' };

function SkillPicker({ skills, selected, onChange, label }: { skills: Skill[]; selected: string[]; onChange: (next: string[]) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-sm">
      {skills.map(skill => {
        const on = selected.includes(skill.id);
        return (
          <button
            key={skill.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? selected.filter(id => id !== skill.id) : [...selected, skill.id])}
            className={`rounded-md border px-md py-xs text-base ${on ? 'border-teal bg-teal text-canvas' : 'border-subtle text-ink-secondary hover:border-teal hover:text-teal'}`}
          >
            {skill.name}
          </button>
        );
      })}
    </div>
  );
}

// `onDone` is passed the first time round, when saving is what lets the student into the app.
export default function OnboardingPage({ onDone }: { onDone?: () => void }) {
  const [skills, setSkills] = useState<Skill[] | null>(null);
  const [name, setName] = useState('');
  const [interests, setInterests] = useState<string[]>([]);
  const [goalType, setGoalType] = useState<GoalType | 'none'>('none');
  const [goalTitle, setGoalTitle] = useState('');
  const [goalSkills, setGoalSkills] = useState<string[]>([]);
  const [coverage, setCoverage] = useState<Coverage | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  const loadMatched = async () => {
    setCoverage(await fetch('/api/student/coverage').then(r => r.json()));
  };

  useEffect(() => {
    Promise.all([
      fetch('/api/student/skills').then(r => r.json()),
      fetch('/api/student').then(r => r.json()) as Promise<Student>,
      loadMatched(),
    ]).then(([map, student]) => {
      setSkills(map.skills);
      setName(student.name);
      setInterests(student.interests);
      setGoalType(student.goal?.type ?? 'none');
      setGoalTitle(student.goal?.title ?? '');
      setGoalSkills(student.goal?.skillIds ?? []);
    }).catch(() => setError('The API is not reachable.'));
  }, []);

  const save = async () => {
    setSaving(true);
    setSaved(false);
    setError('');
    try {
      const goal = goalType === 'none' ? null : { type: goalType, title: goalTitle, skillIds: goalSkills };
      const res = await fetch('/api/student', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ interests, goal }),
      });
      const body = await res.json();
      if (!res.ok) return setError(body.error ?? 'Your choices were not saved.');
      if (onDone) return onDone();
      await loadMatched();
      setSaved(true);
    } catch {
      setError('The API is not reachable.');
    } finally {
      setSaving(false);
    }
  };

  if (!skills) return error ? <p className="text-rose">{error}</p> : <p className="text-ink-tertiary">Loading…</p>;

  const skillName = (id: string) => skills.find(s => s.id === id)?.name ?? id;

  return (
    <section className="space-y-xl">
      <header className="space-y-sm">
        <h1 className="font-serif text-3xl">{onDone ? `Welcome, ${name}. What are you working towards?` : 'What are you working towards?'}</h1>
        <p className="text-md text-ink-secondary">
          {onDone ? 'Pick at least one interest to get started. ' : `Signed in as ${name}. `}
          Your choices decide which content ComeUnity draws on for you{onDone ? ', and you can change them later under Preferences.' : '.'}
        </p>
      </header>

      <div className="space-y-sm">
        <h2 className="text-lg font-semibold">Your interests <span className="text-sm font-normal text-ink-tertiary">required</span></h2>
        <SkillPicker skills={skills} selected={interests} onChange={list => { setInterests(list); setSaved(false); }} label="Your interests" />
      </div>

      <div className="space-y-md">
        <h2 className="text-lg font-semibold">Your goal <span className="text-sm font-normal text-ink-tertiary">optional</span></h2>
        <div role="radiogroup" aria-label="Goal type" className="flex flex-wrap gap-sm">
          {GOAL_TYPES.map(option => (
            <label key={option.id} className={`cursor-pointer rounded-md border px-md py-xs text-base ${goalType === option.id ? 'border-teal text-teal' : 'border-subtle text-ink-secondary'}`}>
              <input type="radio" name="goal-type" className="sr-only" checked={goalType === option.id} onChange={() => { setGoalType(option.id); setSaved(false); }} />
              {option.label}
            </label>
          ))}
        </div>
        {goalType !== 'none' && (
          <div className="space-y-md">
            <label className="block space-y-xs">
              <span className="text-base text-ink-secondary">What is it called?</span>
              <input
                value={goalTitle}
                onChange={e => { setGoalTitle(e.target.value); setSaved(false); }}
                placeholder={GOAL_PLACEHOLDER[goalType]}
                className="block w-full max-w-md rounded-md border border-default bg-surface px-md py-sm text-md outline-none placeholder:text-ink-quaternary focus:border-teal"
              />
            </label>
            <div className="space-y-xs">
              <p className="text-base text-ink-secondary">Which skills does it cover?</p>
              <SkillPicker skills={skills} selected={goalSkills} onChange={list => { setGoalSkills(list); setSaved(false); }} label="Skills your goal covers" />
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-md">
        <button onClick={save} disabled={saving} className="rounded-md bg-teal px-lg py-sm text-md font-semibold text-canvas disabled:opacity-50">
          {saving ? 'Saving…' : onDone ? 'Save and continue' : 'Save'}
        </button>
        {saved && <span role="status" className="text-base text-teal">Saved.</span>}
        {error && <span role="alert" className="text-base text-rose">{error}</span>}
      </div>

      {coverage && (
        <div className="space-y-sm">
          <h2 className="text-sm uppercase tracking-wider text-ink-tertiary">Matched to you now ({coverage.passages} passages, {coverage.yours} from your own notes)</h2>
          {coverage.passages === 0 && <p className="text-ink-tertiary">Nothing matches these choices yet.</p>}
          <ul className="flex flex-wrap gap-x-lg gap-y-xs">
            {coverage.skills.map(s => (
              <li key={s.skillId} className="text-base text-ink-secondary">{skillName(s.skillId)} <span className="font-mono text-xs text-ink-tertiary">{s.passages}</span></li>
            ))}
          </ul>
          <p className="text-sm text-ink-tertiary">The shared material is not listed. It reaches you through answers in Ask{config.features.practice && ' and questions in the Arena'}.</p>
        </div>
      )}
    </section>
  );
}
