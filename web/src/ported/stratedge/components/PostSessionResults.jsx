import { useState, useEffect, useRef } from 'react';

const styleTag = `
  @keyframes xp-fly-up {
    0%   { transform: translateY(0); opacity: 1; }
    100% { transform: translateY(-28px); opacity: 0; }
  }
  @keyframes pb-glow {
    0%, 100% { box-shadow: 0 0 12px #F59E0B44; }
    50%       { box-shadow: 0 0 28px #F59E0Baa; }
  }
  @keyframes results-fade-in {
    from { opacity: 0; transform: translateY(16px); }
    to   { opacity: 1; transform: translateY(0); }
  }
`;

let styleInjected = false;
function injectStyles() {
  if (styleInjected || typeof document === 'undefined') return;
  const el = document.createElement('style');
  el.textContent = styleTag;
  document.head.appendChild(el);
  styleInjected = true;
}

function useCountUp(target, duration = 1200) {
  const [value, setValue] = useState(0);
  const frameRef = useRef(null);

  useEffect(() => {
    const start = performance.now();
    function tick(now) {
      const elapsed = now - start;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(Math.round(eased * target));
      if (progress < 1) frameRef.current = requestAnimationFrame(tick);
    }
    frameRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameRef.current);
  }, [target, duration]);

  return value;
}

