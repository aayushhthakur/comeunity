import { useState, useCallback } from 'react';
import { CheckCircle, XCircle, Trophy, RotateCcw, ChevronDown, ChevronUp, Info, Link2 } from 'lucide-react';
import { estimations } from '../data/estimations';
import { useApp } from '../context/AppContext';
import { getWeeklyCachedContent } from '../lib/weeklyContentCache';
import { excludeDone, markProblemCorrect } from '../lib/braingamesDone';
import { matchElements } from '../lib/reasoningMatch';
import { itemXP, streakBonus } from '../lib/xpModel';
import {
  splitAssumptionLines, getExpectedAssumptions, numberScore, numberTierLabel,
  formatCompact, formatBenchmarkDisplay,
} from '../lib/estimationScoring';

const DIFFICULTY_COLORS = { Easy: '#2FB186', Medium: '#E5A22E', Hard: '#DE5E5E' };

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

function BasisBadge({ basis }) {
  const grounded = basis === 'grounded';
  return (
    <span style={{
      fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 10,
      background: grounded ? 'rgba(153,123,224,0.15)' : 'rgba(100,116,139,0.15)',
      border: `1px solid ${grounded ? 'rgba(153,123,224,0.35)' : 'rgba(100,116,139,0.3)'}`,
      color: grounded ? '#997BE0' : '#94A3B8',
    }}>
      {grounded ? 'grounded in your source card' : 'model recall — indicative only'}
    </span>
  );
}

const TIER_CONFIG = {
  excellent: { color: '#2FB186', label: '🎯 In range' },
  pass: { color: '#E5A22E', label: '✓ Within 2× of range' },
  weak: { color: '#E5A22E', label: '~ Within 3× of range' },
  miss: { color: '#DE5E5E', label: '✗ Off by more than 3×' },
};

// Groq weekly questions use a different shape than static data:
// benchmarkAnswer is a raw number (+ benchmarkUnit), and there's no methodology array
// or benchmarkValue. Normalize at read time so cached weeks are fixed too.
function normalizeGroqEstimation(q) {
  const numericBenchmark = typeof q.benchmarkAnswer === 'number' ? q.benchmarkAnswer : q.benchmarkValue;
  return {
    ...q,
    category: q.category || 'Market Sizing',
    benchmarkValue: numericBenchmark,
    benchmarkAnswer: typeof q.benchmarkAnswer === 'number'
      ? `${formatCompact(q.benchmarkAnswer)}${q.benchmarkUnit ? ` ${q.benchmarkUnit}` : ''}`
      : q.benchmarkAnswer,
    methodology: Array.isArray(q.methodology) && q.methodology.length
      ? q.methodology
      : [q.approach ? `Approach: ${q.approach}` : null, q.explanation].filter(Boolean),
  };
}

function parseUserAnswer(text) {
  // Try to extract a number from the answer
  const clean = text.toLowerCase().replace(/,/g, '').replace(/₹/g, '').replace(/\$/g, '');
  const croreMatch = clean.match(/(\d+(?:\.\d+)?)\s*(?:lakh\s+)?(?:cr(?:ore)?)/);
  const billionMatch = clean.match(/(\d+(?:\.\d+)?)\s*(?:b(?:illion)?)/);
  const millionMatch = clean.match(/(\d+(?:\.\d+)?)\s*(?:m(?:illion)?)/);
  const plainNum = clean.match(/(\d+(?:\.\d+)?)/);

  if (croreMatch) return parseFloat(croreMatch[1]) * 1e7;
  if (billionMatch) return parseFloat(billionMatch[1]) * 1e9;
  if (millionMatch) return parseFloat(millionMatch[1]) * 1e6;
  if (plainNum) return parseFloat(plainNum[1]);
  return null;
}

