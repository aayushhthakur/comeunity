interface Tag { skillId: string; relevance: number }

export default function TagChip({ tag, skills, threshold }: { tag: Tag; skills: { id: string; name: string }[]; threshold: number }) {
  const aligned = tag.relevance >= threshold;
  return (
    <span className={`rounded-sm border px-sm py-[2px] font-mono text-xs ${aligned ? 'border-teal text-teal' : 'border-subtle text-ink-tertiary'}`}>
      {skills.find(s => s.id === tag.skillId)?.name ?? tag.skillId} {tag.relevance.toFixed(2)}
    </span>
  );
}
