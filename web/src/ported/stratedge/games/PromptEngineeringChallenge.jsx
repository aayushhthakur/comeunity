import { useState, useCallback } from 'react';
import { Trophy, RotateCcw, ChevronDown, ChevronUp, CheckCircle, XCircle, Zap, Loader2 } from 'lucide-react';
import { promptChallenges } from '../data/promptChallenges';
import { useApp } from '../context/AppContext';
import { getWeeklyCachedContent } from '../lib/weeklyContentCache';
import { excludeDone, markProblemCorrect } from '../lib/braingamesDone';
import { itemXP, streakBonus } from '../lib/xpModel';
import { judgePrompt } from '../lib/promptJudge';
import { normalizeGroqPromptChallenge } from '../lib/promptChallengeNormalize';

const CATEGORY_COLORS = {
  Research: '#5C8FE0',
  Analysis: '#997BE0',
  Communication: '#E5A22E',
  Creative: '#2FB186',
};

// Heuristic fallback — used only when the LLM judge fails, times out, or
// returns a malformed/lazy result. Kept deliberately simple; it exists purely
// as a safety net so a session never blocks on the judge being unavailable.
function autoScore(prompt, rubric) {
  const text = prompt.toLowerCase();
  const wordCount = prompt.trim().split(/\s+/).length;
  const scores = {};

  // Specificity: scope, constraints, output format
  let specificity = 1;
  if (wordCount > 60) specificity = 2;
  if (wordCount > 120) specificity = 3;
  if (wordCount > 200) specificity = 4;
  if (wordCount > 300) specificity = 5;
  // Bonuses
  if (/format|table|bullet|structured|output|length|word(s)?|section/i.test(prompt)) specificity = Math.min(5, specificity + 1);
  if (/constrain|scope|limit|specific|only|exclude|avoid|must|require/i.test(prompt)) specificity = Math.min(5, specificity + 1);

  // Structure: role-setting, numbered steps, chain-of-thought, examples
  let structure = 1;
  if (/you are|act as|as a|imagine you|your role/i.test(prompt)) structure = Math.min(5, structure + 2);
  if (/\d+\.|step \d|first|second|third|1\)|2\)|a\)|b\)/i.test(prompt)) structure = Math.min(5, structure + 1);
  if (/example|e\.g\.|for instance|such as|like:/i.test(prompt)) structure = Math.min(5, structure + 1);
  if (/chain.of.thought|think.step|reason|because|why|how|explain/i.test(prompt)) structure = Math.min(5, structure + 1);
  if (wordCount < 30) structure = Math.max(1, structure - 1);

  // Actionability: consulting context, clear deliverable, audience
  let actionability = 1;
  if (/client|business|market|strategy|analysis|revenue|profit|growth|competitive/i.test(prompt)) actionability = Math.min(5, actionability + 1);
  if (/recommend|propose|suggest|advise|conclude|decision|action/i.test(prompt)) actionability = Math.min(5, actionability + 1);
  if (/ceo|board|manager|executive|consultant|analyst|stakeholder|audience/i.test(prompt)) actionability = Math.min(5, actionability + 1);
  if (/deliverable|report|memo|presentation|slide|brief|summary/i.test(prompt)) actionability = Math.min(5, actionability + 1);
  if (wordCount > 150) actionability = Math.min(5, actionability + 1);

  scores.specificity = Math.max(1, Math.min(5, specificity));
  scores.structure = Math.max(1, Math.min(5, structure));
  scores.actionability = Math.max(1, Math.min(5, actionability));

  // Only score keys that exist in the rubric
  const filtered = {};
  Object.keys(rubric).forEach(key => {
    filtered[key] = scores[key] !== undefined ? scores[key] : 2;
  });
  return filtered;
}

