import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Gamepad2, Zap, Calculator, Puzzle, MessageSquare,
  Trophy, Star, ChevronRight, Flame, Lock, RefreshCw, CheckCircle2, X
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import CaseFrameworkBlitz from '../games/CaseFrameworkBlitz';
import EstimationArena from '../games/EstimationArena';
import StrategicLogicPuzzles from '../games/StrategicLogicPuzzles';
import PromptEngineeringChallenge from '../games/PromptEngineeringChallenge';
import PostSessionResults from '../components/PostSessionResults';
import BorderTrail from '../components/BorderTrail';
import { ACHIEVEMENTS } from '../data/achievements';
import { refreshBrainGames, needsDailyRefresh, getLastRefresh, getLastRefreshResult } from '../lib/braingamesRefresh';
import { getDoneItems, getDoneCount } from '../lib/braingamesDone';
import { getCardsCached, cardsFetchedAt, getCardMix } from '../lib/sourceCards';
import { getGroundingStatus } from '../lib/groundedGeneration';

const GAME_LABELS = { case: 'Case Framework', estimation: 'Estimation', puzzles: 'Logic Puzzles', prompt: 'Prompt Eng.' };
const GAME_COLORS = { case: '#1FC1A1', estimation: '#E5A22E', puzzles: '#997BE0', prompt: '#2FB186' };

