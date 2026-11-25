import { useMemo } from 'react';
import {
  BarChart3, Flame, Zap, Trophy, Target,
  TrendingUp, Calendar, Star, RotateCcw
} from 'lucide-react';
import {
  RadarChart, Radar, PolarGrid, PolarAngleAxis,
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, BarChart, Bar, Legend,
} from 'recharts';
import { useState } from 'react';
import { useApp } from '../context/AppContext';
import { roadmapData } from '../data/roadmap';
import { weekdayRoutine } from '../data/routine';
import { ACHIEVEMENTS } from '../data/achievements';
import { WEIGHT_GOAL, targetWeightOn, DAILY_TARGETS } from '../data/meals';
import { SKILLS, SKILL_KEYS } from '../data/theme';
import { getSkillReadiness, getDoneThisWeek, getDoneCount } from '../lib/braingamesDone';
import { getDoneResources } from '../lib/resourcesDone';
import { getDueReviews, markReviewed, getUpcomingCount } from '../lib/spacedReview';
import { computeAttendance, ATTENDANCE_THRESHOLD, ATTENDANCE_BASELINE, sessionsFor, missBudgetFor } from '../lib/attendance';
import { SUBJECT_META, TERM_LABEL } from '../data/timetable';

const TEAL = '#1FC1A1';
const AMBER = '#E5A22E';
const GREEN = '#2FB186';
const PURPLE = '#997BE0';
const BLUE = '#5C8FE0';
const RED = '#DE5E5E';

function StatCard({ icon: Icon, label, value, sub, color = TEAL }) {
  return (
    <div className="glass-card" style={{ padding: '20px', position: 'relative', overflow: 'hidden' }}>
      <div style={{
        position: 'absolute', top: 0, right: 0, width: 70, height: 70,
        background: `radial-gradient(circle, ${color}15, transparent 70%)`,
        borderRadius: '0 12px 0 70px',
      }} />
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
        <div>
          <div style={{ fontSize: 11, color: 'rgba(226,232,240,0.5)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 11 }}>
            {label}
          </div>
          <div style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 28, fontWeight: 700, color, lineHeight: 1 }}>
            {value}
          </div>
          {sub && <div style={{ fontSize: 12, color: 'rgba(226,232,240,0.4)', marginTop: 12 }}>{sub}</div>}
        </div>
        <div style={{
          width: 38, height: 38, background: `${color}18`, borderRadius: 10,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          border: `1px solid ${color}25`,
        }}>
          <Icon size={17} color={color} />
        </div>
      </div>
    </div>
  );
}

function GitHubHeatmap({ routineChecked }) {
  const weeks = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Build 12 weeks of data
  const totalTasksPerDay = weekdayRoutine.reduce((acc, b) => acc + b.items.length, 0);

  for (let w = 11; w >= 0; w--) {
    const week = [];
    for (let d = 0; d < 7; d++) {
      const date = new Date(today);
      date.setDate(today.getDate() - (w * 7) - (6 - d));
      const dateStr = date.toDateString();
      const done = Object.keys(routineChecked).filter(k => k.startsWith(dateStr)).length;
      const pct = totalTasksPerDay ? done / totalTasksPerDay : 0;
      week.push({ date, pct, isToday: date.toDateString() === today.toDateString() });
    }
    weeks.push(week);
  }

  const getColor = (pct) => {
    if (pct === 0) return 'rgba(255,255,255,0.05)';
    if (pct < 0.25) return 'rgba(31,193,161,0.2)';
    if (pct < 0.5) return 'rgba(31,193,161,0.4)';
    if (pct < 0.75) return 'rgba(31,193,161,0.65)';
    return '#1FC1A1';
  };

  return (
    <div className="glass-card" style={{ padding: 24 }}>
      <div style={{ fontSize: 11, color: TEAL, textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 600, marginBottom: 4 }}>
        Routine Adherence
      </div>
      <div style={{ fontFamily: '"Instrument Serif", serif', fontSize: 18, color: '#E2E8F0', marginBottom: 16 }}>
        Last 12 Weeks
      </div>

      <div style={{ display: 'flex', gap: 3, overflowX: 'auto' }}>
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => (
          <div key={d} style={{ width: 14, fontSize: 8, color: 'rgba(226,232,240,0.3)', textAlign: 'center', marginBottom: 4 }}>
            {d[0]}
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 3 }}>
        {weeks.map((week, wi) => (
          <div key={wi} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            {week.map((day, di) => (
              <div
                key={di}
                title={`${day.date.toLocaleDateString()}: ${Math.round(day.pct * 100)}% complete`}
                style={{
                  width: 14, height: 14, borderRadius: 2,
                  background: getColor(day.pct),
                  border: day.isToday ? '1px solid rgba(31,193,161,0.8)' : 'none',
                  cursor: 'default',
                  transition: 'transform 0.1s',
                }}
                onMouseEnter={e => e.target.style.transform = 'scale(1.3)'}
                onMouseLeave={e => e.target.style.transform = 'scale(1)'}
              />
            ))}
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 6, marginTop: 12, alignItems: 'center', justifyContent: 'flex-end' }}>
        <span style={{ fontSize: 10, color: 'rgba(226,232,240,0.4)' }}>Less</span>
        {[0, 0.25, 0.5, 0.75, 1].map((v, i) => (
          <div key={i} style={{ width: 10, height: 10, borderRadius: 2, background: getColor(v) }} />
        ))}
        <span style={{ fontSize: 10, color: 'rgba(226,232,240,0.4)' }}>More</span>
      </div>
    </div>
  );
}

