import { useEffect, useState } from 'react';

interface SkillRow { skillId: string; name: string; median: number; min: number; max: number; distribution: number[]; ready: number; below: number }
interface Student { userId: number; name: string; synthetic: boolean; average: number; belowCount: number; below: string[]; weakestSkill: string }
interface Batch {
  students: number; synthetic: number; readyScore: number; binWidth: number; atRiskSkills: number; referenceDifficulty: number;
  skills: SkillRow[]; atRisk: Student[];
}

const kicker = 'font-mono text-xs uppercase tracking-wider text-ink-tertiary';
const pct = (x: number) => `${Math.round(x * 100)}%`;

// One column per readiness band. Bands below the ready line are amber.
function Distribution({ skill, batch }: { skill: SkillRow; batch: Batch }) {
  const tallest = Math.max(...skill.distribution, 1);
  return (
    <div className="flex h-10 items-end gap-[2px]" role="img"
      aria-label={`${skill.name}: ${skill.below} of ${batch.students} students below the ready line`}>
      {skill.distribution.map((n, i) => {
        const from = i * batch.binWidth;
        const below = from + batch.binWidth / 2 < batch.readyScore;
        return (
          <div key={i} title={`${pct(from)} to ${pct(from + batch.binWidth)}: ${n} student${n === 1 ? '' : 's'}`}
            className={`w-3 rounded-t-sm ${n === 0 ? 'bg-raised' : below ? 'bg-amber' : 'bg-teal'}`}
            style={{ height: n === 0 ? 2 : `${Math.max(10, (n / tallest) * 100)}%` }} />
        );
      })}
    </div>
  );
}

export default function BatchPage() {
  const [batch, setBatch] = useState<Batch | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/batch').then(r => r.json()).then(setBatch).catch(() => setError('The API is not reachable.'));
  }, []);

  if (error) return <p className="text-sm text-rose">{error}</p>;
  if (!batch) return <p className="text-sm text-ink-tertiary">Loading the batch…</p>;

  const skillName = (id: string) => batch.skills.find(s => s.skillId === id)?.name ?? id;

  return (
    <section className="space-y-xl">
      <header className="space-y-sm border-b border-subtle pb-lg">
        <h1 className="font-serif text-3xl">Batch readiness</h1>
        <p className="max-w-2xl text-md text-ink-secondary">
          Where the whole batch stands on each skill, weakest skill first. A student is ready on a skill when the adaptive rating model
          expects at least {pct(batch.readyScore)} from them on a difficulty {batch.referenceDifficulty} question.
        </p>
        <p className="font-mono text-xs text-ink-tertiary">
          {batch.students} students · {batch.synthetic} are synthetic, with seeded ratings and no real answers
        </p>
      </header>

      <div className="space-y-md">
        <div className="flex flex-wrap items-baseline justify-between gap-md">
          <h2 className="font-serif text-2xl">By skill</h2>
          <p className="flex items-center gap-md font-mono text-xs text-ink-tertiary">
            <span className="flex items-center gap-xs"><span className="inline-block h-2 w-2 rounded-sm bg-amber" /> below the ready line</span>
            <span className="flex items-center gap-xs"><span className="inline-block h-2 w-2 rounded-sm bg-teal" /> ready</span>
            <span>each column is a {pct(batch.binWidth)} band, 0% on the left</span>
          </p>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-subtle text-left font-mono text-xs text-ink-tertiary">
              <th className="py-xs font-normal">Skill</th>
              <th className="py-xs font-normal">Students by expected score</th>
              <th className="py-xs text-right font-normal">Median</th>
              <th className="py-xs text-right font-normal">Range</th>
              <th className="py-xs text-right font-normal">Below the line</th>
            </tr>
          </thead>
          <tbody>
            {batch.skills.map(s => (
              <tr key={s.skillId} className="border-b border-subtle">
                <td className="py-sm pr-md">{s.name}</td>
                <td className="py-sm pr-md"><Distribution skill={s} batch={batch} /></td>
                <td className="py-sm text-right font-mono">{pct(s.median)}</td>
                <td className="py-sm text-right font-mono text-ink-secondary">{pct(s.min)} to {pct(s.max)}</td>
                <td className={`py-sm text-right font-mono ${s.below > batch.students / 2 ? 'text-amber' : ''}`}>{s.below} of {batch.students}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="space-y-md">
        <div className="space-y-[2px]">
          <h2 className="font-serif text-2xl">Students who need attention</h2>
          <p className="font-mono text-xs text-ink-tertiary">below the ready line on {batch.atRiskSkills} or more of {batch.skills.length} skills</p>
        </div>
        {batch.atRisk.length === 0
          ? <p className="text-sm text-ink-tertiary">No one is below the line on that many skills.</p>
          : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-subtle text-left font-mono text-xs text-ink-tertiary">
                  <th className="py-xs font-normal">Student</th>
                  <th className="py-xs text-right font-normal">Skills below</th>
                  <th className="py-xs text-right font-normal">Average</th>
                  <th className="py-xs pl-lg font-normal">Weakest skill</th>
                </tr>
              </thead>
              <tbody>
                {batch.atRisk.map(s => (
                  <tr key={s.userId} className="border-b border-subtle">
                    <td className="py-xs">{s.name}</td>
                    <td className="py-xs text-right font-mono">{s.belowCount}</td>
                    <td className="py-xs text-right font-mono">{pct(s.average)}</td>
                    <td className="py-xs pl-lg text-ink-secondary" title={s.below.map(skillName).join(', ')}>{skillName(s.weakestSkill)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        <p className={kicker}>Thresholds are set in the configuration file and are not yet calibrated.</p>
      </div>
    </section>
  );
}
