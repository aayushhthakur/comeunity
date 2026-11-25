import { useState, useCallback } from 'react';
import { CheckCircle, XCircle, Trophy, RotateCcw, ChevronDown, ChevronUp } from 'lucide-react';
import { puzzles } from '../data/puzzles';
import { useApp } from '../context/AppContext';
import { getWeeklyCachedContent } from '../lib/weeklyContentCache';
import { excludeDone, markProblemCorrect } from '../lib/braingamesDone';
import { itemXP, streakBonus } from '../lib/xpModel';
import { normalizeGroqPuzzle, ensureWorkedSolution, TYPE_COLORS, TYPE_LABELS } from '../lib/puzzleNormalize';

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

function WorkedSolutionBlock({ puzzle }) {
  if (!puzzle.workedSolution || !puzzle.workedSolution.length) return null;
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontSize: 12, color: 'rgba(226,232,240,0.5)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 10 }}>
        Worked Solution
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {puzzle.workedSolution.map((s, i) => (
          <div key={i} style={{
            padding: '10px 14px', borderRadius: 8,
            background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)',
          }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: '#E2E8F0', marginBottom: s.detail ? 4 : 0 }}>
              <span style={{ color: '#1FC1A1' }}>{i + 1}. </span>{s.step || `Step ${i + 1}`}
            </div>
            {s.detail && (
              <div style={{ fontSize: 13, color: 'rgba(226,232,240,0.7)', lineHeight: 1.5 }}>{s.detail}</div>
            )}
            {s.math && (
              <div style={{
                marginTop: 6, fontFamily: '"JetBrains Mono", monospace', fontSize: 12.5,
                color: '#1FC1A1', background: 'rgba(31,193,161,0.06)', borderRadius: 6, padding: '6px 10px',
              }}>
                {s.math}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function WhyWrongBlock({ puzzle, selectedAnswer }) {
  if (!puzzle.whyWrong || !puzzle.whyWrong.length) return null;
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontSize: 12, color: 'rgba(226,232,240,0.5)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 10 }}>
        Why the Other Options Fail
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {puzzle.whyWrong.map((w, i) => {
          const isYourPick = selectedAnswer && w.option === selectedAnswer;
          const optText = (puzzle.options || []).find(o => o.id === w.option)?.text;
          return (
            <div key={i} style={{
              padding: '9px 12px', borderRadius: 8,
              background: isYourPick ? 'rgba(222,94,94,0.08)' : 'rgba(255,255,255,0.03)',
              border: `1px solid ${isYourPick ? 'rgba(222,94,94,0.3)' : 'rgba(255,255,255,0.08)'}`,
            }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: isYourPick ? '#DE5E5E' : 'rgba(226,232,240,0.6)', marginBottom: 2 }}>
                Option {w.option}{optText ? `: ${optText}` : ''}{isYourPick ? ' (your pick)' : ''}
              </div>
              <div style={{ fontSize: 13, color: 'rgba(226,232,240,0.7)', lineHeight: 1.5 }}>{w.why}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function KeyPrincipleCallout({ puzzle }) {
  if (!puzzle.keyPrinciple) return null;
  return (
    <div style={{
      padding: 12, borderRadius: 8, marginBottom: 16,
      background: 'rgba(153,123,224,0.08)', border: '1px solid rgba(153,123,224,0.25)',
      fontSize: 13, color: 'rgba(226,232,240,0.8)', lineHeight: 1.5,
    }}>
      <strong style={{ color: '#997BE0' }}>Key principle: </strong>{puzzle.keyPrinciple}
    </div>
  );
}

export default function StrategicLogicPuzzles({ difficulty = 'Mixed', onComplete }) {
  const { addXP, recordGameResult } = useApp();
  const [phase, setPhase] = useState('select');
  const [selectedType, setSelectedType] = useState('Mixed');
  const [selectedDiff, setSelectedDiff] = useState('Mixed');
  const [queue, setQueue] = useState([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState(null);
  const [revealed, setRevealed] = useState(false);
  const [results, setResults] = useState([]);
  const [showExplanation, setShowExplanation] = useState(false);
  const [correctStreak, setCorrectStreak] = useState(0);
  const [totalXPEarned, setTotalXPEarned] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [sessionMsg, setSessionMsg] = useState('');
  const [openAnswer, setOpenAnswer] = useState('');   // open-ended (logic grid) working notes
  const [assessed, setAssessed] = useState(false);    // open-ended self-assessment done

  const current = queue[currentIdx];
  // Logic-grid puzzles are open-ended: they carry a solution map instead of options
  const isOpenEnded = !!current?.solution && !(current.options && current.options.length);

  const startSession = useCallback(() => {
    // Load Groq weekly puzzles and merge with static, Groq takes priority
    const groqRaw = getWeeklyCachedContent(`puzzles_${selectedDiff}`) || getWeeklyCachedContent('puzzles_Mixed') || [];
    const groqPuzzles = groqRaw.map(normalizeGroqPuzzle).filter(Boolean); // drop malformed items
    const pool = (groqPuzzles.length >= 5
      ? groqPuzzles
      : [...groqPuzzles, ...puzzles].filter((p, i, arr) => arr.findIndex(x => x.id === p.id) === i)
    ).map(ensureWorkedSolution); // static items also get a synthesized fallback

    let filtered = pool;
    if (selectedType !== 'Mixed') filtered = filtered.filter(p => p.type === selectedType);
    if (selectedDiff !== 'Mixed') filtered = filtered.filter(p =>
      p.difficulty === selectedDiff || p.difficulty?.toLowerCase() === selectedDiff?.toLowerCase()
    );
    if (filtered.length < 3) filtered = pool; // fallback to full pool if filter is too restrictive

    const available = excludeDone('puzzles', filtered);
    if (available.length === 0) {
      // Three different failures land here and they need different responses.
      // Reporting all of them as "you've solved everything" sent you looking at
      // your own progress when generation was the thing that was broken.
      if (groqRaw.length === 0) {
        setSessionMsg(
          `No generated puzzles are cached — only the ${puzzles.length} built-in ones, which you've cleared. `
          + `Refresh ran but produced nothing, so generation is failing. Check the browser console and that VITE_GROQ_API_KEY is set.`,
        );
      } else if (groqPuzzles.length === 0) {
        setSessionMsg(
          `Generation returned ${groqRaw.length} puzzles but every one was malformed and discarded `
          + `(usually the correct answer not matching any option). This is a generation-quality problem, not a progress one — Refresh again.`,
        );
      } else {
        setSessionMsg(
          `You've solved all ${filtered.length} available puzzles at this type/difficulty. `
          + `Tap Refresh in the Arena to generate fresh ones, or switch type/difficulty.`,
        );
      }
      return;
    }
    setSessionMsg('');
    const shuffled = [...available].sort(() => Math.random() - 0.5).slice(0, Math.min(5, available.length));
    setQueue(shuffled);
    setCurrentIdx(0);
    setSelectedAnswer(null);
    setRevealed(false);
    setResults([]);
    setShowExplanation(false);
    setCorrectStreak(0);
    setTotalXPEarned(0);
    setBestStreak(0);
    setOpenAnswer('');
    setAssessed(false);
    setPhase('playing');
  }, [selectedType, selectedDiff]);

  const handleSubmit = useCallback(() => {
    if (!selectedAnswer || !current) return;
    const isCorrect = selectedAnswer === current.correctAnswer;
    const xp = itemXP(current.difficulty, isCorrect ? 1 : 0, correctStreak);
    if (isCorrect) markProblemCorrect('puzzles', current);
    const newStreak = isCorrect ? correctStreak + 1 : 0;
    setCorrectStreak(newStreak);
    setBestStreak(prev => Math.max(prev, newStreak));
    setTotalXPEarned(prev => prev + xp);
    setRevealed(true);
    setResults(prev => [...prev, { puzzle: current, selectedAnswer, isCorrect, xp }]);
  }, [selectedAnswer, current, correctStreak]);

  // Open-ended (logic grid): reveal the solution, then the user self-assesses.
  const handleSelfAssess = useCallback((isCorrect) => {
    if (!current || assessed) return;
    const xp = itemXP(current.difficulty, isCorrect ? 1 : 0, correctStreak);
    if (isCorrect) markProblemCorrect('puzzles', current);
    const newStreak = isCorrect ? correctStreak + 1 : 0;
    setCorrectStreak(newStreak);
    setBestStreak(prev => Math.max(prev, newStreak));
    setTotalXPEarned(prev => prev + xp);
    setAssessed(true);
    setResults(prev => [...prev, { puzzle: current, selectedAnswer: openAnswer.trim() || '(worked out off-screen)', isCorrect, xp }]);
  }, [current, assessed, correctStreak, openAnswer]);

  const handleNext = useCallback(() => {
    if (currentIdx + 1 >= queue.length) {
      const correct = results.filter(r => r.isCorrect).length;
      const xp = totalXPEarned;
      addXP(xp);
      recordGameResult('puzzle', {
        type: 'puzzle',
        correct,
        total: results.length,
        xpEarned: xp,
        score: Math.round((correct / results.length) * 100),
        bestStreak,
      });
      onComplete && onComplete({ score: Math.round((correct / results.length) * 100), xp });
      setPhase('result');
    } else {
      setCurrentIdx(i => i + 1);
      setSelectedAnswer(null);
      setRevealed(false);
      setShowExplanation(false);
      setOpenAnswer('');
      setAssessed(false);
    }
  }, [currentIdx, queue.length, results, addXP, recordGameResult, onComplete, totalXPEarned, bestStreak]);

  if (phase === 'select') {
    return (
      <div style={{ maxWidth: 600, margin: '0 auto' }}>
        <div className="glass-card" style={{ padding: 32 }}>
          <h2 style={{ fontFamily: '"Instrument Serif", serif', fontSize: 28, color: '#E2E8F0', marginBottom: 8 }}>
            Strategic Logic Puzzles
          </h2>
          <p style={{ color: 'rgba(226,232,240,0.6)', fontSize: 14, marginBottom: 28, lineHeight: 1.6 }}>
            Puzzles that train structured thinking, game theory, and pattern recognition — the core of MBB problem-solving.
          </p>

          <div style={{ marginBottom: 20 }}>
            <div style={{ fontSize: 12, color: 'rgba(226,232,240,0.5)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 12 }}>
              Puzzle Type
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {['Mixed', 'A', 'B', 'C', 'D'].map(t => (
                <button key={t} onClick={() => setSelectedType(t)} style={{
                  padding: '10px 14px', borderRadius: 8, cursor: 'pointer', fontSize: 13, fontWeight: 500,
                  background: selectedType === t ? 'rgba(31,193,161,0.15)' : 'rgba(255,255,255,0.04)',
                  border: `1px solid ${selectedType === t ? 'rgba(31,193,161,0.4)' : 'rgba(255,255,255,0.08)'}`,
                  color: selectedType === t ? '#1FC1A1' : 'rgba(226,232,240,0.7)',
                  transition: 'all 0.15s',
                  textAlign: 'left',
                }}>
                  {t === 'Mixed' ? 'Mixed (All Types)' : `Type ${t}: ${TYPE_LABELS[t]}`}
                </button>
              ))}
            </div>
          </div>

          <div style={{ marginBottom: 24 }}>
            <div style={{ fontSize: 12, color: 'rgba(226,232,240,0.5)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 12 }}>
              Difficulty
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {['Mixed', 'Easy', 'Medium', 'Hard'].map(d => (
                <button key={d} onClick={() => setSelectedDiff(d)} style={{
                  flex: 1, padding: 10, borderRadius: 8, cursor: 'pointer', fontSize: 12, fontWeight: 500,
                  background: selectedDiff === d ? 'rgba(31,193,161,0.15)' : 'rgba(255,255,255,0.04)',
                  border: `1px solid ${selectedDiff === d ? 'rgba(31,193,161,0.4)' : 'rgba(255,255,255,0.08)'}`,
                  color: selectedDiff === d ? '#1FC1A1' : 'rgba(226,232,240,0.6)',
                  transition: 'all 0.15s',
                }}>
                  {d}
                </button>
              ))}
            </div>
          </div>

          <div style={{ background: 'rgba(229,162,46,0.08)', borderRadius: 10, padding: 14, marginBottom: 20, border: '1px solid rgba(229,162,46,0.2)', fontSize: 13, color: 'rgba(226,232,240,0.7)', lineHeight: 1.5 }}>
            <span style={{ color: '#E5A22E', fontWeight: 700 }}>🔥 Streak bonus:</span> Build a streak of correct answers to boost your XP up to 1.3×. A wrong answer resets the streak.
          </div>

          {sessionMsg && (
            <div style={{ background: 'rgba(229,162,46,0.08)', border: '1px solid rgba(229,162,46,0.25)', borderRadius: 10, padding: 14, marginBottom: 16, fontSize: 13, color: '#E5A22E', lineHeight: 1.5 }}>
              ✓ {sessionMsg}
            </div>
          )}

          <button className="btn-primary" style={{ width: '100%', padding: 14, fontSize: 15 }} onClick={startSession}>
            Start Session →
          </button>
        </div>
      </div>
    );
  }

  if (phase === 'result') {
    const correct = results.filter(r => r.isCorrect).length;
    return (
      <div style={{ maxWidth: 600, margin: '0 auto' }}>
        <div className="glass-card" style={{ padding: 32 }}>
          <div style={{ textAlign: 'center', marginBottom: 28 }}>
            <Trophy size={40} color="#E5A22E" style={{ marginBottom: 12 }} />
            <h2 style={{ fontFamily: '"Instrument Serif", serif', fontSize: 28, color: '#E2E8F0', marginBottom: 16 }}>
              Puzzle Session Complete
            </h2>
            <div style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 48, fontWeight: 700, color: correct >= queue.length * 0.8 ? '#2FB186' : correct >= queue.length * 0.6 ? '#E5A22E' : '#DE5E5E' }}>
              {correct}/{queue.length}
            </div>
            <div style={{ fontSize: 14, color: 'rgba(226,232,240,0.5)', marginTop: 4 }}>puzzles solved correctly</div>
            <div style={{ display: 'flex', gap: 16, justifyContent: 'center', marginTop: 12, flexWrap: 'wrap' }}>
              <div style={{ fontSize: 13, color: '#E5A22E', fontWeight: 600 }}>
                🔥 Best streak: {bestStreak}
              </div>
              <div style={{ fontSize: 13, color: '#1FC1A1', fontWeight: 600 }}>
                +{totalXPEarned} XP earned
              </div>
            </div>
          </div>

          <div style={{ marginBottom: 24 }}>
            {results.map((r, i) => (
              <div key={i} style={{
                display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px',
                background: 'rgba(255,255,255,0.03)', borderRadius: 8, marginBottom: 8,
                border: `1px solid ${r.isCorrect ? 'rgba(47,177,134,0.15)' : 'rgba(222,94,94,0.15)'}`,
              }}>
                {r.isCorrect ? <CheckCircle size={16} color="#2FB186" /> : <XCircle size={16} color="#DE5E5E" />}
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, color: '#E2E8F0', fontWeight: 500 }}>{r.puzzle.title}</div>
                  <div style={{ fontSize: 11, color: 'rgba(226,232,240,0.4)' }}>
                    Type {r.puzzle.type}: {r.puzzle.typeLabel} · {r.puzzle.difficulty}
                  </div>
                </div>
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

  if (!current) return null;

  return (
    <div style={{ maxWidth: 800, margin: '0 auto' }}>
      {/* Progress */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 16 }}>
        {queue.map((_, i) => (
          <div key={i} style={{
            flex: 1, height: 4, borderRadius: 2,
            background: i <= currentIdx ? TYPE_COLORS[current.type] : 'rgba(255,255,255,0.1)',
            opacity: i < currentIdx ? 0.6 : i === currentIdx ? 1 : 0.2,
          }} />
        ))}
      </div>

      <div className="glass-card" style={{ padding: 28 }}>
        {/* Header */}
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 16, flexWrap: 'wrap' }}>
          <span style={{
            fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 4,
            background: `${TYPE_COLORS[current.type]}20`,
            color: TYPE_COLORS[current.type],
            border: `1px solid ${TYPE_COLORS[current.type]}30`,
            textTransform: 'uppercase', letterSpacing: '0.05em',
          }}>
            Type {current.type}: {current.typeLabel}
          </span>
          <span className={`tag tag-${current.difficulty === 'Easy' ? 'green' : current.difficulty === 'Medium' ? 'amber' : 'red'}`}>
            {current.difficulty}
          </span>
          <MultiplierBadge streak={correctStreak} />
          <span style={{ fontSize: 11, color: 'rgba(226,232,240,0.4)', marginLeft: 'auto' }}>
            {currentIdx + 1}/{queue.length}
          </span>
        </div>

        <h3 style={{ fontFamily: '"Instrument Serif", serif', fontSize: 22, color: '#E2E8F0', marginBottom: 16 }}>
          {current.title}
        </h3>

        {/* Scenario - render with markdown-like formatting */}
        <div style={{
          fontSize: 14, color: 'rgba(226,232,240,0.8)', lineHeight: 1.75, marginBottom: 24,
          whiteSpace: 'pre-line',
          background: 'rgba(255,255,255,0.03)', borderRadius: 10, padding: 16,
          borderLeft: `3px solid ${TYPE_COLORS[current.type]}40`,
        }}>
          {current.scenario}
        </div>

        {/* Open-ended (logic grid): work it out, then reveal + self-assess */}
        {!revealed && isOpenEnded && (
          <>
            <div style={{ fontSize: 12, color: 'rgba(226,232,240,0.5)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 12 }}>
              Work out the full assignment
            </div>
            <textarea
              className="input-field"
              rows={5}
              placeholder={'Deduce who goes where before revealing — e.g.\nAlice → Fintech, Bangalore\nBen → Energy, Hyderabad\n…(or solve on paper)'}
              value={openAnswer}
              onChange={e => setOpenAnswer(e.target.value)}
              style={{ resize: 'vertical', fontFamily: '"JetBrains Mono", monospace', fontSize: 12.5, lineHeight: 1.7, marginBottom: 16 }}
            />
            <button className="btn-primary" style={{ width: '100%', padding: 14 }} onClick={() => setRevealed(true)}>
              Reveal Solution
            </button>
            <div style={{ fontSize: 11, color: 'rgba(226,232,240,0.35)', textAlign: 'center', marginTop: 8 }}>
              Logic-grid puzzles are open-ended — you'll self-score against the solution (honesty builds the streak that matters).
            </div>
          </>
        )}

        {/* Open-ended reveal: solution table + self-assessment */}
        {revealed && isOpenEnded && (
          <div>
            <div style={{ fontSize: 12, color: 'rgba(226,232,240,0.5)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 10 }}>
              Solution
            </div>
            <div style={{ border: '1px solid rgba(153,123,224,0.25)', borderRadius: 10, overflow: 'hidden', marginBottom: 16 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ background: 'rgba(153,123,224,0.1)' }}>
                    <th style={{ textAlign: 'left', padding: '9px 14px', color: '#997BE0', fontWeight: 700 }}>Person</th>
                    {Object.keys(Object.values(current.solution)[0] || {}).map(col => (
                      <th key={col} style={{ textAlign: 'left', padding: '9px 14px', color: '#997BE0', fontWeight: 700, textTransform: 'capitalize' }}>{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(current.solution).map(([person, attrs]) => (
                    <tr key={person} style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                      <td style={{ padding: '9px 14px', color: '#E2E8F0', fontWeight: 600 }}>{person}</td>
                      {Object.values(attrs).map((v, i) => (
                        <td key={i} style={{ padding: '9px 14px', color: 'rgba(226,232,240,0.75)' }}>{v}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {openAnswer.trim() && (
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 11, color: 'rgba(226,232,240,0.4)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>Your working</div>
                <pre style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8, padding: '10px 14px', fontSize: 12, color: 'rgba(226,232,240,0.65)', whiteSpace: 'pre-wrap', margin: 0, fontFamily: '"JetBrains Mono", monospace' }}>{openAnswer}</pre>
              </div>
            )}

            {!assessed ? (
              <div style={{ display: 'flex', gap: 10, marginBottom: 16 }}>
                <button onClick={() => handleSelfAssess(true)} style={{ flex: 1, padding: 13, borderRadius: 8, cursor: 'pointer', fontSize: 13.5, fontWeight: 700, background: 'rgba(47,177,134,0.15)', border: '1px solid rgba(47,177,134,0.4)', color: '#2FB186' }}>
                  ✓ I got it right
                </button>
                <button onClick={() => handleSelfAssess(false)} style={{ flex: 1, padding: 13, borderRadius: 8, cursor: 'pointer', fontSize: 13.5, fontWeight: 700, background: 'rgba(222,94,94,0.12)', border: '1px solid rgba(222,94,94,0.35)', color: '#DE5E5E' }}>
                  ✗ I missed it
                </button>
              </div>
            ) : (
              <div style={{ padding: '10px 14px', borderRadius: 8, marginBottom: 16, fontSize: 13, fontWeight: 600, background: results[results.length - 1]?.isCorrect ? 'rgba(47,177,134,0.1)' : 'rgba(222,94,94,0.08)', color: results[results.length - 1]?.isCorrect ? '#2FB186' : '#DE5E5E' }}>
                {results[results.length - 1]?.isCorrect ? `✓ Solved · +${results[results.length - 1].xp} XP` : '✗ Marked as missed — streak reset'}
              </div>
            )}

            <WorkedSolutionBlock puzzle={current} />
            <KeyPrincipleCallout puzzle={current} />

            {/* Explanation */}
            <div style={{ border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, overflow: 'hidden', marginBottom: 16 }}>
              <button onClick={() => setShowExplanation(v => !v)} style={{ width: '100%', padding: '12px 16px', background: 'rgba(255,255,255,0.04)', border: 'none', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#E2E8F0', fontSize: 13, fontWeight: 600 }}>
                Full Explanation
                {showExplanation ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
              {showExplanation && (
                <div style={{ padding: 16, background: 'rgba(0,0,0,0.2)', fontSize: 13, color: 'rgba(226,232,240,0.8)', lineHeight: 1.8, whiteSpace: 'pre-line' }}>
                  {current.explanation}
                </div>
              )}
            </div>

            {assessed && (
              <button className="btn-primary" style={{ width: '100%', padding: 14 }} onClick={handleNext}>
                {currentIdx + 1 >= queue.length ? 'See results' : 'Next puzzle →'}
              </button>
            )}
          </div>
        )}

        {/* Options */}
        {!revealed && !isOpenEnded && (
          <>
            <div style={{ fontSize: 12, color: 'rgba(226,232,240,0.5)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 12 }}>
              Select your answer
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20 }}>
              {(current.options || []).map(opt => (
                <button
                  key={opt.id}
                  onClick={() => setSelectedAnswer(opt.id)}
                  style={{
                    padding: '12px 16px', borderRadius: 8, cursor: 'pointer', textAlign: 'left',
                    fontSize: 14, display: 'flex', alignItems: 'center', gap: 12,
                    background: selectedAnswer === opt.id ? 'rgba(31,193,161,0.1)' : 'rgba(255,255,255,0.04)',
                    border: `1px solid ${selectedAnswer === opt.id ? 'rgba(31,193,161,0.4)' : 'rgba(255,255,255,0.08)'}`,
                    color: selectedAnswer === opt.id ? '#1FC1A1' : 'rgba(226,232,240,0.75)',
                    transition: 'all 0.15s',
                  }}
                >
                  <span style={{
                    width: 24, height: 24, borderRadius: 6, flexShrink: 0,
                    background: selectedAnswer === opt.id ? 'rgba(31,193,161,0.2)' : 'rgba(255,255,255,0.06)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 12, fontWeight: 700, color: selectedAnswer === opt.id ? '#1FC1A1' : 'rgba(226,232,240,0.5)',
                  }}>
                    {opt.id}
                  </span>
                  {opt.text}
                </button>
              ))}
            </div>

            <button
              className="btn-primary"
              style={{ width: '100%', padding: 14, opacity: selectedAnswer ? 1 : 0.5 }}
              onClick={handleSubmit}
              disabled={!selectedAnswer}
            >
              Submit Answer
            </button>
          </>
        )}

        {revealed && !isOpenEnded && (
          <div>
            {/* Result indicator */}
            <div style={{
              padding: 16, borderRadius: 10, marginBottom: 16,
              background: results[results.length - 1]?.isCorrect ? 'rgba(47,177,134,0.1)' : 'rgba(222,94,94,0.1)',
              border: `1px solid ${results[results.length - 1]?.isCorrect ? 'rgba(47,177,134,0.3)' : 'rgba(222,94,94,0.3)'}`,
              display: 'flex', alignItems: 'center', gap: 12,
            }}>
              {results[results.length - 1]?.isCorrect
                ? <CheckCircle size={20} color="#2FB186" />
                : <XCircle size={20} color="#DE5E5E" />}
              <div>
                <div style={{ fontWeight: 600, fontSize: 14, color: '#E2E8F0' }}>
                  {results[results.length - 1]?.isCorrect
                    ? `✓ Correct! · +${results[results.length - 1].xp} XP`
                    : `✗ Correct answer: Option ${current.correctAnswer}`}
                </div>
                {!results[results.length - 1]?.isCorrect && (
                  <div style={{ fontSize: 13, color: 'rgba(226,232,240,0.7)', marginTop: 2 }}>
                    {(current.options || []).find(o => o.id === current.correctAnswer)?.text}
                  </div>
                )}
              </div>
            </div>

            <WorkedSolutionBlock puzzle={current} />
            <WhyWrongBlock puzzle={current} selectedAnswer={selectedAnswer} />
            <KeyPrincipleCallout puzzle={current} />

            {/* Explanation */}
            <div style={{
              border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, overflow: 'hidden', marginBottom: 16,
            }}>
              <button
                onClick={() => setShowExplanation(v => !v)}
                style={{
                  width: '100%', padding: '12px 16px', background: 'rgba(255,255,255,0.04)',
                  border: 'none', cursor: 'pointer', display: 'flex', justifyContent: 'space-between',
                  alignItems: 'center', color: '#E2E8F0', fontSize: 13, fontWeight: 600,
                }}
              >
                Full Expert Explanation
                {showExplanation ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
              {showExplanation && (
                <div style={{
                  padding: '16px', background: 'rgba(0,0,0,0.2)',
                  fontSize: 13, color: 'rgba(226,232,240,0.8)', lineHeight: 1.8,
                  whiteSpace: 'pre-line',
                }}>
                  {current.explanation}
                </div>
              )}
            </div>

            <button className="btn-primary" style={{ width: '100%', padding: 14 }} onClick={handleNext}>
              {currentIdx + 1 >= queue.length ? 'See results' : 'Next puzzle →'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
