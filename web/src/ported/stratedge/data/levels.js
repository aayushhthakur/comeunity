export const LEVELS = [
  { level: 1,  name: "Analyst Recruit",     xpRequired: 0,     badge: "⭐" },
  { level: 2,  name: "Junior Analyst",      xpRequired: 500,   badge: "⭐⭐" },
  { level: 3,  name: "Senior Analyst",      xpRequired: 1500,  badge: "🏅" },
  { level: 4,  name: "Associate",           xpRequired: 3000,  badge: "🏅🏅" },
  { level: 5,  name: "Senior Associate",    xpRequired: 6000,  badge: "🥈" },
  { level: 6,  name: "Engagement Manager",  xpRequired: 10000, badge: "🥇" },
  { level: 7,  name: "Project Leader",      xpRequired: 15000, badge: "💎" },
  { level: 8,  name: "Principal",           xpRequired: 22000, badge: "💎💎" },
  { level: 9,  name: "Associate Partner",   xpRequired: 30000, badge: "🔱" },
  { level: 10, name: "Partner",             xpRequired: 40000, badge: "👑" },
];

export function getLevelInfo(xp) {
  let current = LEVELS[0];
  for (let i = LEVELS.length - 1; i >= 0; i--) {
    if (xp >= LEVELS[i].xpRequired) {
      current = LEVELS[i];
      break;
    }
  }
  const next = LEVELS.find(l => l.xpRequired > xp) || null;
  return {
    level: current.level,
    title: current.name,
    badge: current.badge,
    nextXP: next ? next.xpRequired : null,
    nextLevel: next ? next.level : null,
    currentXP: current.xpRequired,
  };
}
