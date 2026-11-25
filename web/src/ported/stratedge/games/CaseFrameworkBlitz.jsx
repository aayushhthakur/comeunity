import { useState, useEffect, useRef, useCallback } from 'react';
import { CheckCircle, XCircle, Clock, Zap, ChevronRight, RotateCcw, Trophy, Flame, Link2, AlertTriangle, HelpCircle } from 'lucide-react';
import { scenarios } from '../data/scenarios';
import { useApp } from '../context/AppContext';
import { getWeeklyCachedContent } from '../lib/weeklyContentCache';
import { excludeDone, markProblemCorrect } from '../lib/braingamesDone';
import { matchElements, normalizeTokens } from '../lib/reasoningMatch';
import { itemXP, streakBonus } from '../lib/xpModel';
import { excludeLeaking } from '../lib/caseLeakage';

const DIFFICULTY_COLORS = { Easy: '#2FB186', Medium: '#E5A22E', Hard: '#DE5E5E' };
const TIME_LIMITS = { Easy: 45, Medium: 35, Hard: 25 };

function MultiplierBadge({ streak, bonus }) {
  if (streak === 0) return null;
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 5,
      padding: '4px 10px', borderRadius: 20,
      background: 'rgba(229,162,46,0.12)',
      border: '1px solid rgba(229,162,46,0.3)',
      animation: streak > 0 ? 'pulse 1.5s ease infinite' : 'none',
    }}>
      <Flame size={13} color="#E5A22E" />
      <span style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 12, fontWeight: 700, color: '#E5A22E' }}>
        {streak} streak · {bonus.toFixed(2)}× XP
      </span>
    </div>
  );
}

function ScoreDisplay({ score, maxScore }) {
  const pct = Math.round((score / maxScore) * 100);
  const color = pct >= 80 ? '#2FB186' : pct >= 60 ? '#E5A22E' : '#DE5E5E';
  return (
    <div style={{ textAlign: 'center' }}>
      <div style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 48, fontWeight: 700, color, lineHeight: 1 }}>
        {score}
      </div>
      <div style={{ fontSize: 14, color: 'rgba(226,232,240,0.5)' }}>out of {maxScore}</div>
    </div>
  );
}

// expectedBranches, with a fallback for cached weeks / static seed data that
// only carry the older benchmarkBranches: string[] shape.
function getExpectedBranches(scenario) {
  if (!scenario) return [];
  if (Array.isArray(scenario.expectedBranches) && scenario.expectedBranches.length) {
    return scenario.expectedBranches;
  }
  return (scenario.benchmarkBranches || []).map(b => ({ canonical: b, aliases: [], keywords: normalizeTokens(b) }));
}