function GamePerformanceChart({ gameHistory }) {
  const last30 = gameHistory.slice(-30);

  // Group by game type and get last 10 scores per type
  const gameTypes = {
    caseFramework: { label: 'Framework', color: TEAL },
    estimation: { label: 'Estimation', color: AMBER },
    puzzle: { label: 'Puzzles', color: PURPLE },
    prompt: { label: 'Prompt', color: GREEN },
  };

  const data = Array.from({ length: 10 }, (_, i) => {
    const entry = { session: i + 1 };
    Object.keys(gameTypes).forEach(type => {
      const typeGames = last30.filter(g => g.type === type);
      const game = typeGames[typeGames.length - 10 + i];
      entry[type] = game?.score || null;
    });
    return entry;
  });

  const CustomTooltip = ({ active, payload, label }) => {
    if (active && payload && payload.length) {
      return (
        <div style={{ background: '#1A1A28', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '10px 14px', fontSize: 12 }}>
          <div style={{ color: 'rgba(226,232,240,0.6)', marginBottom: 6 }}>Session {label}</div>
          {payload.map(p => p.value !== null && (
            <div key={p.dataKey} style={{ color: p.color, fontWeight: 600 }}>
              {gameTypes[p.dataKey]?.label}: {p.value}%
            </div>
          ))}
        </div>
      );
    }
    return null;
  };

  return (
    <div className="glass-card" style={{ padding: 24 }}>
      <div style={{ fontSize: 11, color: TEAL, textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 600, marginBottom: 4 }}>
        Game Performance
      </div>
      <div style={{ fontFamily: '"Instrument Serif", serif', fontSize: 18, color: '#E2E8F0', marginBottom: 20 }}>
        Score Trend — Last 30 Sessions
      </div>
      <ResponsiveContainer width="100%" height={200}>
        <LineChart data={data}>
          <XAxis dataKey="session" tick={{ fontSize: 11, fill: 'rgba(226,232,240,0.4)' }} axisLine={false} tickLine={false} />
          <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: 'rgba(226,232,240,0.4)' }} axisLine={false} tickLine={false} tickFormatter={v => `${v}%`} />
          <Tooltip content={<CustomTooltip />} />
          {Object.entries(gameTypes).map(([key, { color }]) => (
            <Line
              key={key} dataKey={key} stroke={color} strokeWidth={2}
              dot={false} connectNulls activeDot={{ r: 4, fill: color }}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
      <div style={{ display: 'flex', gap: 16, justifyContent: 'center', marginTop: 12 }}>
        {Object.entries(gameTypes).map(([key, { label, color }]) => (
          <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'rgba(226,232,240,0.6)' }}>
            <div style={{ width: 20, height: 2, background: color, borderRadius: 1 }} />
            {label}
          </div>
        ))}
      </div>
    </div>
  );
}

// Target number of correctly-mastered problems per skill that counts as "interview-ready"
const SKILL_TARGET = 8;

function SkillRadar() {
  const readiness = getSkillReadiness();
  const totalMastered = Object.values(readiness).reduce((a, b) => a + b, 0);

  const data = SKILL_KEYS.map(k => ({
    skill: SKILLS[k].label,
    key: k,
    count: readiness[k] || 0,
    value: Math.min(100, Math.round(((readiness[k] || 0) / SKILL_TARGET) * 100)),
    fullMark: 100,
  }));

  return (
    <div className="glass-card" style={{ padding: 24 }}>
      <div style={{ fontSize: 11, color: TEAL, textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 600, marginBottom: 4 }}>
        MBB Readiness
      </div>
      <div style={{ fontFamily: '"Instrument Serif", serif', fontSize: 18, color: '#E2E8F0', marginBottom: 8 }}>
        Skill Radar — by Mastered Problems
      </div>
      <div style={{ fontSize: 12, color: 'rgba(226,232,240,0.4)', marginBottom: 16 }}>
        Each correctly-solved problem is tagged by skill. {SKILL_TARGET} per skill = interview-ready.
      </div>
      <ResponsiveContainer width="100%" height={250}>
        <RadarChart data={data} cx="50%" cy="50%">
          <PolarGrid stroke="rgba(255,255,255,0.08)" />
          <PolarAngleAxis dataKey="skill" tick={{ fontSize: 11, fill: 'rgba(226,232,240,0.6)' }} />
          <Radar dataKey="value" stroke={TEAL} strokeWidth={2} fill={TEAL} fillOpacity={0.15} />
        </RadarChart>
      </ResponsiveContainer>
      <div style={{ marginTop: 12, fontSize: 13, color: 'rgba(226,232,240,0.6)', lineHeight: 1.6 }}>
        {totalMastered === 0
          ? 'Solve Brain Games problems correctly to build your readiness profile — each is tagged by skill.'
          : (() => {
              const sorted = [...data].sort((a, b) => b.value - a.value);
              const strong = sorted[0], gap = sorted[sorted.length - 1];
              return <>Strongest: <strong style={{ color: TEAL }}>{strong.skill}</strong> ({strong.count}). Biggest gap: <strong style={{ color: AMBER }}>{gap.skill}</strong> ({gap.count}) — target this skill next.</>;
            })()
        }
      </div>
    </div>
  );
}