function QuestionRow({ q, index }) {
  const statusColor = q.isCorrect ? '#22c55e' : q.isPartial ? '#E5A22E' : '#DE5E5E';
  const statusBg = q.isCorrect ? '#052e1644' : q.isPartial ? '#451a0344' : '#2d0f0f44';
  const statusLabel = q.isCorrect ? 'Correct' : q.isPartial ? 'Partial' : 'Incorrect';

  return (
    <div
      style={{
        background: statusBg,
        border: `1px solid ${statusColor}33`,
        borderRadius: '10px',
        padding: '14px 16px',
        marginBottom: '10px',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', marginBottom: '8px' }}>
        <div style={{ fontSize: '13px', fontWeight: '600', color: '#E2E8F0', flex: 1 }}>
          Q{index + 1}. {q.title}
        </div>
        <span
          style={{
            fontSize: '11px',
            fontWeight: '700',
            color: statusColor,
            background: `${statusColor}22`,
            border: `1px solid ${statusColor}44`,
            borderRadius: '6px',
            padding: '2px 8px',
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
        >
          {statusLabel}
        </span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '8px' }}>
        <div style={{ background: '#0d1117', borderRadius: '6px', padding: '8px 10px' }}>
          <div style={{ fontSize: '10px', color: '#64748b', marginBottom: '3px', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Your answer</div>
          <div style={{ fontSize: '13px', color: q.isCorrect ? '#22c55e' : q.isPartial ? '#E5A22E' : '#DE5E5E', fontWeight: '500' }}>
            {q.userAnswer ?? '—'}
          </div>
        </div>
        <div style={{ background: '#0d1117', borderRadius: '6px', padding: '8px 10px' }}>
          <div style={{ fontSize: '10px', color: '#64748b', marginBottom: '3px', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Correct answer</div>
          <div style={{ fontSize: '13px', color: '#22c55e', fontWeight: '500' }}>
            {q.correctAnswer ?? '—'}
          </div>
        </div>
      </div>

      {q.explanation && (
        <div style={{ fontSize: '12px', color: '#8b949e', lineHeight: '1.5', borderTop: '1px solid #21262d', paddingTop: '8px' }}>
          {q.explanation}
        </div>
      )}
    </div>
  );
}

function WeaknessPanel({ questions }) {
  const wrongQuestions = questions.filter(q => !q.isCorrect);
  if (wrongQuestions.length === 0) {
    return (
      <div style={{ background: '#052e16', border: '1px solid #22c55e44', borderRadius: '10px', padding: '14px 16px' }}>
        <div style={{ fontSize: '13px', fontWeight: '700', color: '#22c55e', marginBottom: '4px' }}>Perfect Round! 🎯</div>
        <div style={{ fontSize: '13px', color: '#8b949e' }}>You answered every question correctly. Try a harder difficulty to keep growing.</div>
      </div>
    );
  }

  const weakArea = wrongQuestions[0]?.title || 'Unknown area';
  return (
    <div style={{ background: '#1a1000', border: '1px solid #F59E0B33', borderRadius: '10px', padding: '14px 16px' }}>
      <div style={{ fontSize: '13px', fontWeight: '700', color: '#E5A22E', marginBottom: '6px' }}>What to Work On</div>
      <div style={{ fontSize: '13px', color: '#E2E8F0', marginBottom: '6px' }}>
        Focus area: <span style={{ color: '#E5A22E', fontWeight: '600' }}>{weakArea}</span>
      </div>
      <div style={{ fontSize: '12px', color: '#8b949e', lineHeight: '1.5' }}>
        Review the explanations above for the {wrongQuestions.length} missed question{wrongQuestions.length !== 1 ? 's' : ''}.
        Revisit the underlying concept before your next session to lock in the learning.
      </div>
    </div>
  );
}

export default function PostSessionResults({
  results,
  gameType,
  onPlayAgain,
  onTryHarder,
  onBackToArena,
  dayNumber,
  levelName,
}) {
  injectStyles();
  const [copied, setCopied] = useState(false);

  const animatedScore = useCountUp(results?.score ?? 0, 1400);
  const animatedXP = useCountUp(results?.xpEarned ?? 0, 1000);

  const questions = results?.questions || [];
  const score = results?.score ?? 0;
  const xpEarned = results?.xpEarned ?? 0;
  const isPersonalBest = results?.isPersonalBest ?? false;
  const difficulty = results?.difficulty || '';

  function handleShare() {
    const text = `Just scored ${score}% on ${gameType} in Day ${dayNumber} of my 90-day MBB prep! 🎯 Level — ${levelName} #StratEdge #MBBprep #Consulting`;
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  const scoreColor = score >= 80 ? '#22c55e' : score >= 50 ? '#E5A22E' : '#DE5E5E';

  return (
    <div
      style={{
        background: '#0d1117',
        minHeight: '100%',
        padding: '32px 24px',
        maxWidth: '680px',
        margin: '0 auto',
        animation: 'results-fade-in 0.4s ease forwards',
      }}
    >
      {/* Score Counter */}
      <div style={{ textAlign: 'center', marginBottom: '28px' }}>
        <div
          style={{
            fontSize: '88px',
            fontWeight: '900',
            fontFamily: 'monospace',
            color: scoreColor,
            lineHeight: '1',
            letterSpacing: '-2px',
          }}
        >
          {animatedScore}
          <span style={{ fontSize: '40px', color: '#64748b' }}>%</span>
        </div>

        {/* XP badge */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            background: '#F59E0B22',
            border: '1px solid #F59E0B55',
            borderRadius: '999px',
            padding: '6px 16px',
            marginTop: '10px',
            animation: 'xp-fly-up 0.6s ease 1.2s forwards',
            opacity: 1,
          }}
        >
          <span style={{ fontSize: '14px', fontWeight: '800', color: '#E5A22E', fontFamily: 'monospace' }}>
            +{animatedXP} XP
          </span>
        </div>

        {/* Personal Best banner */}
        {isPersonalBest && (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              background: '#F59E0B15',
              border: '1px solid #F59E0B66',
              borderRadius: '10px',
              padding: '10px 20px',
              marginTop: '14px',
              animation: 'pb-glow 2s infinite',
            }}
          >
            <span style={{ fontSize: '18px' }}>🏆</span>
            <span style={{ fontSize: '14px', fontWeight: '700', color: '#E5A22E' }}>New Personal Best!</span>
          </div>
        )}

        {/* Game type + day context */}
        <div style={{ marginTop: '12px', fontSize: '13px', color: '#64748b' }}>
          {gameType} · Day {dayNumber} · {levelName}
        </div>
      </div>

      {/* Question Breakdown */}
      {questions.length > 0 && (
        <div style={{ marginBottom: '24px' }}>
          <h3 style={{ fontSize: '14px', fontWeight: '700', color: '#8b949e', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '14px' }}>
            Question Breakdown
          </h3>
          {questions.map((q, i) => (
            <QuestionRow key={i} q={q} index={i} />
          ))}
        </div>
      )}

      {/* Weakness panel */}
      {questions.length > 0 && (
        <div style={{ marginBottom: '28px' }}>
          <WeaknessPanel questions={questions} />
        </div>
      )}

      {/* Action buttons */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '16px' }}>
        <button
          onClick={onPlayAgain}
          style={{
            padding: '14px',
            background: '#1FC1A1',
            color: '#0d1117',
            border: 'none',
            borderRadius: '10px',
            fontSize: '15px',
            fontWeight: '700',
            cursor: 'pointer',
            transition: 'background 0.2s',
          }}
          onMouseEnter={e => (e.currentTarget.style.background = '#00bfa0')}
          onMouseLeave={e => (e.currentTarget.style.background = '#1FC1A1')}
        >
          Play Again
        </button>

        <button
          onClick={onTryHarder}
          disabled={difficulty === 'Hard'}
          title={difficulty === 'Hard' ? 'Already on Hard difficulty' : 'Step up the challenge'}
          style={{
            padding: '14px',
            background: difficulty === 'Hard' ? '#1a1a2e' : '#1e293b',
            color: difficulty === 'Hard' ? '#4a5568' : '#E2E8F0',
            border: `1px solid ${difficulty === 'Hard' ? '#21262d' : '#334155'}`,
            borderRadius: '10px',
            fontSize: '15px',
            fontWeight: '600',
            cursor: difficulty === 'Hard' ? 'not-allowed' : 'pointer',
            transition: 'all 0.2s',
          }}
          onMouseEnter={e => { if (difficulty !== 'Hard') e.currentTarget.style.borderColor = '#1FC1A1'; }}
          onMouseLeave={e => { if (difficulty !== 'Hard') e.currentTarget.style.borderColor = '#334155'; }}
        >
          {difficulty === 'Hard' ? 'Already on Hard 💪' : 'Try Harder →'}
        </button>

        <button
          onClick={onBackToArena}
          style={{
            padding: '14px',
            background: 'transparent',
            color: '#64748b',
            border: '1px solid #21262d',
            borderRadius: '10px',
            fontSize: '15px',
            fontWeight: '600',
            cursor: 'pointer',
            transition: 'all 0.2s',
          }}
          onMouseEnter={e => { e.currentTarget.style.color = '#E2E8F0'; e.currentTarget.style.borderColor = '#334155'; }}
          onMouseLeave={e => { e.currentTarget.style.color = '#64748b'; e.currentTarget.style.borderColor = '#21262d'; }}
        >
          Back to Arena
        </button>
      </div>

      {/* Share button */}
      <button
        onClick={handleShare}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '8px',
          width: '100%',
          padding: '12px',
          background: copied ? '#052e16' : 'transparent',
          color: copied ? '#22c55e' : '#8b949e',
          border: `1px solid ${copied ? '#22c55e44' : '#21262d'}`,
          borderRadius: '10px',
          fontSize: '14px',
          fontWeight: '500',
          cursor: 'pointer',
          transition: 'all 0.2s',
        }}
      >
        {copied ? '✓ Copied to clipboard!' : '📤 Share your result'}
      </button>
    </div>
  );
}