function ScoreBar({ label, description, value, max, onChange }) {
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
        <div style={{ flex: 1, paddingRight: 12 }}>
          <div style={{ fontSize: 13, color: '#E2E8F0', fontWeight: 600, textTransform: 'capitalize' }}>{label}</div>
          <div style={{ fontSize: 11.5, color: 'rgba(226,232,240,0.5)', lineHeight: 1.4, marginTop: 2 }}>{description}</div>
        </div>
        <div style={{
          fontFamily: '"JetBrains Mono", monospace', fontSize: 20, fontWeight: 700,
          color: value >= 4 ? '#2FB186' : value >= 3 ? '#1FC1A1' : value >= 2 ? '#E5A22E' : '#DE5E5E',
          minWidth: 40, textAlign: 'right',
        }}>
          {value}/{max}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 5 }}>
        {Array.from({ length: max }, (_, i) => i + 1).map(v => (
          <button
            key={v}
            onClick={() => onChange(v)}
            title={`Score ${v}`}
            style={{
              flex: 1, height: 32, borderRadius: 5, cursor: 'pointer', border: 'none',
              background: value >= v
                ? (v <= 2 ? '#DE5E5E' : v <= 3 ? '#E5A22E' : '#2FB186')
                : 'rgba(255,255,255,0.07)',
              transition: 'all 0.15s',
              transform: value === v ? 'scaleY(1.15)' : 'scaleY(1)',
            }}
            onMouseEnter={e => { if (value < v) e.target.style.background = 'rgba(31,193,161,0.3)'; }}
            onMouseLeave={e => {
              if (value < v) e.target.style.background = 'rgba(255,255,255,0.07)';
            }}
          />
        ))}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }}>
        <span style={{ fontSize: 10, color: 'rgba(226,232,240,0.3)' }}>Weak</span>
        <span style={{ fontSize: 10, color: 'rgba(226,232,240,0.3)' }}>Strong</span>
      </div>
    </div>
  );
}

function FeedbackBadge({ pct }) {
  if (pct >= 80) return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, background: 'rgba(47,177,134,0.12)', border: '1px solid rgba(47,177,134,0.3)', color: '#2FB186', fontSize: 13, fontWeight: 600 }}>
      <CheckCircle size={16} /> Excellent Prompt
    </div>
  );
  if (pct >= 70) return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, background: 'rgba(31,193,161,0.12)', border: '1px solid rgba(31,193,161,0.3)', color: '#1FC1A1', fontSize: 13, fontWeight: 600 }}>
      <CheckCircle size={16} /> Good Prompt
    </div>
  );
  if (pct >= 40) return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, background: 'rgba(229,162,46,0.12)', border: '1px solid rgba(229,162,46,0.3)', color: '#E5A22E', fontSize: 13, fontWeight: 600 }}>
      <Zap size={16} /> Needs Improvement
    </div>
  );
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, background: 'rgba(222,94,94,0.12)', border: '1px solid rgba(222,94,94,0.3)', color: '#DE5E5E', fontSize: 13, fontWeight: 600 }}>
      <XCircle size={16} /> Weak Prompt
    </div>
  );
}

function HeuristicBadge() {
  return (
    <div style={{
      display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 10px', borderRadius: 20,
      background: 'rgba(100,116,139,0.15)', border: '1px solid rgba(100,116,139,0.3)',
      color: '#94A3B8', fontSize: 11, fontWeight: 600,
    }}>
      heuristic score — judge unavailable
    </div>
  );
}