export default function CaseFrameworkBlitz({ difficulty = 'Mixed', onComplete }) {
  const { addXP, recordGameResult } = useApp();
  const [phase, setPhase] = useState('select');
  const [selectedDiff, setSelectedDiff] = useState(difficulty === 'Mixed' ? 'Easy' : difficulty);
  const [scenarioQueue, setScenarioQueue] = useState([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedFramework, setSelectedFramework] = useState(null);
  const [branches, setBranches] = useState(['', '', '', '']);
  const [timeLeft, setTimeLeft] = useState(45);
  const [timerRunning, setTimerRunning] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [scores, setScores] = useState([]);
  const [correctStreak, setCorrectStreak] = useState(0);
  const [totalXPEarned, setTotalXPEarned] = useState(0);
  const [sessionMsg, setSessionMsg] = useState('');
  const timerRef = useRef(null);

  const currentScenario = scenarioQueue[currentIdx];
  const timeLimit = currentScenario ? TIME_LIMITS[currentScenario.difficulty] || TIME_LIMITS[selectedDiff] : 45;
  const bonus = streakBonus(correctStreak);
  const expectedBranches = getExpectedBranches(currentScenario);
  // Recomputed at render time from `branches` (unchanged since reveal) — same
  // pure inputs handleReveal used, so this always matches what was scored.
  const tree = revealed && currentScenario ? matchElements(branches, expectedBranches, { threshold: 0.4 }) : null;

  const startSession = useCallback(() => {
    const groqScenarios = getWeeklyCachedContent(`case_${selectedDiff}`) || getWeeklyCachedContent('case_Mixed') || [];
    const rawPool = groqScenarios.length >= 5
      ? groqScenarios
      : [...groqScenarios, ...scenarios].filter((s, i, arr) => arr.findIndex(x => x.id === s.id) === i);
    // Serve-time leakage guard — drop any scenario that names its own correct
    // framework before the existing difficulty/volume fallback runs.
    const pool = excludeLeaking(rawPool);
    const filtered = pool.filter(s =>
      selectedDiff === 'Mixed' || s.difficulty === selectedDiff || s.difficulty?.toLowerCase() === selectedDiff?.toLowerCase()
    );
    const source = filtered.length >= 5 ? filtered : pool;
    const available = excludeDone('case', source);
    if (available.length === 0) {
      setSessionMsg("You've cleared every available scenario at this difficulty. Tap Refresh in the Arena to generate fresh ones.");
      return;
    }
    setSessionMsg('');
    const shuffled = [...available].sort(() => Math.random() - 0.5).slice(0, 5);

    setScenarioQueue(shuffled);
    setCurrentIdx(0);
    setSelectedFramework(null);
    setBranches(['', '', '', '']);
    setTimeLeft(TIME_LIMITS[selectedDiff] || 45);
    setTimerRunning(true);
    setRevealed(false);
    setScores([]);
    setCorrectStreak(0);
    setTotalXPEarned(0);
    setPhase('playing');
  }, [selectedDiff]);

  // Timer
  useEffect(() => {
    if (timerRunning && timeLeft > 0) {
      timerRef.current = setTimeout(() => setTimeLeft(t => t - 1), 1000);
    } else if (timerRunning && timeLeft === 0) {
      setTimerRunning(false);
      if (!revealed) handleReveal(true);
    }
    return () => clearTimeout(timerRef.current);
  }, [timerRunning, timeLeft]);

  const handleReveal = useCallback((timedOut = false) => {
    if (!currentScenario) return;
    setTimerRunning(false);
    setRevealed(true);

    const isCorrect = selectedFramework === currentScenario.correctFramework;
    const expected = getExpectedBranches(currentScenario);
    const branchTree = matchElements(branches, expected, { threshold: 0.4 });
    const meceP = branchTree.duplicates.length * 0.1;
    const structureScore = Math.max(0, branchTree.coverage - meceP);

    const frameworkPoints = isCorrect ? 30 : 0;
    const branchPoints = Math.round(structureScore * 60);
    const timeScore = timedOut ? 0 : Math.round((timeLeft / timeLimit) * 10);
    const rawScore = frameworkPoints + branchPoints + timeScore;

    // Mastery gate: framework alone no longer retires a scenario — the tree
    // must clear a real bar too, protecting the skill radar downstream.
    if (isCorrect && structureScore >= 0.5) {
      markProblemCorrect('case', currentScenario, { score: rawScore, structureScore });
    }

    // Reasoning-first quality: majority weight on the tree, not the label.
    const quality = 0.3 * (isCorrect ? 1 : 0) + 0.7 * structureScore;
    const questionXP = itemXP(currentScenario.difficulty || selectedDiff, quality, correctStreak);

    setScores(prev => [...prev, {
      scenario: currentScenario,
      score: rawScore,
      maxScore: 100,
      isCorrect,
      structureScore,
      timedOut,
      xpEarned: questionXP,
      bonusUsed: streakBonus(correctStreak),
    }]);

    if (isCorrect) {
      setCorrectStreak(s => s + 1);
    } else {
      setCorrectStreak(0);
    }
    setTotalXPEarned(prev => prev + questionXP);
  }, [currentScenario, selectedFramework, branches, timeLeft, timeLimit, correctStreak, selectedDiff]);

  const handleNext = useCallback(() => {
    if (currentIdx + 1 >= scenarioQueue.length) {
      const totalScore = scores.reduce((a, s) => a + s.score, 0);
      const maxScore = scores.length * 100;
      const pct = Math.round((totalScore / maxScore) * 100);

      addXP(totalXPEarned);
      recordGameResult('caseFramework', {
        type: 'caseFramework',
        difficulty: selectedDiff,
        score: pct,
        xpEarned: totalXPEarned,
        correctCount: scores.filter(s => s.isCorrect).length,
        total: scores.length,
      });
      onComplete && onComplete({ score: pct, xp: totalXPEarned });
      setPhase('result');
    } else {
      setCurrentIdx(i => i + 1);
      setSelectedFramework(null);
      setBranches(['', '', '', '']);
      setTimeLeft(timeLimit);
      setTimerRunning(true);
      setRevealed(false);
    }
  }, [currentIdx, scenarioQueue.length, scores, selectedDiff, addXP, recordGameResult, onComplete, timeLimit, totalXPEarned]);

  const timerColor = timeLeft > timeLimit * 0.6 ? '#2FB186' : timeLeft > timeLimit * 0.3 ? '#E5A22E' : '#DE5E5E';

  // ── SELECT PHASE ──────────────────────────────────────────────────────────────
  if (phase === 'select') {
    return (
      <div style={{ maxWidth: 600, margin: '0 auto' }}>
        <div className="glass-card" style={{ padding: 32 }}>
          <h2 style={{ fontFamily: '"Instrument Serif", serif', fontSize: 28, color: '#E2E8F0', marginBottom: 8 }}>
            Case Framework Blitz
          </h2>
          <p style={{ color: 'rgba(226,232,240,0.6)', fontSize: 14, marginBottom: 28, lineHeight: 1.6 }}>
            Read a business scenario, identify the right framework, and structure your issue tree. 5 questions per session.
          </p>

          <div style={{ marginBottom: 24 }}>
            <div style={{ fontSize: 12, color: 'rgba(226,232,240,0.5)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 12 }}>
              Select Difficulty
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              {['Easy', 'Medium', 'Hard'].map(d => (
                <button key={d} onClick={() => setSelectedDiff(d)} style={{
                  flex: 1, padding: '10px', borderRadius: 8, cursor: 'pointer',
                  background: selectedDiff === d ? `${DIFFICULTY_COLORS[d]}20` : 'rgba(255,255,255,0.04)',
                  border: `1px solid ${selectedDiff === d ? DIFFICULTY_COLORS[d] : 'rgba(255,255,255,0.08)'}`,
                  color: selectedDiff === d ? DIFFICULTY_COLORS[d] : 'rgba(226,232,240,0.6)',
                  fontWeight: 600, fontSize: 13, transition: 'all 0.2s',
                }}>
                  {d}
                  <div style={{ fontSize: 11, fontWeight: 400, marginTop: 3, opacity: 0.7 }}>{TIME_LIMITS[d]}s limit</div>
                </button>
              ))}
            </div>
          </div>

          {/* Streak bonus explanation */}
          <div style={{ background: 'rgba(229,162,46,0.06)', border: '1px solid rgba(229,162,46,0.15)', borderRadius: 10, padding: 16, marginBottom: 24 }}>
            <div style={{ fontWeight: 600, color: '#E5A22E', fontSize: 13, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Flame size={14} color="#E5A22E" /> Streak Bonus
            </div>
            <div style={{ fontSize: 12, color: 'rgba(226,232,240,0.6)', lineHeight: 1.6 }}>
              A small bonus for consecutive correct framework picks — up to <strong style={{ color: '#E5A22E' }}>1.3×</strong>. Most of your XP comes from the quality of your issue tree, not the streak.
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              {[0, 1, 2, 3, 4, 5].map(s => (
                <div key={s} style={{ textAlign: 'center', flex: 1 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: s === 0 ? 'rgba(226,232,240,0.4)' : '#E5A22E', fontFamily: '"JetBrains Mono", monospace' }}>
                    {streakBonus(s).toFixed(2)}×
                  </div>
                  <div style={{ fontSize: 10, color: 'rgba(226,232,240,0.3)' }}>{s} streak</div>
                </div>
              ))}
            </div>
          </div>

          <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 10, padding: 16, marginBottom: 24, fontSize: 13, color: 'rgba(226,232,240,0.6)' }}>
            <div style={{ fontWeight: 600, color: '#E2E8F0', marginBottom: 8 }}>Scoring per question</div>
            <div>Framework identification: <span style={{ color: '#1FC1A1' }}>+30 pts</span></div>
            <div>Issue tree (coverage, MECE-penalized): <span style={{ color: '#1FC1A1' }}>up to +60 pts</span></div>
            <div>Speed bonus: <span style={{ color: '#1FC1A1' }}>up to +10 pts</span></div>
            <div style={{ marginTop: 6 }}>XP = base(difficulty) × quality (30% framework + 70% tree) × streak bonus</div>
          </div>

          {sessionMsg && (
            <div style={{ background: 'rgba(229,162,46,0.08)', border: '1px solid rgba(229,162,46,0.25)', borderRadius: 10, padding: 14, marginBottom: 16, fontSize: 13, color: '#E5A22E', lineHeight: 1.5 }}>
              ✓ {sessionMsg}
            </div>
          )}

          <button className="btn-primary" style={{ width: '100%', padding: '14px', fontSize: 15 }} onClick={startSession}>
            Start Session →
          </button>
        </div>
      </div>
    );
  }

  // ── RESULT PHASE ──────────────────────────────────────────────────────────────
  if (phase === 'result') {
    const total = scores.reduce((a, s) => a + s.score, 0);
    const max = scores.length * 100;
    const pct = Math.round((total / max) * 100);
    const correct = scores.filter(s => s.isCorrect).length;
    const bestStreak = scores.reduce((best, _, i, arr) => {
      let streak = 0;
      for (let j = 0; j <= i; j++) if (arr[j].isCorrect) streak++; else streak = 0;
      return Math.max(best, streak);
    }, 0);

    return (
      <div style={{ maxWidth: 600, margin: '0 auto' }}>
        <div className="glass-card" style={{ padding: 32 }}>
          <div style={{ textAlign: 'center', marginBottom: 28 }}>
            <Trophy size={40} color="#E5A22E" style={{ marginBottom: 12 }} />
            <h2 style={{ fontFamily: '"Instrument Serif", serif', fontSize: 28, color: '#E2E8F0', marginBottom: 8 }}>
              Session Complete
            </h2>
            <ScoreDisplay score={total} maxScore={max} />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 24 }}>
            {[
              { label: 'Correct', value: `${correct}/${scores.length}`, color: '#2FB186' },
              { label: 'Score', value: `${pct}%`, color: '#1FC1A1' },
              { label: 'XP Earned', value: `+${totalXPEarned}`, color: '#E5A22E' },
              { label: 'Best streak', value: `${bestStreak}🔥`, color: '#E5A22E' },
            ].map(s => (
              <div key={s.label} style={{ textAlign: 'center', padding: 12, background: 'rgba(255,255,255,0.04)', borderRadius: 8 }}>
                <div style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 18, color: s.color, fontWeight: 700 }}>{s.value}</div>
                <div style={{ fontSize: 10, color: 'rgba(226,232,240,0.5)', marginTop: 3 }}>{s.label}</div>
              </div>
            ))}
          </div>

          <div style={{ marginBottom: 24 }}>
            {scores.map((s, i) => (
              <div key={i} style={{
                display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px',
                background: 'rgba(255,255,255,0.03)', borderRadius: 8, marginBottom: 8,
                border: `1px solid ${s.isCorrect ? 'rgba(47,177,134,0.15)' : 'rgba(222,94,94,0.15)'}`,
              }}>
                {s.isCorrect ? <CheckCircle size={16} color="#2FB186" /> : <XCircle size={16} color="#DE5E5E" />}
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, color: '#E2E8F0', fontWeight: 500 }}>
                    {s.scenario.correctFramework}
                  </div>
                  <div style={{ fontSize: 11, color: 'rgba(226,232,240,0.5)' }}>
                    Score: {s.score}/100 · tree {Math.round(s.structureScore * 100)}% · {s.bonusUsed.toFixed(2)}× streak · +{s.xpEarned} XP
                  </div>
                </div>
                <span className={`tag tag-${s.scenario.difficulty === 'Easy' ? 'green' : s.scenario.difficulty === 'Medium' ? 'amber' : 'red'}`}>
                  {s.scenario.difficulty}
                </span>
              </div>
            ))}
          </div>

          <button className="btn-secondary" style={{ width: '100%' }} onClick={() => setPhase('select')}>
            <RotateCcw size={14} style={{ marginRight: 6 }} /> Play Again
          </button>
        </div>
      </div>
    );
  }

  if (!currentScenario) return null;

  // ── PLAYING PHASE ─────────────────────────────────────────────────────────────
  return (
    <div style={{ maxWidth: 800, margin: '0 auto' }}>
      {/* Top bar: progress + streak + timer */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          {scenarioQueue.map((_, i) => (
            <div key={i} style={{
              width: 28, height: 4, borderRadius: 2,
              background: i < currentIdx ? '#1FC1A1' : i === currentIdx ? '#1FC1A1' : 'rgba(255,255,255,0.1)',
              opacity: i === currentIdx ? 1 : i < currentIdx ? 0.7 : 0.3,
            }} />
          ))}
        </div>

        <MultiplierBadge streak={correctStreak} bonus={bonus} />

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Clock size={14} color={timerColor} />
          <span style={{
            fontFamily: '"JetBrains Mono", monospace',
            fontSize: 20, fontWeight: 700, color: timerColor, minWidth: 32, textAlign: 'right',
          }}>
            {timeLeft}s
          </span>
        </div>
      </div>

      <div className="glass-card" style={{ padding: 28, marginBottom: 16 }}>
        {/* Header — show difficulty and question number ONLY, NOT the title (title reveals the answer) */}
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 20 }}>
          <span className={`tag tag-${currentScenario.difficulty === 'Easy' ? 'green' : currentScenario.difficulty === 'Medium' ? 'amber' : 'red'}`}>
            {currentScenario.difficulty}
          </span>
          <span style={{ fontSize: 11, color: 'rgba(226,232,240,0.4)' }}>
            Q{currentIdx + 1} of {scenarioQueue.length}
          </span>
          <span style={{ marginLeft: 'auto', fontSize: 12, color: 'rgba(226,232,240,0.4)', fontWeight: 600 }}>
            up to {itemXP(currentScenario.difficulty || selectedDiff, 1, correctStreak)} XP
          </span>
        </div>

        {/* Scenario text only — no title that gives the answer away */}
        <p style={{ fontSize: 14, color: 'rgba(226,232,240,0.8)', lineHeight: 1.75, marginBottom: 24,
          padding: 16, background: 'rgba(255,255,255,0.03)', borderRadius: 10,
          borderLeft: '3px solid rgba(31,193,161,0.3)',
        }}>
          {currentScenario.scenario}
        </p>

        {!revealed && (
          <>
            <div style={{ fontSize: 12, color: 'rgba(226,232,240,0.5)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 12 }}>
              Select the primary framework
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 20 }}>
              {currentScenario.frameworks.map(fw => (
                <button key={fw} onClick={() => !revealed && setSelectedFramework(fw)} style={{
                  padding: '10px 12px', borderRadius: 8, cursor: 'pointer', fontSize: 13, fontWeight: 500,
                  background: selectedFramework === fw ? 'rgba(31,193,161,0.15)' : 'rgba(255,255,255,0.04)',
                  border: `1px solid ${selectedFramework === fw ? 'rgba(31,193,161,0.4)' : 'rgba(255,255,255,0.08)'}`,
                  color: selectedFramework === fw ? '#1FC1A1' : 'rgba(226,232,240,0.7)',
                  transition: 'all 0.15s',
                }}>
                  {fw}
                </button>
              ))}
            </div>

            <div style={{ fontSize: 12, color: 'rgba(226,232,240,0.5)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 12 }}>
              Key branches of your issue tree
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20 }}>
              {branches.map((b, i) => (
                <input key={i} className="input-field"
                  placeholder={`Branch ${i + 1} (e.g., Revenue decline by product line)`}
                  value={b}
                  onChange={e => setBranches(prev => prev.map((v, j) => j === i ? e.target.value : v))}
                />
              ))}
            </div>

            <button className="btn-primary" style={{ width: '100%', padding: 14, fontSize: 14 }}
              onClick={() => handleReveal()} disabled={!selectedFramework}>
              Submit Answer
            </button>
          </>
        )}

        {revealed && currentScenario && (
          <div>
            {/* Correct / Wrong banner with XP earned */}
            <div style={{
              padding: 16, borderRadius: 10, marginBottom: 16,
              background: selectedFramework === currentScenario.correctFramework ? 'rgba(47,177,134,0.1)' : 'rgba(222,94,94,0.1)',
              border: `1px solid ${selectedFramework === currentScenario.correctFramework ? 'rgba(47,177,134,0.3)' : 'rgba(222,94,94,0.3)'}`,
              display: 'flex', alignItems: 'flex-start', gap: 12,
            }}>
              {selectedFramework === currentScenario.correctFramework
                ? <CheckCircle size={20} color="#2FB186" style={{ flexShrink: 0, marginTop: 1 }} />
                : <XCircle size={20} color="#DE5E5E" style={{ flexShrink: 0, marginTop: 1 }} />}
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 4, color: '#E2E8F0', display: 'flex', justifyContent: 'space-between' }}>
                  <span>
                    {selectedFramework === currentScenario.correctFramework
                      ? `✓ Correct! — ${currentScenario.correctFramework}`
                      : `✗ Correct framework: ${currentScenario.correctFramework}`}
                  </span>
                  {scores[scores.length - 1] && (
                    <span style={{ fontSize: 13, color: '#E5A22E', fontFamily: '"JetBrains Mono", monospace' }}>
                      +{scores[scores.length - 1].xpEarned} XP
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 13, color: 'rgba(226,232,240,0.7)', lineHeight: 1.6 }}>
                  {currentScenario.frameworkExplanation}
                </div>
                {currentScenario.__sourceUrl && (
                  <a href={currentScenario.__sourceUrl} target="_blank" rel="noopener noreferrer"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginTop: 8, fontSize: 12, color: '#997BE0', textDecoration: 'none' }}>
                    <Link2 size={12} /> Source — grounded in your ingested notes
                  </a>
                )}
              </div>
            </div>

            {/* Why not the others — real discrimination, the actual learning moment */}
            {Array.isArray(currentScenario.whyNotOthers) && currentScenario.whyNotOthers.length > 0 && (
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 12, color: 'rgba(226,232,240,0.5)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>
                  Why Not The Others
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {currentScenario.whyNotOthers.map((w, i) => (
                    <div key={i} style={{ fontSize: 12.5, color: 'rgba(226,232,240,0.65)', lineHeight: 1.5, padding: '8px 10px', background: 'rgba(255,255,255,0.03)', borderRadius: 6 }}>
                      <strong style={{ color: '#E2E8F0' }}>{w.framework}:</strong> {w.why}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Your issue tree, graded */}
            {tree && (
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 12, color: 'rgba(226,232,240,0.5)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>
                  Your Issue Tree — {Math.round(tree.coverage * 100)}% coverage{tree.duplicates.length > 0 ? `, ${tree.duplicates.length} MECE overlap${tree.duplicates.length > 1 ? 's' : ''}` : ''}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {branches.map((b, i) => {
                    if (!b.trim()) return null;
                    const match = tree.matches.find(m => m.userIdx === i);
                    const isDup = tree.duplicates.includes(i);
                    const color = match ? '#2FB186' : isDup ? '#E5A22E' : '#DE5E5E';
                    const Icon = match ? CheckCircle : isDup ? AlertTriangle : XCircle;
                    return (
                      <div key={i} style={{
                        display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 13, color: 'rgba(226,232,240,0.8)',
                        padding: '8px 10px', background: `${color}0d`, borderRadius: 6, borderLeft: `2px solid ${color}60`,
                      }}>
                        <Icon size={14} color={color} style={{ flexShrink: 0, marginTop: 1 }} />
                        <div>
                          <div>{b}</div>
                          {match && <div style={{ fontSize: 11, color: '#2FB186', marginTop: 2 }}>matched: {expectedBranches[match.expectedIdx]?.canonical}</div>}
                          {isDup && <div style={{ fontSize: 11, color: '#E5A22E', marginTop: 2 }}>overlaps another branch — not MECE</div>}
                          {!match && !isDup && <div style={{ fontSize: 11, color: '#DE5E5E', marginTop: 2 }}>no match</div>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* What you missed — the highest-value feedback in the game */}
            {tree && tree.missed.length > 0 && (
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 12, color: '#E5A22E', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>
                  Branches You Missed
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {tree.missed.map(ei => (
                    <div key={ei} style={{
                      display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'rgba(226,232,240,0.7)',
                      padding: '6px 10px', background: 'rgba(229,162,46,0.06)', borderRadius: 6,
                      borderLeft: '2px solid rgba(229,162,46,0.4)',
                    }}>
                      <HelpCircle size={13} color="#E5A22E" style={{ flexShrink: 0 }} />
                      {expectedBranches[ei]?.canonical}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Real case, honestly labeled */}
            {currentScenario.realCase && (
              <div style={{
                marginBottom: 16, fontSize: 12.5, lineHeight: 1.5, padding: '10px 12px',
                background: 'rgba(153,123,224,0.06)', borderRadius: 8, borderLeft: '2px solid rgba(153,123,224,0.35)',
              }}>
                <strong style={{ color: '#997BE0' }}>Based on:</strong>{' '}
                <span style={{ color: 'rgba(226,232,240,0.75)' }}>
                  {currentScenario.realCase.company} ({currentScenario.realCase.year}) — {currentScenario.realCase.situation}
                </span>
                {!currentScenario.realCase.verified && (
                  <span style={{ color: '#E5A22E', fontStyle: 'italic' }}> — from model recall, unverified</span>
                )}
              </div>
            )}

            <button className="btn-primary" style={{ width: '100%', padding: 14 }} onClick={handleNext}>
              {currentIdx + 1 >= scenarioQueue.length ? 'See results' : 'Next question →'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
