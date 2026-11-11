function getWeekKey() {
  const now = new Date();
  const year = now.getFullYear();
  // ISO week number
  const startOfYear = new Date(year, 0, 1);
  const week = Math.ceil(((now - startOfYear) / 86400000 + startOfYear.getDay() + 1) / 7);
  return `${year}-W${week}`;
}

export function getWeeklyCachedContent(key) {
  const weekKey = getWeekKey();
  try {
    const cached = JSON.parse(localStorage.getItem(`groq_weekly_${key}`) || 'null');
    if (cached && cached.week === weekKey) return cached.data;
  } catch {}
  return null;
}

export function setWeeklyCachedContent(key, data) {
  const weekKey = getWeekKey();
  try {
    localStorage.setItem(`groq_weekly_${key}`, JSON.stringify({ week: weekKey, data }));
  } catch {}
}