function JudgeColumn({ title, color, items }) {
  if (!items || !items.length) return null;
  return (
    <div>
      <div style={{ fontSize: 11.5, fontWeight: 700, color, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>
        {title}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {items.map((it, i) => (
          <div key={i} style={{ fontSize: 12.5, color: 'rgba(226,232,240,0.8)', lineHeight: 1.5 }}>
            {it}
          </div>
        ))}
      </div>
    </div>
  );
}

function MultiplierBadge({ streak }) {
  if (streak === 0) return null;
  const mult = streakBonus(streak);
  return (
    <div style={{
      display: 'inline-flex', alignItems: 'center', gap: 6,
      padding: '4px 10px', borderRadius: 20, fontSize: 12, fontWeight: 700,
      background: 'rgba(229,162,46,0.15)', border: '1px solid rgba(229,162,46,0.3)',
      color: '#E5A22E',
    }}>
      🔥 {streak} streak · {mult.toFixed(2)}× XP
    </div>
  );
}

export default function PromptEngineeringChallenge({ difficulty = 'Mixed', onComplete }) {
  const { addXP, recordGameResult } = useApp();
  const [phase, setPhase] = useState('select');
  const [selectedDiff, setSelectedDiff] = useState('Easy');
  const [selectedCat, setSelectedCat] = useState('Mixed');
  const [queue, setQueue] = useState([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [userPrompt, setUserPrompt] = useState('');
  const [scores, setScores] = useState({});
  const [revealed, setRevealed] = useState(false);
  const [judging, setJudging] = useState(false);
  const [judgeResult, setJudgeResult] = useState(null);
  const [usedHeuristic, setUsedHeuristic] = useState(false);
  const [results, setResults] = useState([]);
  const [showModel, setShowModel] = useState(false);
  const [showMistakes, setShowMistakes] = useState(false);
  const [showImproved, setShowImproved] = useState(false);
  const [sessionMsg, setSessionMsg] = useState('');
  const [correctStreak, setCorrectStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [totalXPEarned, setTotalXPEarned] = useState(0);

  const current = queue[currentIdx];

  const startSession = useCallback(() => {
    const groqRaw = getWeeklyCachedContent(`prompt_${selectedDiff}`) || getWeeklyCachedContent('prompt_Mixed') || [];
    const groqChallenges = groqRaw.map(normalizeGroqPromptChallenge).filter(Boolean);
    const pool = groqChallenges.length >= 3
      ? groqChallenges
      : [...groqChallenges, ...promptChallenges].filter((p, i, arr) => arr.findIndex(x => x.id === p.id) === i);

    let filtered = pool;
    if (selectedDiff !== 'Mixed') filtered = filtered.filter(p =>
      p.difficulty === selectedDiff || p.difficulty?.toLowerCase() === selectedDiff?.toLowerCase()
    );
    if (selectedCat !== 'Mixed') filtered = filtered.filter(p => p.category === selectedCat);
    if (filtered.length < 3) filtered = pool; // fallback to full pool if filter is too restrictive

    const available = excludeDone('prompt', filtered);
    if (available.length === 0) {
      setSessionMsg("You've aced every available challenge here (scored 70%+). Try another category or difficulty.");
      return;
    }
    setSessionMsg('');
    const shuffled = [...available].sort(() => Math.random() - 0.5).slice(0, Math.min(3, available.length));
    setQueue(shuffled);
    setCurrentIdx(0);
    setUserPrompt('');
    setScores({});
    setRevealed(false);
    setJudging(false);
    setJudgeResult(null);
    setUsedHeuristic(false);
    setResults([]);
    setShowModel(false);
    setShowMistakes(false);
    setShowImproved(false);
    setCorrectStreak(0);
    setBestStreak(0);
    setTotalXPEarned(0);
    setPhase('playing');
  }, [selectedDiff, selectedCat]);

  const handleSubmit = useCallback(async () => {
    if (!current || !userPrompt.trim() || judging) return;
    setJudging(true);

    let result = null;
    try {
      result = await judgePrompt({ challenge: current, rubric: current.rubric, modelAnswer: current.modelPrompt, userPrompt });
    } catch (e) {
      result = null;
    }

    const heuristic = !result;
    const computedScores = result ? result.scores : autoScore(userPrompt, current.rubric);
    const totalScore = Object.values(computedScores).reduce((a, b) => a + b, 0);
    const maxScore = Object.values(current.rubric).reduce((a, r) => a + r.max, 0);
    const pct = maxScore ? Math.round((totalScore / maxScore) * 100) : 0;
    const passed = pct >= 70;
    const questionXP = itemXP(current.difficulty || selectedDiff, maxScore ? totalScore / maxScore : 0, correctStreak);
    const newStreak = passed ? correctStreak + 1 : 0;

    // "Correct" for prompt = a 70%+ prompt → lock it out of future sessions
    if (passed) markProblemCorrect('prompt', current, { score: pct });

    setScores(computedScores);
    setJudgeResult(result);
    setUsedHeuristic(heuristic);
    setCorrectStreak(newStreak);
    setBestStreak(prev => Math.max(prev, newStreak));
    setTotalXPEarned(prev => prev + questionXP);
    setResults(prev => [...prev, { challenge: current, scores: computedScores, totalScore, maxScore, pct, xp: questionXP, usedHeuristic: heuristic }]);
    setJudging(false);
    setRevealed(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [current, userPrompt, judging, correctStreak, selectedDiff]);

  const handleNext = useCallback(() => {
    if (currentIdx + 1 >= queue.length) {
      const avgScore = results.length > 0 ? Math.round(results.reduce((a, r) => a + r.pct, 0) / results.length) : 0;
      const xp = totalXPEarned;
      addXP(xp);
      recordGameResult('prompt', { type: 'prompt', avgScore, xpEarned: xp, total: results.length, bestStreak });
      onComplete && onComplete({ score: avgScore, xp });
      setPhase('result');
    } else {
      setCurrentIdx(i => i + 1);
      setUserPrompt('');
      setScores({});
      setRevealed(false);
      setJudging(false);
      setJudgeResult(null);
      setUsedHeuristic(false);
      setShowModel(false);
      setShowMistakes(false);
      setShowImproved(false);
    }
  }, [currentIdx, queue.length, results, addXP, recordGameResult, onComplete, totalXPEarned, bestStreak]);

  // ── Select screen ────────────────────────────────────────────────
  if (phase === 'select') {
    return (
      <div style={{ maxWidth: 600, margin: '0 auto' }}>
        <div className="glass-card" style={{ padding: 32 }}>
          <h2 style={{ fontFamily: '"Instrument Serif", serif', fontSize: 28, color: '#E2E8F0', marginBottom: 8 }}>
            Prompt Engineering Challenge
          </h2>
          <p style={{ color: 'rgba(226,232,240,0.6)', fontSize: 14, marginBottom: 28, lineHeight: 1.6 }}>
            Write AI prompts for real consulting tasks. An AI judge scores your prompt on Specificity, Structure, and Actionability, tells you what you did right and missed, and rewrites your own prompt to close the gap.
          </p>

          <div style={{ marginBottom: 20 }}>
            <div style={{ fontSize: 12, color: 'rgba(226,232,240,0.5)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 12 }}>
              Category
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {['Mixed', 'Research', 'Analysis', 'Communication', 'Creative'].map(c => (
                <button key={c} onClick={() => setSelectedCat(c)} style={{
                  padding: '10px 14px', borderRadius: 8, cursor: 'pointer', fontSize: 13, fontWeight: 500, textAlign: 'left',
                  background: selectedCat === c ? 'rgba(31,193,161,0.15)' : 'rgba(255,255,255,0.04)',
                  border: `1px solid ${selectedCat === c ? 'rgba(31,193,161,0.4)' : 'rgba(255,255,255,0.08)'}`,
                  color: selectedCat === c ? '#1FC1A1' : 'rgba(226,232,240,0.7)',
                }}>
                  {c === 'Mixed' ? '🎲 Mixed (All)' : c}
                </button>
              ))}
            </div>
          </div>

          <div style={{ marginBottom: 24 }}>
            <div style={{ fontSize: 12, color: 'rgba(226,232,240,0.5)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 12 }}>
              Difficulty
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {['Easy', 'Medium', 'Hard'].map(d => (
                <button key={d} onClick={() => setSelectedDiff(d)} style={{
                  flex: 1, padding: 10, borderRadius: 8, cursor: 'pointer', fontSize: 12,
                  background: selectedDiff === d ? 'rgba(31,193,161,0.15)' : 'rgba(255,255,255,0.04)',
                  border: `1px solid ${selectedDiff === d ? 'rgba(31,193,161,0.4)' : 'rgba(255,255,255,0.08)'}`,
                  color: selectedDiff === d ? '#1FC1A1' : 'rgba(226,232,240,0.6)',
                }}>
                  {d}
                </button>
              ))}
            </div>
          </div>

          <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 10, padding: 16, marginBottom: 24, fontSize: 13, color: 'rgba(226,232,240,0.6)', lineHeight: 1.6 }}>
            <div style={{ fontWeight: 600, color: '#E2E8F0', marginBottom: 8 }}>How it works</div>
            <div>1. Read the consulting task description</div>
            <div>2. Write your best AI prompt for that task</div>
            <div>3. Click <strong style={{ color: '#1FC1A1' }}>Score my prompt</strong> — an AI judge grades it against the rubric</div>
            <div>4. Adjust scores if you disagree, then compare with the expert model prompt</div>
          </div>

          {sessionMsg && (
            <div style={{ background: 'rgba(229,162,46,0.08)', border: '1px solid rgba(229,162,46,0.25)', borderRadius: 10, padding: 14, marginBottom: 16, fontSize: 13, color: '#E5A22E', lineHeight: 1.5 }}>
              ✓ {sessionMsg}
            </div>
          )}

          <button className="btn-primary" style={{ width: '100%', padding: 14, fontSize: 15 }} onClick={startSession}>
            Start Challenge →
          </button>
        </div>
      </div>
    );
  }

  // ── Result screen ────────────────────────────────────────────────
  if (phase === 'result') {
    const avgScore = results.length > 0
      ? Math.round(results.reduce((a, r) => a + r.pct, 0) / results.length)
      : 0;

    return (
      <div style={{ maxWidth: 600, margin: '0 auto' }}>
        <div className="glass-card" style={{ padding: 32 }}>
          <div style={{ textAlign: 'center', marginBottom: 28 }}>
            <Trophy size={40} color="#E5A22E" style={{ marginBottom: 12 }} />
            <h2 style={{ fontFamily: '"Instrument Serif", serif', fontSize: 28, color: '#E2E8F0', marginBottom: 16 }}>
              Challenge Complete
            </h2>
            <div style={{
              fontFamily: '"JetBrains Mono", monospace', fontSize: 52, fontWeight: 700,
              color: avgScore >= 80 ? '#2FB186' : avgScore >= 70 ? '#1FC1A1' : avgScore >= 40 ? '#E5A22E' : '#DE5E5E',
            }}>
              {avgScore}%
            </div>
            <div style={{ fontSize: 14, color: 'rgba(226,232,240,0.5)', marginTop: 4 }}>average prompt score</div>
            <div style={{ display: 'flex', gap: 16, justifyContent: 'center', marginTop: 12, flexWrap: 'wrap' }}>
              <div style={{ fontSize: 13, color: '#E5A22E', fontWeight: 600 }}>🔥 Best streak: {bestStreak}</div>
              <div style={{ fontSize: 13, color: '#1FC1A1', fontWeight: 600 }}>+{totalXPEarned} XP earned</div>
            </div>
          </div>

          <div style={{ marginBottom: 24 }}>
            {results.map((r, i) => (
              <div key={i} style={{
                padding: '14px', background: 'rgba(255,255,255,0.03)', borderRadius: 8, marginBottom: 8,
                border: '1px solid rgba(255,255,255,0.07)',
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: '#E2E8F0' }}>{r.challenge.title}</div>
                  <div style={{
                    fontFamily: '"JetBrains Mono", monospace', fontSize: 18, fontWeight: 700,
                    color: r.pct >= 80 ? '#2FB186' : r.pct >= 70 ? '#1FC1A1' : r.pct >= 40 ? '#E5A22E' : '#DE5E5E',
                  }}>
                    {r.pct}%
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  {Object.entries(r.challenge.rubric).map(([key, item]) => (
                    <div key={key} style={{ fontSize: 11, color: 'rgba(226,232,240,0.5)' }}>
                      {key}: <span style={{ color: '#1FC1A1', fontWeight: 600 }}>{r.scores[key] || 0}/{item.max}</span>
                    </div>
                  ))}
                  {r.usedHeuristic && <HeuristicBadge />}
                </div>
              </div>
            ))}
          </div>

          <button className="btn-secondary" style={{ width: '100%' }} onClick={() => setPhase('select')}>
            <RotateCcw size={14} style={{ marginRight: 6 }} /> Practice Again
          </button>
        </div>
      </div>
    );
  }

  if (!current) return null;

  // ── Playing screen ───────────────────────────────────────────────
  const catColor = CATEGORY_COLORS[current.category] || '#1FC1A1';
  const totalPossible = Object.values(current.rubric).reduce((a, r) => a + r.max, 0);
  const currentScore = Object.values(scores).reduce((a, b) => a + b, 0);
  const scorePct = totalPossible ? Math.round((currentScore / totalPossible) * 100) : 0;

  return (
    <div style={{ maxWidth: 860, margin: '0 auto' }}>
      {/* Progress bar */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 16 }}>
        {queue.map((_, i) => (
          <div key={i} style={{
            flex: 1, height: 4, borderRadius: 2,
            background: i < currentIdx ? catColor : i === currentIdx ? catColor : 'rgba(255,255,255,0.1)',
            opacity: i < currentIdx ? 0.5 : i === currentIdx ? 1 : 0.2,
          }} />
        ))}
      </div>

      {/* Task card */}
      <div className="glass-card" style={{ padding: 24, marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 16, flexWrap: 'wrap' }}>
          <span style={{
            fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 4,
            background: `${catColor}20`, color: catColor, border: `1px solid ${catColor}30`,
            textTransform: 'uppercase', letterSpacing: '0.05em',
          }}>
            {current.category}
          </span>
          <span className={`tag tag-${current.difficulty === 'Easy' ? 'green' : current.difficulty === 'Medium' ? 'amber' : 'red'}`}>
            {current.difficulty}
          </span>
          <MultiplierBadge streak={correctStreak} />
          <span style={{ fontSize: 11, color: 'rgba(226,232,240,0.4)', marginLeft: 'auto' }}>
            {currentIdx + 1} / {queue.length}
          </span>
        </div>

        <h3 style={{ fontFamily: '"Instrument Serif", serif', fontSize: 22, color: '#E2E8F0', marginBottom: 12 }}>
          {current.title}
        </h3>

        <div style={{
          background: `${catColor}08`, borderRadius: 10, padding: 16,
          borderLeft: `3px solid ${catColor}50`, marginBottom: 20,
        }}>
          <div style={{ fontSize: 11, color: catColor, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6, fontWeight: 600 }}>
            Your Task
          </div>
          <p style={{ fontSize: 14, color: 'rgba(226,232,240,0.85)', lineHeight: 1.7, margin: 0 }}>
            {current.task}
          </p>
        </div>

        {/* Prompt textarea */}
        <label style={{ fontSize: 12, color: 'rgba(226,232,240,0.5)', textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: 8 }}>
          Write Your AI Prompt
        </label>
        <textarea
          className="input-field"
          rows={revealed ? 6 : 10}
          placeholder={`Write a detailed, specific prompt that would get a high-quality result for this consulting task...\n\nTip: Start with a role ("You are a..."), specify the output format, set constraints, and request the exact deliverable you need.`}
          value={userPrompt}
          onChange={e => !revealed && setUserPrompt(e.target.value)}
          style={{ resize: 'vertical', fontFamily: 'inherit', fontSize: 13.5, lineHeight: 1.6, opacity: revealed ? 0.75 : 1 }}
        />

        {!revealed && (
          <button
            className="btn-primary"
            style={{ width: '100%', padding: 14, marginTop: 12, fontSize: 14, opacity: (userPrompt.trim().length > 20 && !judging) ? 1 : 0.5, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
            onClick={handleSubmit}
            disabled={userPrompt.trim().length <= 20 || judging}
          >
            {judging ? (
              <>
                <Loader2 size={16} className="spin" style={{ animation: 'spin 1s linear infinite' }} />
                Judging your prompt…
              </>
            ) : (
              <>⚡ Score My Prompt</>
            )}
          </button>
        )}

        {!revealed && !judging && userPrompt.trim().length <= 20 && userPrompt.trim().length > 0 && (
          <div style={{ fontSize: 12, color: 'rgba(226,232,240,0.4)', textAlign: 'center', marginTop: 8 }}>
            Write at least 20 characters to submit
          </div>
        )}
      </div>

      {/* Results panel — shown after submit */}
      {revealed && (
        <>
          {/* Score summary */}
          <div className="glass-card" style={{ padding: 24, marginBottom: 16, border: `1px solid ${scorePct >= 70 ? 'rgba(31,193,161,0.25)' : 'rgba(229,162,46,0.25)'}` }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
              <div>
                <div style={{ fontSize: 11, color: '#1FC1A1', textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 600, marginBottom: 4 }}>
                  Prompt Score
                </div>
                <div style={{ fontFamily: '"Instrument Serif", serif', fontSize: 20, color: '#E2E8F0' }}>
                  Adjust if you disagree, then continue
                </div>
                {usedHeuristic && <div style={{ marginTop: 8 }}><HeuristicBadge /></div>}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
                <div style={{
                  fontFamily: '"JetBrains Mono", monospace', fontSize: 36, fontWeight: 700, lineHeight: 1,
                  color: scorePct >= 80 ? '#2FB186' : scorePct >= 70 ? '#1FC1A1' : scorePct >= 40 ? '#E5A22E' : '#DE5E5E',
                }}>
                  {scorePct}%
                </div>
                <FeedbackBadge pct={scorePct} />
              </div>
            </div>

            {/* Rubric bars — editable */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              {Object.entries(current.rubric).map(([key, item]) => (
                <ScoreBar
                  key={key}
                  label={key}
                  description={item.description}
                  value={scores[key] || 0}
                  max={item.max}
                  onChange={val => setScores(prev => ({ ...prev, [key]: val }))}
                />
              ))}
            </div>
          </div>

          {/* AI judge feedback — did right / missed / add next */}
          {judgeResult && (
            <div className="glass-card" style={{ padding: 24, marginBottom: 16 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 20 }}>
                <JudgeColumn title="Did Right" color="#2FB186" items={judgeResult.didRight} />
                <JudgeColumn title="Missed" color="#E5A22E" items={judgeResult.missed} />
                <JudgeColumn title="Add Next" color="#5C8FE0" items={judgeResult.addNext} />
              </div>
            </div>
          )}

          {/* Improved rewrite of the user's own prompt */}
          {judgeResult?.improved && (
            <div className="glass-card" style={{ overflow: 'hidden', marginBottom: 16 }}>
              <button
                onClick={() => setShowImproved(v => !v)}
                style={{
                  width: '100%', padding: '14px 20px',
                  background: showImproved ? 'rgba(153,123,224,0.1)' : 'rgba(153,123,224,0.05)',
                  border: 'none', cursor: 'pointer', display: 'flex', justifyContent: 'space-between',
                  alignItems: 'center', color: '#997BE0', fontSize: 13, fontWeight: 600,
                }}
              >
                <span>✏️ Your Prompt, Improved</span>
                {showImproved ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
              {showImproved && (
                <div style={{ padding: '16px 20px', background: 'rgba(0,0,0,0.3)', borderTop: '1px solid rgba(153,123,224,0.15)' }}>
                  <pre style={{
                    fontFamily: '"JetBrains Mono", monospace', fontSize: 12.5,
                    color: 'rgba(226,232,240,0.85)', whiteSpace: 'pre-wrap', lineHeight: 1.7, margin: 0,
                  }}>
                    {judgeResult.improved}
                  </pre>
                </div>
              )}
            </div>
          )}

          {/* Model prompt comparison */}
          <div className="glass-card" style={{ overflow: 'hidden', marginBottom: 16 }}>
            <button
              onClick={() => setShowModel(v => !v)}
              style={{
                width: '100%', padding: '14px 20px',
                background: showModel ? 'rgba(31,193,161,0.1)' : 'rgba(31,193,161,0.05)',
                border: 'none', cursor: 'pointer', display: 'flex', justifyContent: 'space-between',
                alignItems: 'center', color: '#1FC1A1', fontSize: 13, fontWeight: 600,
              }}
            >
              <span>⭐ Compare with Expert Prompt</span>
              {showModel ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
            {showModel && (
              <div style={{ padding: '16px 20px', background: 'rgba(0,0,0,0.3)', borderTop: '1px solid rgba(31,193,161,0.15)' }}>
                <pre style={{
                  fontFamily: '"JetBrains Mono", monospace', fontSize: 12.5,
                  color: 'rgba(226,232,240,0.85)', whiteSpace: 'pre-wrap', lineHeight: 1.7, margin: 0,
                }}>
                  {current.modelPrompt}
                </pre>
              </div>
            )}
          </div>

          {/* Common mistakes */}
          {!!(current.commonMistakes || []).length && (
            <div className="glass-card" style={{ overflow: 'hidden', marginBottom: 16 }}>
              <button
                onClick={() => setShowMistakes(v => !v)}
                style={{
                  width: '100%', padding: '12px 20px',
                  background: 'rgba(222,94,94,0.05)', border: 'none', cursor: 'pointer',
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  color: '#DE5E5E', fontSize: 12, fontWeight: 600,
                }}
              >
                Common Mistakes to Avoid
                {showMistakes ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              </button>
              {showMistakes && (
                <div style={{ padding: '12px 20px', background: 'rgba(0,0,0,0.2)', borderTop: '1px solid rgba(222,94,94,0.1)' }}>
                  {(current.commonMistakes || []).map((m, i) => (
                    <div key={i} style={{
                      fontSize: 12.5, color: 'rgba(226,232,240,0.75)', lineHeight: 1.6, marginBottom: 6,
                      display: 'flex', gap: 8, alignItems: 'flex-start',
                    }}>
                      <span style={{ color: '#DE5E5E', fontWeight: 700, flexShrink: 0, marginTop: 1 }}>✗</span>
                      {m}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Next button */}
          <button className="btn-primary" style={{ width: '100%', padding: 14, fontSize: 14 }} onClick={handleNext}>
            {currentIdx + 1 >= queue.length ? 'See Final Results →' : 'Next Challenge →'}
          </button>
        </>
      )}
    </div>
  );
}