function DueReviewCard() {
  const [, force] = useState(0);
  const due = getDueReviews();
  const upcoming = getUpcomingCount();
  if (due.length === 0 && upcoming === 0) return null;

  return (
    <div className="glass-card" style={{ padding: 24, marginBottom: 20, border: '1px solid rgba(153,123,224,0.2)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <RotateCcw size={15} color={PURPLE} />
        <span style={{ fontSize: 11, color: PURPLE, textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 600 }}>Spaced review</span>
      </div>
      <div style={{ fontFamily: '"Instrument Serif", serif', fontSize: 18, color: '#E2E8F0', marginBottom: 12 }}>
        {due.length > 0 ? `${due.length} framework${due.length > 1 ? 's' : ''} due for review` : 'All caught up'}
      </div>
      {due.length === 0 ? (
        <div style={{ fontSize: 13, color: 'rgba(226,232,240,0.5)' }}>{upcoming} mastered item{upcoming !== 1 ? 's' : ''} scheduled to resurface later. Keeping them warm before placements.</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {due.slice(0, 5).map(item => (
            <div key={item.hash} style={{ display: 'flex', alignItems: 'center', gap: 12, background: 'rgba(153,123,224,0.05)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 8, padding: '10px 14px' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, color: '#E2E8F0', fontWeight: 600 }}>{item.title || item.snippet.slice(0, 56)}</div>
                <div style={{ fontSize: 11, color: 'rgba(226,232,240,0.45)' }}>{item.game === 'case' ? 'Case Framework' : 'Logic Puzzle'} · reviewed {item.reps}×</div>
              </div>
              <button onClick={() => { markReviewed(item.hash); force(n => n + 1); }} style={{ background: 'rgba(153,123,224,0.12)', border: '1px solid rgba(153,123,224,0.3)', borderRadius: 6, padding: '5px 12px', cursor: 'pointer', fontSize: 12, color: PURPLE, fontWeight: 600 }}>
                Reviewed
              </button>
            </div>
          ))}
          {due.length > 5 && <div style={{ fontSize: 12, color: 'rgba(226,232,240,0.4)', textAlign: 'center' }}>+{due.length - 5} more</div>}
        </div>
      )}
    </div>
  );
}

function ThisWeekPanel({ state }) {
  const gamesThisWeek = getDoneThisWeek().length;
  const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - start.getDay());
  const t0 = start.getTime();

  const resThisWeek = getDoneResources().filter(r => r.doneAt >= t0).length;

  // Routine adherence: checked items across the last 7 days vs a nominal target
  const routineChecked = state.routineChecked || {};
  const routineThisWeek = Object.keys(routineChecked).filter(k => {
    const d = new Date(k.split('_')[0]);
    return !isNaN(d) && d.getTime() >= t0 && routineChecked[k];
  }).length;

  // Protein hit-rate this week
  const proteinLog = state.proteinLog || {};
  const weekKeys = Array.from({ length: 7 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d.toISOString().slice(0, 10); });
  const logged = weekKeys.filter(k => proteinLog[k] != null);
  const hits = logged.filter(k => proteinLog[k] >= DAILY_TARGETS.protein_g).length;
  const proteinRate = logged.length ? Math.round((hits / logged.length) * 100) : 0;

  // Weight delta this week
  const weightLog = state.weightLog || {};
  const wKeys = weekKeys.filter(k => weightLog[k] != null);
  const weightDelta = wKeys.length >= 2 ? +(weightLog[wKeys[0]] - weightLog[wKeys[wKeys.length - 1]]).toFixed(1) : null;

  const cards = [
    { label: 'Problems mastered', value: gamesThisWeek, color: TEAL, sub: 'tagged by skill' },
    { label: 'Resources read', value: resThisWeek, color: BLUE, sub: 'this week' },
    { label: 'Routine tasks', value: routineThisWeek, color: AMBER, sub: 'checked off' },
    { label: 'Protein target', value: logged.length ? `${proteinRate}%` : '—', color: proteinRate >= 70 ? GREEN : AMBER, sub: `${hits}/${logged.length} days` },
    { label: 'Weight Δ', value: weightDelta != null ? `${weightDelta > 0 ? '↓' : ''}${Math.abs(weightDelta)}kg` : '—', color: GREEN, sub: 'vs week start' },
  ];

  return (
    <div className="glass-card" style={{ padding: 24, marginBottom: 20 }}>
      <div style={{ fontSize: 11, color: TEAL, textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 600, marginBottom: 4 }}>This week</div>
      <div style={{ fontFamily: '"Instrument Serif", serif', fontSize: 18, color: '#E2E8F0', marginBottom: 16 }}>
        Unified Adherence — Prep · Diet · Routine
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 12 }}>
        {cards.map(c => (
          <div key={c.label} style={{ padding: 14, background: 'rgba(255,255,255,0.04)', borderRadius: 10, textAlign: 'center' }}>
            <div style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 22, fontWeight: 700, color: c.color, lineHeight: 1 }}>{c.value}</div>
            <div style={{ fontSize: 11, color: 'rgba(226,232,240,0.6)', marginTop: 6 }}>{c.label}</div>
            <div style={{ fontSize: 10, color: 'rgba(226,232,240,0.35)', marginTop: 2 }}>{c.sub}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function RoadmapDonut({ roadmapChecked }) {
  const phaseData = roadmapData.phases.map(phase => {
    let total = 0, done = 0;
    phase.weeks.forEach(w => w.tasks.forEach(t => { total++; if (roadmapChecked[t.id]) done++; }));
    phase.ongoing.forEach(t => { total++; if (roadmapChecked[t.id]) done++; });
    return { name: `Phase ${phase.id}`, done, total, remaining: total - done };
  });

  const COLORS = [TEAL, AMBER, GREEN];

  const CustomTooltip = ({ active, payload }) => {
    if (active && payload && payload.length) {
      const d = payload[0].payload;
      return (
        <div style={{ background: '#1A1A28', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '10px 14px', fontSize: 12 }}>
          <div style={{ color: '#E2E8F0', fontWeight: 600 }}>{d.name}</div>
          <div style={{ color: TEAL }}>{d.done}/{d.total} tasks done</div>
        </div>
      );
    }
    return null;
  };

  const totalDone = phaseData.reduce((a, p) => a + p.done, 0);
  const totalAll = phaseData.reduce((a, p) => a + p.total, 0);
  const overallPct = totalAll ? Math.round((totalDone / totalAll) * 100) : 0;

  return (
    <div className="glass-card" style={{ padding: 24 }}>
      <div style={{ fontSize: 11, color: TEAL, textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 600, marginBottom: 4 }}>
        90-Day Plan
      </div>
      <div style={{ fontFamily: '"Instrument Serif", serif', fontSize: 18, color: '#E2E8F0', marginBottom: 16 }}>
        Task Completion by Phase
      </div>

      <div style={{ position: 'relative' }}>
        <ResponsiveContainer width="100%" height={200}>
          <PieChart>
            <Pie
              data={phaseData}
              dataKey="done"
              cx="50%" cy="50%"
              innerRadius={65}
              outerRadius={90}
              paddingAngle={3}
              startAngle={90}
              endAngle={450}
            >
              {phaseData.map((_, i) => <Cell key={i} fill={COLORS[i]} />)}
            </Pie>
            <Tooltip content={<CustomTooltip />} />
          </PieChart>
        </ResponsiveContainer>

        {/* Center text */}
        <div style={{
          position: 'absolute', top: '50%', left: '50%',
          transform: 'translate(-50%, -50%)',
          textAlign: 'center',
        }}>
          <div style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 26, fontWeight: 700, color: TEAL, lineHeight: 1 }}>
            {overallPct}%
          </div>
          <div style={{ fontSize: 11, color: 'rgba(226,232,240,0.5)', marginTop: 3 }}>complete</div>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
        {phaseData.map((p, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 10, height: 10, borderRadius: 2, background: COLORS[i] }} />
            <span style={{ fontSize: 12, color: 'rgba(226,232,240,0.7)', flex: 1 }}>{p.name}</span>
            <span style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 12, color: COLORS[i], fontWeight: 600 }}>
              {p.done}/{p.total}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function WeeklySummary({ gameHistory, state }) {
  const today = new Date();
  const weekStart = new Date(today);
  weekStart.setDate(today.getDate() - today.getDay());

  const weekGames = gameHistory.filter(g => new Date(g.timestamp) >= weekStart);

  const byType = {
    caseFramework: weekGames.filter(g => g.type === 'caseFramework'),
    estimation: weekGames.filter(g => g.type === 'estimation'),
    puzzle: weekGames.filter(g => g.type === 'puzzle'),
    prompt: weekGames.filter(g => g.type === 'prompt'),
  };

  const totalGames = weekGames.length;
  const avgScore = totalGames > 0
    ? Math.round(weekGames.reduce((a, g) => a + (g.score || 0), 0) / totalGames)
    : 0;

  const bestGame = weekGames.reduce((best, g) => (!best || g.score > best.score) ? g : best, null);

  const recommendations = [];
  if (byType.caseFramework.length < 3) recommendations.push('Practice more Case Framework sessions this week (target: 5/week)');
  if (byType.estimation.length < 2) recommendations.push('Complete at least 3 Estimation problems this week');
  if (totalGames < 10) recommendations.push('Aim for at least 1 game session per day for streak building');
  if (avgScore < 70 && totalGames > 0) recommendations.push('Focus on accuracy over speed — review explanations after each question');
  if (!recommendations.length) recommendations.push('Outstanding week! Challenge yourself with Hard difficulty next week.');

  return (
    <div className="glass-card" style={{ padding: 24 }}>
      <div style={{ fontSize: 11, color: AMBER, textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 600, marginBottom: 4 }}>
        Weekly Summary
      </div>
      <div style={{ fontFamily: '"Instrument Serif", serif', fontSize: 18, color: '#E2E8F0', marginBottom: 16 }}>
        This Week's Performance
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 16 }}>
        {[
          { label: 'Games played', value: totalGames, color: TEAL },
          { label: 'Average score', value: totalGames ? `${avgScore}%` : '—', color: avgScore >= 70 ? GREEN : avgScore >= 50 ? AMBER : RED },
          { label: 'Day streak', value: state.streak, color: AMBER },
          { label: 'XP This Week', value: `+${weekGames.reduce((a, g) => a + (g.xpEarned || 0), 0)}`, color: PURPLE },
        ].map(s => (
          <div key={s.label} style={{ padding: '12px', background: 'rgba(255,255,255,0.04)', borderRadius: 8 }}>
            <div style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 20, fontWeight: 700, color: s.color }}>
              {s.value}
            </div>
            <div style={{ fontSize: 11, color: 'rgba(226,232,240,0.5)', marginTop: 11 }}>{s.label}</div>
          </div>
        ))}
      </div>

      <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 14 }}>
        <div style={{ fontSize: 12, color: TEAL, fontWeight: 600, marginBottom: 8 }}>
          📊 This week's recommendation:
        </div>
        <div style={{
          fontSize: 13, color: 'rgba(226,232,240,0.8)', lineHeight: 1.6,
          padding: '10px 12px', background: 'rgba(31,193,161,0.06)', borderRadius: 8,
          borderLeft: '2px solid rgba(31,193,161,0.35)',
        }}>
          {recommendations[0]}
        </div>
      </div>
      {/* Share button */}
      <button
        onClick={() => {
          const text = `Day ${state.streak ? state.streak : '?'} of my 90-day MBB prep — ${state.gamesPlayedTotal} games played, ${avgScore}% avg score, ${state.streak} day streak 🔥 #MBB #Consulting #StratEdge`;
          navigator.clipboard.writeText(text);
          alert('Copied to clipboard!');
        }}
        style={{
          marginTop: 12, padding: '8px 16px', borderRadius: 8, cursor: 'pointer', fontSize: 12, fontWeight: 600,
          background: 'rgba(31,193,161,0.1)', border: '1px solid rgba(31,193,161,0.25)', color: '#1FC1A1',
        }}
      >
        📋 Share Your Stats
      </button>
    </div>
  );
}