function CompletedModal({ onClose }) {
  const items = getDoneItems();
  const grouped = items.reduce((acc, it) => { (acc[it.game] = acc[it.game] || []).push(it); return acc; }, {});

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, backdropFilter: 'blur(8px)', padding: 20 }}>
      <div className="glass-card" style={{ padding: 28, maxWidth: 640, width: '100%', maxHeight: '82vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <div style={{ fontFamily: '"Instrument Serif", serif', fontSize: 24, color: '#E2E8F0' }}>Completed problems</div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'rgba(226,232,240,0.5)' }}><X size={18} /></button>
        </div>
        <div style={{ fontSize: 12.5, color: 'rgba(226,232,240,0.45)', marginBottom: 20 }}>
          {items.length} problem{items.length !== 1 ? 's' : ''} mastered. These never reappear in new sessions.
        </div>

        {items.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '32px 0', fontSize: 13, color: 'rgba(226,232,240,0.4)' }}>
            No completed problems yet. Answer questions correctly to bank them here.
          </div>
        ) : Object.entries(grouped).map(([game, list]) => (
          <div key={game} style={{ marginBottom: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <div style={{ width: 8, height: 8, borderRadius: 2, background: GAME_COLORS[game] }} />
              <span style={{ fontSize: 13, fontWeight: 700, color: GAME_COLORS[game] }}>{GAME_LABELS[game] || game}</span>
              <span style={{ fontSize: 11, color: 'rgba(226,232,240,0.4)', background: 'rgba(255,255,255,0.06)', borderRadius: 4, padding: '1px 7px' }}>{list.length}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {list.map(it => (
                <div key={it.hash} style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 8, padding: '10px 12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3 }}>
                    <CheckCircle2 size={13} color="#2FB186" style={{ flexShrink: 0 }} />
                    <span style={{ fontSize: 13, color: '#E2E8F0', fontWeight: 600 }}>{it.title || it.snippet.slice(0, 60)}</span>
                    {it.difficulty && <span style={{ fontSize: 10, color: 'rgba(226,232,240,0.4)', background: 'rgba(255,255,255,0.05)', borderRadius: 4, padding: '1px 6px' }}>{it.difficulty}</span>}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'rgba(226,232,240,0.45)', paddingLeft: 21, lineHeight: 1.4 }}>{it.snippet}…</div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const GAMES = [
  {
    id: 'case',
    label: 'Case Framework Blitz',
    icon: Zap,
    color: '#1FC1A1',
    description: 'Identify the right framework and build an issue tree under time pressure.',
    xpPerSession: '75–200 XP',
    totalQuestions: 25,
    skillTags: ['Structured thinking', 'Framework selection', 'MECE'],
  },
  {
    id: 'estimation',
    label: 'Estimation Arena',
    icon: Calculator,
    color: '#E5A22E',
    description: 'Market sizing drills with step-by-step methodology and benchmark comparisons.',
    xpPerSession: '50–150 XP',
    totalQuestions: 20,
    skillTags: ['Quantitative reasoning', 'Market sizing', 'Mental math'],
  },
  {
    id: 'puzzles',
    label: 'Strategic Logic Puzzles',
    icon: Puzzle,
    color: '#997BE0',
    description: 'Competitive strategy, game theory, and pattern recognition challenges.',
    xpPerSession: '50–175 XP',
    totalQuestions: 15,
    skillTags: ['Game theory', 'Logic', 'Pattern recognition'],
  },
  {
    id: 'prompt',
    label: 'Prompt Engineering',
    icon: MessageSquare,
    color: '#2FB186',
    description: 'Write consulting-grade AI prompts and self-score against model answers.',
    xpPerSession: '50–150 XP',
    totalQuestions: 15,
    skillTags: ['AI fluency', 'Communication', 'Problem framing'],
  },
];
// The Case Simulator deliberately does NOT live here. It is multi-turn, runs on
// your own casebook rather than the weekly pool, and renders its own evaluation
// — see pages/CaseRoom.jsx.

function GameCard({ game, onPlay, isDailyComplete, gamesPlayedToday }) {
  const Icon = game.icon;

  return (
    <div
      className="glass-card"
      style={{
        padding: 24,
        cursor: 'pointer',
        transition: 'all 0.25s ease',
        borderColor: 'rgba(255,255,255,0.06)',
        position: 'relative',
        overflow: 'hidden',
      }}
      onClick={() => onPlay(game.id)}
      onMouseEnter={e => {
        e.currentTarget.style.borderColor = `${game.color}40`;
        e.currentTarget.style.transform = 'translateY(-2px)';
      }}
      onMouseLeave={e => {
        e.currentTarget.style.borderColor = 'rgba(255,255,255,0.06)';
        e.currentTarget.style.transform = 'translateY(0)';
      }}
    >
      <div style={{
        position: 'absolute', top: 0, right: 0, width: 100, height: 100,
        background: `radial-gradient(circle, ${game.color}12 0%, transparent 70%)`,
      }} />

      {isDailyComplete && (
        <div style={{
          position: 'absolute', top: 12, right: 12,
          background: 'rgba(47,177,134,0.15)', border: '1px solid rgba(47,177,134,0.3)',
          borderRadius: 6, padding: '3px 8px', fontSize: 11, color: '#2FB186', fontWeight: 600,
        }}>
          ✓ Daily Done
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, marginBottom: 16 }}>
        <div style={{
          width: 48, height: 48, borderRadius: 12, flexShrink: 0,
          background: `${game.color}15`,
          border: `1px solid ${game.color}30`,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <Icon size={22} color={game.color} />
        </div>
        <div>
          <div style={{ fontFamily: '"Instrument Serif", serif', fontSize: 20, color: '#E2E8F0', lineHeight: 1.2 }}>
            {game.label}
          </div>
          <div style={{ fontSize: 11, color: game.color, marginTop: 4, fontWeight: 600 }}>
            {game.xpPerSession} per session
          </div>
        </div>
      </div>

      <p style={{ fontSize: 13.5, color: 'rgba(226,232,240,0.65)', lineHeight: 1.6, marginBottom: 16 }}>
        {game.description}
      </p>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 16 }}>
        {game.skillTags.map(tag => (
          <span key={tag} style={{
            fontSize: 11, padding: '3px 8px', borderRadius: 4,
            background: `${game.color}10`, color: game.color,
            border: `1px solid ${game.color}20`,
          }}>
            {tag}
          </span>
        ))}
      </div>

      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        paddingTop: 12, borderTop: '1px solid rgba(255,255,255,0.06)',
      }}>
        <span style={{ fontSize: 12, color: 'rgba(226,232,240,0.4)' }}>
          {game.totalQuestions}+ unique questions
        </span>
        <div style={{
          display: 'flex', alignItems: 'center', gap: 6,
          fontSize: 13, color: game.color, fontWeight: 600,
        }}>
          Play Now <ChevronRight size={14} />
        </div>
      </div>
    </div>
  );
}

function DailyChallengeBanner({ completedCount, onStartDaily }) {
  const allDone = completedCount >= 4;

  return (
    <div style={{
      background: allDone
        ? 'linear-gradient(135deg, rgba(47,177,134,0.15), rgba(31,193,161,0.08))'
        : 'linear-gradient(135deg, rgba(229,162,46,0.12), rgba(31,193,161,0.06))',
      border: `1px solid ${allDone ? 'rgba(47,177,134,0.3)' : 'rgba(229,162,46,0.25)'}`,
      borderRadius: 12, padding: '20px 24px',
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      marginBottom: 32, flexWrap: 'wrap', gap: 12,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <div style={{
          width: 48, height: 48, borderRadius: 12,
          background: allDone ? 'rgba(47,177,134,0.2)' : 'rgba(229,162,46,0.2)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          {allDone ? <Trophy size={24} color="#2FB186" /> : <Flame size={24} color="#E5A22E" />}
        </div>
        <div>
          <div style={{ fontFamily: '"Instrument Serif", serif', fontSize: 18, color: '#E2E8F0' }}>
            {allDone ? '🏆 Daily 4 Complete!' : 'Daily 4 Challenge'}
          </div>
          <div style={{ fontSize: 13, color: 'rgba(226,232,240,0.55)', marginTop: 2 }}>
            {allDone
              ? 'All 4 games completed today. Come back tomorrow!'
              : `Complete all 4 games today — ${completedCount}/4 done`}
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ display: 'flex', gap: 8 }}>
          {GAMES.map((g, i) => (
            <div key={g.id} style={{
              width: 32, height: 32, borderRadius: 8,
              background: i < completedCount ? `${g.color}25` : 'rgba(255,255,255,0.06)',
              border: `1px solid ${i < completedCount ? g.color : 'rgba(255,255,255,0.1)'}40`,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <g.icon size={14} color={i < completedCount ? g.color : 'rgba(226,232,240,0.3)'} />
            </div>
          ))}
        </div>
        {!allDone && (
          <button className="btn-primary" onClick={onStartDaily} style={{ whiteSpace: 'nowrap' }}>
            Start Daily →
          </button>
        )}
      </div>
    </div>
  );
}

export default function BrainGames() {
  const { gameId } = useParams();
  const navigate = useNavigate();
  const { state, markDailyChallengeComplete, isDailyChallengeComplete, unlockAchievement } = useApp();
  const [activeGame, setActiveGame] = useState(gameId || null);
  const [difficulty, setDifficulty] = useState('Mixed');
  const [sessionResult, setSessionResult] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [showCompleted, setShowCompleted] = useState(false);
  const [doneCount, setDoneCount] = useState(() => getDoneCount());
  const [lastRefresh, setLastRefresh] = useState(() => getLastRefresh());
  const [cardCount, setCardCount] = useState(() => getCardsCached().length);
  const [cardMix, setCardMix] = useState(() => getCardMix());
  const [lastSweep, setLastSweep] = useState(() => cardsFetchedAt());
  const [grounding, setGrounding] = useState(() => getGroundingStatus());
  const [refreshResult, setRefreshResult] = useState(() => getLastRefreshResult());

  // Keep the done count fresh when returning from a session
  useEffect(() => { setDoneCount(getDoneCount()); }, [sessionResult, activeGame, showCompleted]);

  // Note: daily generation is centralized in the app-level batched job
  // (useDailyGroqRefresh). The button below is the manual lever; variety is
  // guaranteed by the done-store, so we don't regenerate pools on every visit.

  const handleRefresh = async () => {
    setRefreshing(true);
    const result = await refreshBrainGames(difficulty);
    setRefreshResult(result);
    setRefreshing(false);
    setLastRefresh(getLastRefresh());
    setCardCount(getCardsCached().length);
    setCardMix(getCardMix());
    setLastSweep(cardsFetchedAt());
    setGrounding(getGroundingStatus());
  };

  const todayGames = GAMES.filter(g => isDailyChallengeComplete(g.id));

  const handleGameComplete = (gameId, result) => {
    markDailyChallengeComplete(gameId);
    // Check personal best
    const prevBest = (state.personalBests?.[gameId]?.accuracy || 0);
    const isPersonalBest = result.score > prevBest;

    setSessionResult({
      gameId,
      score: result.score || 0,
      xpEarned: result.xp || result.xpEarned || 0,
      isPersonalBest,
      questions: result.questions || [],
      difficulty: result.difficulty,
    });

    // Check and unlock achievements
    const unlocked = state.achievements || [];
    const totalAfter = state.gamesPlayedTotal + 1;
    if (!unlocked.includes('first_game')) unlockAchievement('first_game');
    if (!unlocked.includes('perfect_score') && result.score === 100) unlockAchievement('perfect_score');
    if (!unlocked.includes('hard_mode') && result.difficulty === 'Hard' && result.score > 0) unlockAchievement('hard_mode');
    if (!unlocked.includes('games_50') && totalAfter >= 50) unlockAchievement('games_50');
    if (!unlocked.includes('streak_3') && state.streak >= 3) unlockAchievement('streak_3');
    if (!unlocked.includes('streak_7') && state.streak >= 7) unlockAchievement('streak_7');
  };

  const handlePlay = (id) => {
    setActiveGame(id);
    navigate(`/games/${id}`, { replace: true });
  };

  const handleBack = () => {
    setSessionResult(null);
    setActiveGame(null);
    navigate('/games', { replace: true });
  };

  // Post-session results view
  if (sessionResult) {
    const game = GAMES.find(g => g.id === sessionResult.gameId);
    return (
      <div style={{ padding: '32px 32px 60px' }}>
        <div style={{ maxWidth: 900, margin: '0 auto' }}>
          <PostSessionResults
            results={sessionResult}
            gameType={game?.label || 'Game'}
            onPlayAgain={() => { setSessionResult(null); }}
            onTryHarder={() => { setSessionResult(null); }}
            onBackToArena={() => { setSessionResult(null); setActiveGame(null); navigate('/games', { replace: true }); }}
            dayNumber={null}
            levelName=""
          />
        </div>
      </div>
    );
  }

  // Game view
  if (activeGame) {
    const game = GAMES.find(g => g.id === activeGame);
    return (
      <div style={{ padding: '32px 32px 60px' }}>
        <div style={{ maxWidth: 900, margin: '0 auto' }}>
          {/* Back + Header */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 28 }}>
            <button
              onClick={handleBack}
              style={{
                background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)',
                borderRadius: 8, padding: '8px 14px', cursor: 'pointer',
                fontSize: 13, color: 'rgba(226,232,240,0.7)', display: 'flex', alignItems: 'center', gap: 6,
              }}
            >
              ← Back
            </button>
            {game && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <game.icon size={18} color={game.color} />
                <span style={{ fontFamily: '"Instrument Serif", serif', fontSize: 22, color: '#E2E8F0' }}>
                  {game.label}
                </span>
              </div>
            )}
          </div>

          {activeGame === 'case' && (
            <CaseFrameworkBlitz
              difficulty={difficulty}
              onComplete={(r) => handleGameComplete('case', r)}
            />
          )}
          {activeGame === 'estimation' && (
            <EstimationArena
              difficulty={difficulty}
              onComplete={(r) => handleGameComplete('estimation', r)}
            />
          )}
          {activeGame === 'puzzles' && (
            <StrategicLogicPuzzles
              difficulty={difficulty}
              onComplete={(r) => handleGameComplete('puzzles', r)}
            />
          )}
          {activeGame === 'prompt' && (
            <PromptEngineeringChallenge
              difficulty={difficulty}
              onComplete={(r) => handleGameComplete('prompt', r)}
            />
          )}
        </div>
      </div>
    );
  }

  // Arena view
  return (
    <div style={{ padding: '32px 32px 60px' }}>
      <div style={{ maxWidth: 1100, margin: '0 auto' }}>
        {/* Header */}
        <div style={{ marginBottom: 32 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <Gamepad2 size={20} color="#1FC1A1" />
            <h1 className="section-title" style={{ fontSize: 36 }}>Brain games arena</h1>
          </div>
          <p style={{ color: 'rgba(226,232,240,0.5)', fontSize: 14, maxWidth: 560 }}>
            Four modules tuned to your priorities — MBB case cracking first, AI product sense second. Every problem is tagged by skill and feeds your readiness radar.
          </p>
        </div>

        {/* Refresh + completed controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24, flexWrap: 'wrap' }}>
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            style={{
              position: 'relative',
              display: 'flex', alignItems: 'center', gap: 8, padding: '8px 16px', borderRadius: 8,
              cursor: refreshing ? 'default' : 'pointer', fontSize: 13, fontWeight: 600,
              background: 'rgba(31,193,161,0.1)', border: '1px solid rgba(31,193,161,0.3)', color: '#1FC1A1',
              opacity: refreshing ? 0.75 : 1,
            }}
          >
            <BorderTrail active={refreshing} radius={8} size={56} duration={1.8} />
            <RefreshCw size={14} style={{ animation: refreshing ? 'spin 1s linear infinite' : 'none' }} />
            {refreshing ? 'Generating fresh problems…' : 'Refresh problems'}
          </button>
          <button
            onClick={() => setShowCompleted(true)}
            style={{
              display: 'flex', alignItems: 'center', gap: 8, padding: '8px 16px', borderRadius: 8,
              cursor: 'pointer', fontSize: 13, fontWeight: 600,
              background: 'rgba(47,177,134,0.08)', border: '1px solid rgba(47,177,134,0.25)', color: '#2FB186',
            }}
          >
            <CheckCircle2 size={14} /> Completed ({doneCount})
          </button>
          {lastRefresh && (
            <span style={{ fontSize: 12, color: 'rgba(226,232,240,0.4)' }}>
              Last refreshed {lastRefresh === new Date().toISOString().slice(0, 10) ? 'today' : lastRefresh}
            </span>
          )}
        </div>

        {/* Source-card grounding visibility — silence here would mean silent degradation */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 24, flexWrap: 'wrap', fontSize: 11.5, color: 'rgba(226,232,240,0.4)' }}>
          <span>
            📎 {cardCount} source card{cardCount !== 1 ? 's' : ''}
            {cardMix.vault + cardMix.feed > 0 && (
              <span style={{ opacity: 0.7 }}> ({cardMix.vault} vault · {cardMix.feed} feed)</span>
            )}
            {lastSweep ? ` · last swept ${new Date(lastSweep).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : ' · not yet swept'}
          </span>
          {refreshResult?.games && (
            <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {refreshResult.games.map(g => (
                <span key={g.game} title={g.error} style={{ color: g.ok ? '#2FB186' : '#DE5E5E' }}>
                  {g.game} {g.ok ? `${g.count}` : '✕'}
                </span>
              ))}
            </span>
          )}
          {(grounding.estimation || grounding.case) && (
            <span>
              grounded {(grounding.estimation?.grounded || 0) + (grounding.case?.grounded || 0)} / dropped {(grounding.estimation?.dropped || 0) + (grounding.case?.dropped || 0)} <span style={{ opacity: 0.6 }}>(last run)</span>
            </span>
          )}
        </div>

        {showCompleted && <CompletedModal onClose={() => setShowCompleted(false)} />}

        {/* Daily challenge banner */}
        <DailyChallengeBanner
          completedCount={todayGames.length}
          onStartDaily={() => handlePlay(GAMES.find(g => !isDailyChallengeComplete(g.id))?.id || 'case')}
        />

        {/* Difficulty selector */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
          <span style={{ fontSize: 13, color: 'rgba(226,232,240,0.5)' }}>Default difficulty:</span>
          {['Easy', 'Medium', 'Hard', 'Mixed'].map(d => (
            <button
              key={d}
              onClick={() => setDifficulty(d)}
              style={{
                padding: '6px 14px', borderRadius: 6, cursor: 'pointer', fontSize: 12, fontWeight: 600,
                background: difficulty === d ? 'rgba(31,193,161,0.15)' : 'rgba(255,255,255,0.04)',
                border: `1px solid ${difficulty === d ? 'rgba(31,193,161,0.4)' : 'rgba(255,255,255,0.08)'}`,
                color: difficulty === d ? '#1FC1A1' : 'rgba(226,232,240,0.5)',
                transition: 'all 0.15s',
              }}
            >
              {d}
            </button>
          ))}
        </div>

        {/* Game grid */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
          {GAMES.map(game => (
            <GameCard
              key={game.id}
              game={game}
              onPlay={handlePlay}
              isDailyComplete={isDailyChallengeComplete(game.id)}
            />
          ))}
        </div>

        {/* XP Legend */}
        <div className="glass-card" style={{ padding: '20px 24px', marginTop: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <Star size={14} color="#E5A22E" />
            <span style={{ fontSize: 12, color: '#E5A22E', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              XP System
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
            {[
              { label: 'Complete session', xp: '15–40 XP', color: '#1FC1A1' },
              { label: 'Daily 4 Challenge', xp: '+50 XP bonus', color: '#E5A22E' },
              { label: 'Perfect score', xp: '2× multiplier', color: '#2FB186' },
              { label: 'Hard difficulty', xp: '3× multiplier', color: '#DE5E5E' },
            ].map(item => (
              <div key={item.label} style={{
                padding: '10px 12px', background: 'rgba(255,255,255,0.03)', borderRadius: 8,
                border: '1px solid rgba(255,255,255,0.06)',
              }}>
                <div style={{ fontSize: 12, color: item.color, fontWeight: 700, fontFamily: '"JetBrains Mono", monospace' }}>
                  {item.xp}
                </div>
                <div style={{ fontSize: 11, color: 'rgba(226,232,240,0.5)', marginTop: 3 }}>{item.label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
