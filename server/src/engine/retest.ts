import { config } from '@comeunity/shared';

const DAY_MS = 86_400_000;

// Done cards resurface at growing intervals. After the last interval the card
// keeps resurfacing at that interval.
export function nextRetestAt(step: number, from: Date): Date {
  const intervals = config.retest.intervalsDays;
  const days = intervals[Math.min(step, intervals.length - 1)];
  return new Date(from.getTime() + days * DAY_MS);
}

export function isRetestDue(nextRetest: string | null, at: Date): boolean {
  return nextRetest !== null && new Date(nextRetest).getTime() <= at.getTime();
}

// Passing moves to the next interval. Failing reopens the card and clears the schedule.
export function applyRetestResult(step: number, score: number, at: Date) {
  if (score >= config.retest.passScore) {
    const nextStep = step + 1;
    return { status: 'done' as const, step: nextStep, nextRetestAt: nextRetestAt(nextStep, at) };
  }
  return { status: 'in_progress' as const, step: 0, nextRetestAt: null };
}