function GameBreakdown({ gameHistory }) {
  const types = [
    { id: 'caseFramework', label: 'Case Framework', color: TEAL },
    { id: 'estimation', label: 'Estimation', color: AMBER },
    { id: 'puzzle', label: 'Logic Puzzles', color: PURPLE },
    { id: 'prompt', label: 'Prompt Eng.', color: GREEN },
  ];

  const data = types.map(t => ({
    name: t.label,
    sessions: gameHistory.filter(g => g.type === t.id).length,
    avgScore: (() => {
      const games = gameHistory.filter(g => g.type === t.id && g.score);
      return games.length ? Math.round(games.reduce((a, g) => a + g.score, 0) / games.length) : 0;
    })(),
    color: t.color,
  }));

  return (
    <div className="glass-card" style={{ padding: 24 }}>
      <div style={{ fontSize: 11, color: TEAL, textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 600, marginBottom: 4 }}>
        Game Breakdown
      </div>
      <div style={{ fontFamily: '"Instrument Serif", serif', fontSize: 18, color: '#E2E8F0', marginBottom: 20 }}>
        Sessions & Average Scores
      </div>
      <ResponsiveContainer width="100%" height={180}>
        <BarChart data={data} barSize={28}>
          <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'rgba(226,232,240,0.5)' }} axisLine={false} tickLine={false} />
          <YAxis hide />
          <Tooltip
            contentStyle={{ background: '#1A1A28', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, fontSize: 12 }}
            labelStyle={{ color: '#E2E8F0' }}
          />
          <Bar dataKey="sessions" name="Sessions" radius={[4, 4, 0, 0]}>
            {data.map((d, i) => <Cell key={i} fill={d.color} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 12 }}>
        {data.map(d => (
          <div key={d.name} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <div style={{ width: 8, height: 8, borderRadius: 2, background: d.color }} />
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 12, color: 'rgba(226,232,240,0.7)' }}>{d.name}</div>
              <div style={{ fontSize: 11, color: 'rgba(226,232,240,0.4)' }}>
                {d.sessions} sessions · avg {d.avgScore || '—'}%
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function WeightProteinChart({ weightLog, proteinLog }) {
  const { startKg, targetKg } = WEIGHT_GOAL;

  // Build a continuous series across all logged dates (sorted), with target line.
  const allKeys = Array.from(new Set([...Object.keys(weightLog || {}), ...Object.keys(proteinLog || {})])).sort();
  const data = allKeys.map(k => ({
    date: k.slice(5), // MM-DD
    weight: weightLog?.[k] ?? null,
    target: targetWeightOn(k),
    protein: proteinLog?.[k] ?? null,
  }));

  const weights = Object.values(weightLog || {}).filter(v => v != null);
  const latest = weights.length ? weights[weights.length - 1] : null;
  const first = weights.length ? weights[0] : null;
  const lost = first != null && latest != null ? +(first - latest).toFixed(1) : null;
  const onTrackTarget = data.length ? data[data.length - 1].target : startKg;

  const proteins = Object.values(proteinLog || {}).filter(v => v != null);
  const avgProtein = proteins.length ? Math.round(proteins.reduce((a, b) => a + b, 0) / proteins.length) : 0;
  const proteinHitRate = proteins.length ? Math.round((proteins.filter(p => p >= DAILY_TARGETS.protein_g).length / proteins.length) * 100) : 0;

  const Tip = ({ active, payload, label }) => {
    if (active && payload && payload.length) {
      const w = payload.find(p => p.dataKey === 'weight')?.value;
      const t = payload.find(p => p.dataKey === 'target')?.value;
      const pr = payload.find(p => p.dataKey === 'protein')?.value;
      return (
        <div style={{ background: '#1A1A28', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '10px 14px', fontSize: 12 }}>
          <div style={{ color: 'rgba(226,232,240,0.6)', marginBottom: 4 }}>{label}</div>
          {w != null && <div style={{ color: TEAL, fontWeight: 600 }}>Weight: {w} kg</div>}
          {t != null && <div style={{ color: 'rgba(226,232,240,0.5)' }}>Target: {t} kg</div>}
          {pr != null && <div style={{ color: AMBER, fontWeight: 600 }}>Protein: {pr} g</div>}
        </div>
      );
    }
    return null;
  };

  return (
    <div className="glass-card" style={{ padding: 24 }}>
      <div style={{ fontSize: 11, color: GREEN, textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 600, marginBottom: 4 }}>
        Body Recomposition
      </div>
      <div style={{ fontFamily: '"Instrument Serif", serif', fontSize: 18, color: '#E2E8F0', marginBottom: 16 }}>
        Weight Glide Path · {startKg}→{targetKg} kg
      </div>

      {data.length === 0 ? (
        <div style={{ padding: '30px 0', textAlign: 'center', fontSize: 13, color: 'rgba(226,232,240,0.45)' }}>
          Log your weight & protein on the Daily Routine page to see your trend here.
        </div>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 16 }}>
            {[
              { label: 'Current', value: latest != null ? `${latest} kg` : '—', color: TEAL },
              { label: 'Lost so far', value: lost != null ? `${lost} kg` : '—', color: lost > 0 ? GREEN : 'rgba(226,232,240,0.5)' },
              { label: 'vs Target', value: latest != null ? `${latest <= onTrackTarget ? '' : '+'}${(latest - onTrackTarget).toFixed(1)} kg` : '—', color: latest != null && latest <= onTrackTarget ? GREEN : AMBER },
            ].map(s => (
              <div key={s.label} style={{ padding: 12, background: 'rgba(255,255,255,0.04)', borderRadius: 8 }}>
                <div style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 19, fontWeight: 700, color: s.color }}>{s.value}</div>
                <div style={{ fontSize: 11, color: 'rgba(226,232,240,0.5)', marginTop: 11 }}>{s.label}</div>
              </div>
            ))}
          </div>

          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={data}>
              <XAxis dataKey="date" tick={{ fontSize: 10, fill: 'rgba(226,232,240,0.4)' }} axisLine={false} tickLine={false} />
              <YAxis yAxisId="w" domain={[targetKg - 2, startKg + 2]} tick={{ fontSize: 10, fill: 'rgba(226,232,240,0.4)' }} axisLine={false} tickLine={false} width={32} />
              <YAxis yAxisId="p" orientation="right" domain={[0, 160]} hide />
              <Tooltip content={<Tip />} />
              <Line yAxisId="w" dataKey="target" stroke="rgba(226,232,240,0.3)" strokeWidth={1.5} strokeDasharray="4 4" dot={false} connectNulls />
              <Line yAxisId="w" dataKey="weight" stroke={TEAL} strokeWidth={2.5} dot={{ r: 3, fill: TEAL }} connectNulls />
              <Line yAxisId="p" dataKey="protein" stroke={AMBER} strokeWidth={1.5} dot={{ r: 2, fill: AMBER }} connectNulls />
            </LineChart>
          </ResponsiveContainer>

          <div style={{ display: 'flex', gap: 16, justifyContent: 'center', marginTop: 10, flexWrap: 'wrap' }}>
            {[{ c: TEAL, l: 'Weight' }, { c: 'rgba(226,232,240,0.4)', l: 'Target path' }, { c: AMBER, l: 'Protein (g)' }].map(x => (
              <div key={x.l} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'rgba(226,232,240,0.6)' }}>
                <div style={{ width: 16, height: 2, background: x.c, borderRadius: 1 }} />{x.l}
              </div>
            ))}
          </div>

          <div style={{ marginTop: 12, fontSize: 12.5, color: 'rgba(226,232,240,0.7)', padding: '10px 12px', background: 'rgba(229,162,46,0.06)', borderRadius: 8, borderLeft: '2px solid rgba(229,162,46,0.35)', lineHeight: 1.5 }}>
            Avg protein <strong style={{ color: AMBER }}>{avgProtein}g/day</strong> · hit the {DAILY_TARGETS.protein_g}g target on <strong style={{ color: proteinHitRate >= 70 ? GREEN : AMBER }}>{proteinHitRate}%</strong> of logged days.
          </div>
        </>
      )}
    </div>
  );
}