export default function EstimationArena({ difficulty = 'Mixed', onComplete }) {
  const { addXP, recordGameResult } = useApp();
  const [phase, setPhase] = useState('select');
  const [selectedDiff, setSelectedDiff] = useState('Easy');
  const [queue, setQueue] = useState([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [assumptions, setAssumptions] = useState('');
  const [calculation, setCalculation] = useState('');
  const [finalAnswer, setFinalAnswer] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [results, setResults] = useState([]);
  const [showMethodology, setShowMethodology] = useState(false);
  const [correctStreak, setCorrectStreak] = useState(0);
  const [totalXPEarned, setTotalXPEarned] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [sessionMsg, setSessionMsg] = useState('');

  const current = queue[currentIdx];

  const startSession = useCallback(() => {
    // Use Groq weekly questions if available, otherwise fall back to static
    const groqRaw = getWeeklyCachedContent(`estimation_${selectedDiff}`) || getWeeklyCachedContent('estimation_Mixed') || [];
    const groqEst = groqRaw.map(normalizeGroqEstimation);
    const pool = groqEst.length >= 5
      ? groqEst
      : [...groqEst, ...estimations].filter((e, i, arr) => arr.findIndex(x => x.id === e.id) === i);
    const filtered = pool.filter(e =>
      selectedDiff === 'Mixed' || e.difficulty === selectedDiff || e.difficulty?.toLowerCase() === selectedDiff?.toLowerCase()
    );
    const source = filtered.length >= 5 ? filtered : pool;
    const available = excludeDone('estimation', source);
    if (available.length === 0) {
      setSessionMsg("You've nailed every available question at this difficulty. Tap Refresh in the Arena to generate fresh ones.");
      return;
    }
    setSessionMsg('');
    const shuffled = [...available].sort(() => Math.random() - 0.5).slice(0, 5);
    setQueue(shuffled);
    setCurrentIdx(0);
    setAssumptions('');
    setCalculation('');
    setFinalAnswer('');
    setRevealed(false);
    setResults([]);
    setShowMethodology(false);
    setCorrectStreak(0);
    setTotalXPEarned(0);
    setBestStreak(0);
    setPhase('playing');
  }, [selectedDiff]);

  const handleSubmit = useCallback(() => {
    if (!current) return;

    const lines = splitAssumptionLines(`${assumptions}\n${calculation}`);
    const expected = getExpectedAssumptions(current);
    const tree = matchElements(lines, expected, { threshold: 0.4 });
    const meceP = tree.duplicates.length * 0.1;
    const structureScore = Math.max(0, tree.coverage - meceP);

    const userVal = parseUserAnswer(finalAnswer);
    const numScore = numberScore(userVal, current);
    const quality = 0.7 * structureScore + 0.3 * numScore;

    // Mastery gate is structure-only — a lucky number guess with no reasoning
    // must never lock a question out forever, and a well-argued miss still counts.
    const passed = structureScore >= 0.5;
    const questionXP = itemXP(current.difficulty || selectedDiff, quality, correctStreak);
    const newStreak = passed ? correctStreak + 1 : 0;

    if (passed) markProblemCorrect('estimation', current, { structureScore, numberScore: numScore });

    setCorrectStreak(newStreak);
    setBestStreak(prev => Math.max(prev, newStreak));
    setTotalXPEarned(prev => prev + questionXP);
    setRevealed(true);
    setResults(prev => [...prev, {
      q: current, structureScore, numScore, tier: numberTierLabel(numScore),
      userVal, finalAnswer, xp: questionXP, tree, expected, passed,
    }]);
  }, [current, assumptions, calculation, finalAnswer, correctStreak, selectedDiff]);

  const handleNext = useCallback(() => {
    if (currentIdx + 1 >= queue.length) {
      const total = results.length;
      const avgQuality = total
        ? results.reduce((s, r) => s + (0.7 * r.structureScore + 0.3 * r.numScore), 0) / total
        : 0;
      const score = Math.round(avgQuality * 100);
      const passed = results.filter(r => r.passed).length;
      const xp = totalXPEarned;

      addXP(xp);
      recordGameResult('estimation', {
        type: 'estimation',
        difficulty: selectedDiff,
        score,
        xpEarned: xp,
        passed,
        total,
        bestStreak,
      });
      onComplete && onComplete({ score, xp });
      setPhase('result');
    } else {
      setCurrentIdx(i => i + 1);
      setAssumptions('');
      setCalculation('');
      setFinalAnswer('');
      setRevealed(false);
      setShowMethodology(false);
    }
  }, [currentIdx, queue.length, results, selectedDiff, addXP, recordGameResult, onComplete, totalXPEarned, bestStreak]);

  if (phase === 'select') {
    return (
      <div style={{ maxWidth: 600, margin: '0 auto' }}>
        <div className="glass-card" style={{ padding: 32 }}>
          <h2 style={{ fontFamily: '"Instrument Serif", serif', fontSize: 28, color: '#E2E8F0', marginBottom: 8 }}>
            Estimation Arena
          </h2>
          <p style={{ color: 'rgba(226,232,240,0.6)', fontSize: 14, marginBottom: 28, lineHeight: 1.6 }}>
            Market sizing drills using structured estimation. Walk through Assumptions → Calculation → Final Answer. Scored on accuracy against benchmark.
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
                </button>
              ))}
            </div>
          </div>

          <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 10, padding: 16, marginBottom: 16, fontSize: 13, color: 'rgba(226,232,240,0.6)' }}>
            <div style={{ fontWeight: 600, color: '#E2E8F0', marginBottom: 8 }}>Scoring</div>
            <div>70% of your score is <span style={{ color: '#2FB186' }}>structure</span> — did you name the right assumption steps?</div>
            <div>30% is <span style={{ color: '#E5A22E' }}>number fit</span> — how close your final answer lands to the benchmark range.</div>
            <div style={{ marginTop: 6 }}>Mastery locks in on structure alone — a lucky guess never counts, and a well-reasoned miss still builds skill.</div>
          </div>

          <div style={{ background: 'rgba(229,162,46,0.08)', borderRadius: 10, padding: 14, marginBottom: 24, border: '1px solid rgba(229,162,46,0.2)', fontSize: 13, color: 'rgba(226,232,240,0.7)', lineHeight: 1.5 }}>
            <span style={{ color: '#E5A22E', fontWeight: 700 }}>🔥 Streak bonus:</span> Consecutive structurally-sound answers boost your XP up to 1.3×. Any answer under 50% structure resets the streak.
          </div>

          {sessionMsg && (
            <div style={{ background: 'rgba(229,162,46,0.08)', border: '1px solid rgba(229,162,46,0.25)', borderRadius: 10, padding: 14, marginBottom: 16, fontSize: 13, color: '#E5A22E', lineHeight: 1.5 }}>
              ✓ {sessionMsg}
            </div>
          )}

          <button className="btn-primary" style={{ width: '100%', padding: 14, fontSize: 15 }} onClick={startSession}>
            Start 5-Question Session →
          </button>
        </div>
      </div>
    );
  }

  if (phase === 'result') {
    const total = results.length;
    const passedCount = results.filter(r => r.passed).length;
    const avgStructure = total ? Math.round(results.reduce((s, r) => s + r.structureScore, 0) / total * 100) : 0;
    const avgNumber = total ? Math.round(results.reduce((s, r) => s + r.numScore, 0) / total * 100) : 0;

    return (
      <div style={{ maxWidth: 600, margin: '0 auto' }}>
        <div className="glass-card" style={{ padding: 32 }}>
          <div style={{ textAlign: 'center', marginBottom: 28 }}>
            <Trophy size={40} color="#E5A22E" style={{ marginBottom: 12 }} />
            <h2 style={{ fontFamily: '"Instrument Serif", serif', fontSize: 28, color: '#E2E8F0', marginBottom: 8 }}>
              Session Complete
            </h2>
            <div style={{ display: 'flex', gap: 16, justifyContent: 'center', flexWrap: 'wrap' }}>
              <div style={{ fontSize: 13, color: '#E5A22E', fontWeight: 600 }}>🔥 Best streak: {bestStreak}</div>
              <div style={{ fontSize: 13, color: '#1FC1A1', fontWeight: 600 }}>+{totalXPEarned} XP earned</div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 24 }}>
            {[
              { label: 'Structurally sound', value: `${passedCount}/${total}`, color: '#2FB186' },
              { label: 'Avg structure', value: `${avgStructure}%`, color: '#5C8FE0' },
              { label: 'Avg number fit', value: `${avgNumber}%`, color: '#E5A22E' },
            ].map(s => (
              <div key={s.label} style={{
                textAlign: 'center', padding: 16,
                background: `${s.color}10`, borderRadius: 8, border: `1px solid ${s.color}25`
              }}>
                <div style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 24, color: s.color, fontWeight: 700 }}>
                  {s.value}
                </div>
                <div style={{ fontSize: 11, color: 'rgba(226,232,240,0.5)', marginTop: 4 }}>{s.label}</div>
              </div>
            ))}
          </div>

          <div style={{ marginBottom: 24 }}>
            {results.map((r, i) => (
              <div key={i} style={{
                padding: '12px 14px', borderRadius: 8, marginBottom: 8,
                background: r.passed ? 'rgba(47,177,134,0.1)' : 'rgba(222,94,94,0.1)',
                border: `1px solid ${r.passed ? 'rgba(47,177,134,0.3)' : 'rgba(222,94,94,0.3)'}`,
              }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#E2E8F0', marginBottom: 3 }}>
                  {r.q.question}
                </div>
                <div style={{ fontSize: 12, color: 'rgba(226,232,240,0.5)' }}>
                  Your answer: "{r.finalAnswer}" · Benchmark: {formatBenchmarkDisplay(r.q)}
                </div>
                <div style={{ fontSize: 12, marginTop: 4, fontWeight: 600, color: r.passed ? '#2FB186' : '#DE5E5E' }}>
                  Structure {Math.round(r.structureScore * 100)}% · {TIER_CONFIG[r.tier].label}
                </div>
              </div>
            ))}
          </div>

          <button className="btn-secondary" style={{ width: '100%' }} onClick={() => setPhase('select')}>
            <RotateCcw size={14} style={{ marginRight: 6 }} />
            Play Again
          </button>
        </div>
      </div>
    );
  }

  if (!current) return null;

  const lastResult = revealed ? results[results.length - 1] : null;

  return (
    <div style={{ maxWidth: 800, margin: '0 auto' }}>
      {/* Progress */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 16 }}>
        {queue.map((_, i) => (
          <div key={i} style={{
            flex: 1, height: 4, borderRadius: 2,
            background: i < currentIdx ? '#1FC1A1' : i === currentIdx ? '#1FC1A1' : 'rgba(255,255,255,0.1)',
            opacity: i <= currentIdx ? 1 : 0.3,
          }} />
        ))}
      </div>

      <div className="glass-card" style={{ padding: 28 }}>
        {/* Header */}
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 16, flexWrap: 'wrap' }}>
          <span className={`tag tag-${current.difficulty === 'Easy' ? 'green' : current.difficulty === 'Medium' ? 'amber' : 'red'}`}>
            {current.difficulty}
          </span>
          <span className="tag tag-teal">{current.category}</span>
          <MultiplierBadge streak={correctStreak} />
          <span style={{ fontSize: 11, color: 'rgba(226,232,240,0.4)', marginLeft: 'auto' }}>Q{currentIdx + 1}/{queue.length}</span>
        </div>

        <h3 style={{ fontFamily: '"Instrument Serif", serif', fontSize: 22, color: '#E2E8F0', marginBottom: 12 }}>
          {current.question}
        </h3>

        {current.hint && (
          <div style={{
            padding: '10px 14px', borderRadius: 8, marginBottom: 20,
            background: 'rgba(92,143,224,0.08)', border: '1px solid rgba(92,143,224,0.2)',
            display: 'flex', gap: 8, alignItems: 'flex-start',
          }}>
            <Info size={14} color="#5C8FE0" style={{ flexShrink: 0, marginTop: 1 }} />
            <span style={{ fontSize: 13, color: 'rgba(226,232,240,0.7)', lineHeight: 1.5 }}>
              <strong style={{ color: '#5C8FE0' }}>Hint:</strong> {current.hint}
            </span>
          </div>
        )}

        {!revealed && (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 20 }}>
              <div>
                <label style={{ fontSize: 12, color: 'rgba(226,232,240,0.5)', textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: 6 }}>
                  1. Key Assumptions
                </label>
                <textarea
                  className="input-field"
                  rows={3}
                  placeholder="e.g., India population ~1.4B, urban population ~35%, target age group 18-35..."
                  value={assumptions}
                  onChange={e => setAssumptions(e.target.value)}
                  style={{ resize: 'vertical' }}
                />
              </div>
              <div>
                <label style={{ fontSize: 12, color: 'rgba(226,232,240,0.5)', textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: 6 }}>
                  2. Calculation Steps
                </label>
                <textarea
                  className="input-field"
                  rows={3}
                  placeholder="e.g., 1.4B × 35% urban = 490M, 490M × 20% target segment = 98M..."
                  value={calculation}
                  onChange={e => setCalculation(e.target.value)}
                  style={{ resize: 'vertical' }}
                />
              </div>
              <div>
                <label style={{ fontSize: 12, color: 'rgba(226,232,240,0.5)', textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: 6 }}>
                  3. Final Answer (include units)
                </label>
                <input
                  className="input-field"
                  placeholder="e.g., 12 million cups/day or ₹5,000 Crore or $2.4 billion"
                  value={finalAnswer}
                  onChange={e => setFinalAnswer(e.target.value)}
                />
              </div>
            </div>

            <button
              className="btn-primary"
              style={{ width: '100%', padding: 14, fontSize: 14 }}
              onClick={handleSubmit}
            >
              Submit Estimate
            </button>
          </>
        )}

        {revealed && lastResult && (
          <div>
            <div style={{
              padding: 16, borderRadius: 10, marginBottom: 16,
              background: lastResult.passed ? 'rgba(47,177,134,0.1)' : 'rgba(222,94,94,0.1)',
              border: `1px solid ${lastResult.passed ? 'rgba(47,177,134,0.3)' : 'rgba(222,94,94,0.3)'}`,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 15, color: lastResult.passed ? '#2FB186' : '#DE5E5E', marginBottom: 8 }}>
                {lastResult.passed ? <CheckCircle size={16} /> : <XCircle size={16} />}
                {lastResult.passed ? 'Solid structure' : 'Needs stronger structure'}
                <span style={{ marginLeft: 'auto', fontSize: 12, color: '#1FC1A1', fontWeight: 600 }}>+{lastResult.xp} XP</span>
              </div>
              <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 12, color: 'rgba(226,232,240,0.7)' }}>
                <span>Structure coverage: <strong style={{ color: '#E2E8F0' }}>{Math.round(lastResult.structureScore * 100)}%</strong></span>
                <span>Number fit: <strong style={{ color: TIER_CONFIG[lastResult.tier].color }}>{TIER_CONFIG[lastResult.tier].label}</strong></span>
              </div>
            </div>

            {lastResult.tree.missed.length > 0 && (
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 12, color: 'rgba(226,232,240,0.5)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>
                  Assumption Steps You Missed
                </div>
                {lastResult.tree.missed.map(idx => (
                  <div key={idx} style={{
                    padding: '8px 12px', borderRadius: 8, marginBottom: 6,
                    background: 'rgba(222,94,94,0.06)', border: '1px solid rgba(222,94,94,0.15)',
                    fontSize: 13, color: 'rgba(226,232,240,0.75)',
                  }}>
                    {lastResult.expected[idx]?.canonical}
                  </div>
                ))}
              </div>
            )}

            {current.expectedPath && (
              <div style={{ marginBottom: 16 }}>
                <span className="tag tag-teal">Best path: {current.expectedPath}</span>
              </div>
            )}

            <div style={{
              padding: 16, borderRadius: 10, marginBottom: 16,
              background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)',
            }}>
              <div style={{ fontSize: 13, color: 'rgba(226,232,240,0.8)', marginBottom: 6 }}>
                <strong>Your answer:</strong> {lastResult.finalAnswer || '(no answer)'}
              </div>
              <div style={{ fontSize: 13, color: 'rgba(226,232,240,0.8)', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span><strong>Benchmark:</strong> <span style={{ color: '#1FC1A1', fontWeight: 600 }}>{formatBenchmarkDisplay(current)}</span></span>
                {current.benchmarkAsOf && <span style={{ fontSize: 12, color: 'rgba(226,232,240,0.5)' }}>as of {current.benchmarkAsOf}</span>}
                {current.benchmarkBasis && <BasisBadge basis={current.benchmarkBasis} />}
              </div>
              {current.__sourceUrl && (
                <a href={current.__sourceUrl} target="_blank" rel="noopener noreferrer"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginTop: 8, fontSize: 12, color: '#997BE0', textDecoration: 'none' }}>
                  <Link2 size={12} /> Source — grounded in your ingested notes
                </a>
              )}
            </div>

            {current.commonPitfall && (
              <div style={{
                padding: 12, borderRadius: 8, marginBottom: 16,
                background: 'rgba(229,162,46,0.08)', border: '1px solid rgba(229,162,46,0.2)',
                fontSize: 13, color: 'rgba(226,232,240,0.75)', lineHeight: 1.5,
              }}>
                <strong style={{ color: '#E5A22E' }}>Common pitfall: </strong>{current.commonPitfall}
              </div>
            )}

            {/* Expected assumption breakdown */}
            <div style={{
              border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, overflow: 'hidden', marginBottom: 16,
            }}>
              <button
                onClick={() => setShowMethodology(v => !v)}
                style={{
                  width: '100%', padding: '12px 16px', background: 'rgba(255,255,255,0.04)',
                  border: 'none', cursor: 'pointer', display: 'flex', justifyContent: 'space-between',
                  alignItems: 'center', color: '#E2E8F0', fontSize: 13, fontWeight: 600,
                }}
              >
                Expected Assumption Steps
                {showMethodology ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
              {showMethodology && (
                <div style={{ padding: '14px 16px', background: 'rgba(0,0,0,0.2)' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
                    {lastResult.expected.map((el, i) => {
                      const hit = lastResult.tree.matches.some(m => m.expectedIdx === i);
                      return (
                        <div key={i} style={{
                          fontSize: 13, lineHeight: 1.5,
                          color: hit ? '#E2E8F0' : 'rgba(226,232,240,0.4)',
                        }}>
                          <span style={{ color: hit ? '#2FB186' : '#DE5E5E', fontWeight: 600 }}>{hit ? '✓ ' : '— '}</span>
                          {el.canonical}
                        </div>
                      );
                    })}
                  </div>
                  <div style={{
                    padding: 12, background: 'rgba(31,193,161,0.05)', borderRadius: 8,
                    borderLeft: '2px solid rgba(31,193,161,0.3)',
                    fontSize: 13, color: 'rgba(226,232,240,0.7)', lineHeight: 1.6,
                  }}>
                    <strong style={{ color: '#1FC1A1' }}>Expert Note: </strong>
                    {current.explanation}
                  </div>
                </div>
              )}
            </div>

            <button
              className="btn-primary"
              style={{ width: '100%', padding: 14 }}
              onClick={handleNext}
            >
              {currentIdx + 1 >= queue.length ? 'See results' : 'Next question →'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