function AttendancePanel() {
  const att = computeAttendance();
  // Budget is per subject: 80% of that subject's own session count
  // (20 for most courses, 10 for LCM).
  const subjects = Object.entries(att.perSubject)
    .map(([subject, v]) => {
      const missed = v.planned - v.attended;
      const total = sessionsFor(subject);
      return {
        subject,
        ...v,
        missed,
        total,
        missesLeft: missBudgetFor(subject) - missed,
        pct: v.planned ? Math.round((v.attended / v.planned) * 100) : 100,
        color: SUBJECT_META[subject]?.color || TEAL,
        full: SUBJECT_META[subject]?.full || subject,
      };
    })
    .sort((a, b) => a.missesLeft - b.missesLeft);

  const pctColor = (p) => p >= ATTENDANCE_THRESHOLD ? GREEN : p >= 70 ? AMBER : RED;

  return (
    <div className="glass-card" style={{ padding: 24, marginBottom: 20 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 4 }}>
        <div>
          <div style={{ fontSize: 11, color: BLUE, textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 600, marginBottom: 4 }}>
            Class Attendance — {TERM_LABEL}
          </div>
          <div style={{ fontFamily: '"Instrument Serif", serif', fontSize: 18, color: '#E2E8F0' }}>
            Per-Subject vs the {ATTENDANCE_THRESHOLD}% Requirement
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 26, fontWeight: 800, color: pctColor(att.overallPct), lineHeight: 1 }}>
            {att.overallPct}%
          </div>
          <div style={{ fontSize: 10, color: 'rgba(226,232,240,0.4)', marginTop: 3 }}>
            {att.attendedTotal}/{att.plannedTotal} classes · {att.classDays} class days
          </div>
        </div>
      </div>
      <div style={{ fontSize: 11.5, color: 'rgba(226,232,240,0.4)', marginBottom: 16 }}>
        Verified through {ATTENDANCE_BASELINE.asOf}; from then on a class left in your Daily Routine counts as attended, a deleted one as missed. Finalized through {att.computedThrough} — today ({att.todayClasses} class{att.todayClasses !== 1 ? 'es' : ''}) finalizes at midnight. Session counts and the miss budget are per subject · stay ≥{ATTENDANCE_THRESHOLD}%.
      </div>

      {subjects.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '16px 0', fontSize: 13, color: 'rgba(226,232,240,0.4)' }}>
          No class days recorded yet this term.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {subjects.map(s => (
            <div key={s.subject}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6, flexWrap: 'wrap', gap: 6 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
                  <span style={{ fontSize: 13.5, fontWeight: 700, color: s.color }}>{s.subject}</span>
                  <span style={{ fontSize: 11, color: 'rgba(226,232,240,0.4)' }}>{s.full}</span>
                </div>
                <div style={{ display: 'flex', gap: 10, alignItems: 'baseline' }}>
                  <span style={{
                    fontSize: 10.5, fontWeight: 700, borderRadius: 4, padding: '1px 7px',
                    color: s.missesLeft > 1 ? GREEN : s.missesLeft >= 0 ? AMBER : RED,
                    background: s.missesLeft > 1 ? 'rgba(47,177,134,0.1)' : s.missesLeft >= 0 ? 'rgba(229,162,46,0.1)' : 'rgba(222,94,94,0.1)',
                  }}>
                    {s.missesLeft >= 0 ? `can miss ${s.missesLeft} more` : `${-s.missesLeft} over budget`}
                  </span>
                  <span style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 13, fontWeight: 700, color: pctColor(s.pct) }}>
                    {s.attended}/{s.planned} · {s.pct}%
                  </span>
                </div>
              </div>
              {/* Attendance % of classes held, vs the 80% line */}
              <div style={{ position: 'relative', background: 'rgba(255,255,255,0.06)', height: 10, borderRadius: 5, overflow: 'visible', marginBottom: 5 }}>
                <div style={{
                  width: `${Math.min(100, s.pct)}%`, height: '100%',
                  background: pctColor(s.pct), borderRadius: 5, transition: 'width 0.8s ease',
                  opacity: 0.85,
                }} />
                <div style={{
                  position: 'absolute', top: -3, bottom: -3, left: `${ATTENDANCE_THRESHOLD}%`,
                  width: 2, background: 'rgba(226,232,240,0.55)', borderRadius: 1,
                }} title={`${ATTENDANCE_THRESHOLD}% requirement`} />
              </div>
              {/* Term progress: sessions held out of that subject's total */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ flex: 1, background: 'rgba(255,255,255,0.04)', height: 4, borderRadius: 2, overflow: 'hidden' }}>
                  <div style={{ width: `${Math.min(100, (s.planned / s.total) * 100)}%`, height: '100%', background: `${s.color}55`, borderRadius: 2 }} />
                </div>
                <span style={{ fontSize: 10, color: 'rgba(226,232,240,0.35)', whiteSpace: 'nowrap' }}>
                  {s.planned}/{s.total} sessions held
                </span>
              </div>
            </div>
          ))}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, alignItems: 'center', marginTop: -4 }}>
            <div style={{ width: 12, height: 2, background: 'rgba(226,232,240,0.55)' }} />
            <span style={{ fontSize: 10, color: 'rgba(226,232,240,0.4)' }}>{ATTENDANCE_THRESHOLD}% mandatory attendance</span>
          </div>
        </div>
      )}
    </div>
  );
}

function LevelBadge({ levelInfo, xp }) {
  const pct = levelInfo.nextXP ? Math.round((xp / levelInfo.nextXP) * 100) : 100;

  return (
    <div className="glass-card" style={{ padding: 24, background: 'linear-gradient(135deg, rgba(31,193,161,0.08), rgba(0,0,0,0))' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <div style={{
          width: 72, height: 72, borderRadius: 16,
          background: 'linear-gradient(135deg, rgba(31,193,161,0.2), rgba(31,193,161,0.05))',
          border: '2px solid rgba(31,193,161,0.3)',
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        }}>
          <Star size={24} color={TEAL} />
          <span style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 14, fontWeight: 700, color: TEAL, marginTop: 2 }}>
            Lv.{levelInfo.level}
          </span>
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontFamily: '"Instrument Serif", serif', fontSize: 22, color: '#E2E8F0', marginBottom: 4 }}>
            {levelInfo.title}
          </div>
          <div style={{ fontSize: 12, color: 'rgba(226,232,240,0.5)', marginBottom: 10 }}>
            {xp.toLocaleString()} XP · {levelInfo.nextXP ? `${(levelInfo.nextXP - xp).toLocaleString()} to level ${levelInfo.level + 1}` : 'Max level'}
          </div>
          <div style={{ background: 'rgba(255,255,255,0.08)', height: 6, borderRadius: 3, overflow: 'hidden' }}>
            <div style={{
              width: `${pct}%`, height: '100%',
              background: 'linear-gradient(90deg, #1FC1A1, #00F0C0)',
              borderRadius: 3, transition: 'width 1s ease',
            }} />
          </div>
        </div>
      </div>
    </div>
  );
}

function AchievementsSection({ achievements }) {
  return (
    <div className="glass-card" style={{ padding: 24, marginBottom: 20 }}>
      <div style={{ fontSize: 11, color: '#E5A22E', textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 600, marginBottom: 4 }}>
        Achievements
      </div>
      <div style={{ fontFamily: '"Instrument Serif", serif', fontSize: 18, color: '#E2E8F0', marginBottom: 16 }}>
        Badge Collection
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
        {ACHIEVEMENTS.map(a => {
          const unlocked = achievements.includes(a.id);
          return (
            <div key={a.id} style={{
              padding: '14px 12px',
              background: unlocked ? 'rgba(229,162,46,0.08)' : 'rgba(255,255,255,0.03)',
              border: `1px solid ${unlocked ? 'rgba(229,162,46,0.25)' : 'rgba(255,255,255,0.07)'}`,
              borderRadius: 10,
              textAlign: 'center',
              opacity: unlocked ? 1 : 0.5,
              filter: unlocked ? 'none' : 'grayscale(1)',
              transition: 'all 0.2s',
            }}>
              <div style={{ fontSize: 28, marginBottom: 6 }}>{a.icon}</div>
              <div style={{ fontSize: 12, fontWeight: 700, color: unlocked ? '#E5A22E' : 'rgba(226,232,240,0.5)', marginBottom: 2 }}>{a.name}</div>
              <div style={{ fontSize: 10, color: 'rgba(226,232,240,0.4)', lineHeight: 1.4 }}>{a.desc}</div>
              {unlocked && <div style={{ fontSize: 10, color: '#E5A22E', marginTop: 4 }}>+{a.xpBonus} XP</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function ProgressTracker() {
  const { state, levelInfo } = useApp();
  const gameHistory = state.gameHistory || [];
  const routineChecked = state.routineChecked || {};

  return (
    <div style={{ padding: '32px 32px 60px' }}>
      <div style={{ maxWidth: 1100, margin: '0 auto' }}>
        {/* Header */}
        <div style={{ marginBottom: 32 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <BarChart3 size={20} color={TEAL} />
            <h1 className="section-title" style={{ fontSize: 36 }}>Progress tracker</h1>
          </div>
          <p style={{ color: 'rgba(226,232,240,0.5)', fontSize: 14 }}>
            Your complete analytics dashboard. Track performance trends and identify skill gaps.
          </p>
        </div>

        {/* Level badge */}
        <LevelBadge levelInfo={levelInfo} xp={state.xp} />

        {/* Top stats */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, margin: '20px 0' }}>
          <StatCard icon={Trophy} label="Games played" value={state.gamesPlayedTotal || 0} sub="all time" color={TEAL} />
          <StatCard icon={Flame} label="Current streak" value={state.streak || 0} sub={`Best: ${Math.max(state.streak || 0, state.longestStreak || 0)} days`} color={AMBER} />
          <StatCard icon={Zap} label="Total XP" value={(state.xp || 0).toLocaleString()} sub="earned" color={PURPLE} />
          <StatCard icon={Calendar} label="Days active" value={Object.keys(routineChecked).reduce((s, k) => { s.add(k.split('_')[0]); return s; }, new Set()).size} sub="unique days" color={GREEN} />
        </div>

        {/* Class attendance */}
        <AttendancePanel />

        {/* Weekly unified view */}
        <ThisWeekPanel state={state} />

        {/* Spaced review */}
        <DueReviewCard />

        {/* Main grid */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginBottom: 20 }}>
          <GamePerformanceChart gameHistory={gameHistory} />
          <SkillRadar />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginBottom: 20 }}>
          <RoadmapDonut roadmapChecked={state.roadmapChecked || {}} />
          <GameBreakdown gameHistory={gameHistory} />
        </div>

        {/* Weight + protein trend */}
        <div style={{ marginBottom: 20 }}>
          <WeightProteinChart weightLog={state.weightLog || {}} proteinLog={state.proteinLog || {}} />
        </div>

        {/* Heatmap full width */}
        <div style={{ marginBottom: 20 }}>
          <GitHubHeatmap routineChecked={routineChecked} />
        </div>

        {/* Weekly summary */}
        <WeeklySummary gameHistory={gameHistory} state={state} />

        {/* Achievements */}
        <AchievementsSection achievements={state.achievements || []} />

        {/* Empty state prompt */}
        {gameHistory.length === 0 && (
          <div style={{
            marginTop: 20, padding: '24px',
            background: 'rgba(31,193,161,0.06)', borderRadius: 12,
            border: '1px solid rgba(31,193,161,0.15)', textAlign: 'center',
          }}>
            <div style={{ fontFamily: '"Instrument Serif", serif', fontSize: 20, color: '#E2E8F0', marginBottom: 8 }}>
              No game data yet
            </div>
            <div style={{ fontSize: 13, color: 'rgba(226,232,240,0.5)' }}>
              Play your first Brain Game session to start seeing analytics here.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
