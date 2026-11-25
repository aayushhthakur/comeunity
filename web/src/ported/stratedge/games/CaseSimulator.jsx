import { useState, useRef, useEffect, useCallback } from 'react';
import {
  Upload, FileText, Loader2, ArrowRight, Building2,
  Award, Sparkles, CheckCircle2, AlertCircle, Trophy,
} from 'lucide-react';
import AnimatedTabs from '../components/AnimatedTabs';
import BorderTrail from '../components/BorderTrail';
import { useApp } from '../context/AppContext';
import { markProblemCorrect } from '../lib/braingamesDone';
import { itemXP } from '../lib/xpModel';
import {
  listCasebooks, addCasebook, deleteCasebook, getActiveCasebook,
  getActiveCasebookId, setActiveCasebookId, saveCasebookHandle, clearCasebookHandle,
} from '../lib/casebookStore';
import {
  hasGeminiKey, uploadCasebook, sendTurn, assessability,
} from '../lib/caseSimulator';
import { openCase, factSheetForPrompt, factSheetForScoring } from '../lib/caseFactSheet';
import { initAlignment, applyTurn, signalBars, reliabilityCounts } from '../lib/caseAlignment';
import {
  requestScore, deriveFirmLenses, isMastered, scoreQuality, logLine,
  ROWS, ROW_LABEL, ANCHORS, EVIDENCE_KEYS, EVIDENCE_LABEL, NOT_ASSESSABLE, TOTAL_MAX,
} from '../lib/caseScore';
import { compareTranscript, computeMetrics, phaseBreakdown, PHASES, STATE } from '../lib/caseComparison';
import InsightSphere from '../components/InsightSphere';

// ─────────────────────────────────────────────────────────────────────────────
// MBB Case Simulator — a full interactive case interview against your own
// casebook, scored on the case-interviewer skill's 16-point rubric.
//
// Unlike the other four games this is multi-turn and content-agnostic: the
// casebook is yours, so there is no generation-quality problem to fight.
//
// Scores that could not be parsed render as "—" rather than a number. The
// standalone original defaulted unparsed fields to 4/5, an overall of 80/100
// and "Make an Offer", which meant a broken evaluation looked like a good
// interview. A prep tool that flatters you is worse than no tool.
//
// The three firm panels are still here, but they are DERIVED from the rubric
// rather than scored separately — see caseScore.js for why that matters.
// ─────────────────────────────────────────────────────────────────────────────

/** Band pill colours, keyed by the tone caseScore assigns. */
const BAND_TONE = {
  gold:  { bg: 'rgba(234,179,8,0.15)',   fg: '#EAB308' },
  green: { bg: 'rgba(47,177,134,0.15)',  fg: '#2FB186' },
  amber: { bg: 'rgba(229,162,46,0.15)',  fg: '#E5A22E' },
  red:   { bg: 'rgba(222,94,94,0.15)',   fg: '#DE5E5E' },
};

const STATE_KEY = 'se_casesim_state';

// How long a Files API handle is reused for the SAME casebook. Well inside
// Gemini's 48h retention, and short enough that a handle deleted server-side
// self-corrects quickly. Switching or re-adding a book drops it immediately.
const HANDLE_TTL_MS = 30 * 60 * 1000;

// Module scope, not a ref: leaving Case Room and coming back unmounts the
// component, and a per-instance cache would re-upload the casebook every time
// you navigated away. Cleared on reload, which is the correct blast radius.
let handleCache = null; // { id, file, at }

const PHASE = { IDLE: 'IDLE', INIT: 'INIT', INTERVIEW: 'INTERVIEW', EVAL: 'EVAL' };

const FIRM = {
  mckinsey: { name: 'McKinsey & Company', color: '#0032A0', icon: Building2, lens: '5 Core Dimensions' },
  bain: { name: 'Bain & Company', color: '#E02020', icon: Award, lens: 'Official Evaluation Form' },
  bcg: { name: 'Boston Consulting Group', color: '#00945E', icon: Sparkles, lens: 'Core Criteria' },
};

/** Renders a 1-5 score, or an explicit "not scored" dash. Never invents one. */
function Score({ v, max = 5 }) {
  if (v === null || v === undefined) {
    return <span title="Not scored — the panel did not return this dimension" style={{ color: 'rgba(226,232,240,0.3)' }}>—</span>;
  }
  return <span>{v}<span style={{ opacity: 0.4, fontSize: '0.7em' }}>/{max}</span></span>;
}

function Row({ label, value, note }) {
  return (
    <div style={{ padding: '10px 12px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5, fontWeight: 600, color: '#E2E8F0' }}>
        <span>{label}</span>
        <Score v={value} />
      </div>
      {note && <div style={{ fontSize: 10.5, color: 'rgba(226,232,240,0.45)', marginTop: 3 }}>{note}</div>}
    </div>
  );
}

export default function CaseSimulator({ onComplete }) {
  const { addXP, recordGameResult } = useApp();

  const [phase, setPhase] = useState(PHASE.IDLE);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [booting, setBooting] = useState(true);
  const [file, setFile] = useState(null);          // { uri, mimeType, name } — this SESSION's handle
  const [books, setBooks] = useState([]);          // library: [{ id, name, size, uploadedAt }]
  const [activeId, setActiveId] = useState(null);  // selected casebook id
  const [picker, setPicker] = useState(false);     // casebook list expanded?
  const [initStage, setInitStage] = useState(null); // 'uploading' | 'picking' | 'extracting'
  const [retryNote, setRetryNote] = useState(null);  // surfaced when Gemini is busy
  // The case's territory. Internal — never rendered, never in a message.
  const [factSheet, setFactSheet] = useState(null);
  // Alignment is now a running state object, not a number the model reports.
  const [align, setAlign] = useState(initAlignment);
  const alignment = align.alignment;
  const [evaluation, setEvaluation] = useState(null);
  const [evalError, setEvalError] = useState(null);
  const [comparison, setComparison] = useState(null);
  const [comparing, setComparing] = useState(false);
  const [comparisonError, setComparisonError] = useState(null);
  const [caseTitle, setCaseTitle] = useState(null);
  const [error, setError] = useState(null);
  const [firmTab, setFirmTab] = useState('all');

  const endRef = useRef(null);
  const fileRef = useRef(null);


  const activeBook = books.find(b => b.id === activeId) || null;

  // Gemini 503s are common on the free tier. The retry is automatic; this just
  // makes the wait legible instead of looking like another hang.
  const onRetry = useCallback(({ attempt, max, nextModel, waitMs }) => {
    setRetryNote(nextModel
      ? `Gemini is busy — switching to ${nextModel}…`
      : `Gemini is busy (attempt ${attempt}/${max}) — retrying in ${Math.max(1, Math.round(waitMs / 1000))}s…`);
  }, []);

  // Restore transcript + casebook handle
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STATE_KEY) || 'null');
      if (saved) {
        setPhase(saved.phase || PHASE.IDLE);
        setMessages(saved.messages || []);
        setEvaluation(saved.evaluation || null);
        setAlign(saved.align ?? initAlignment());
        setFactSheet(saved.factSheet ?? null);
        setCaseTitle(saved.caseTitle || null);
      }
    } catch { /* corrupt state — start clean */ }

    // Load the library and the selection. Deliberately does NOT restore a Files
    // API handle: a handle minted in an earlier session is the stale reference
    // that made every Start Interview fail with a raw API error. Each interview
    // resolves its own — see ensureHandle.
    refreshLibrary()
      .catch(() => {})
      .finally(() => setBooting(false));
  }, []);

  const refreshLibrary = useCallback(async () => {
    const [list, id] = await Promise.all([listCasebooks(), getActiveCasebookId()]);
    setBooks(list);
    // Heal a selection left pointing at a deleted book.
    const valid = list.some(b => b.id === id) ? id : (list[0]?.id ?? null);
    if (valid !== id) await setActiveCasebookId(valid);
    setActiveId(valid);
    return valid;
  }, []);

  useEffect(() => {
    if (phase === PHASE.IDLE) return;
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify({ phase, messages, evaluation, align, factSheet, caseTitle }));
    } catch (e) {
      if (e?.name === 'QuotaExceededError') {
        // Drop the transcript rather than lose the scorecard.
        try { localStorage.setItem(STATE_KEY, JSON.stringify({ phase, evaluation, align, factSheet, caseTitle })); } catch { /* give up */ }
      }
    }
  }, [phase, messages, evaluation, align, factSheet, caseTitle]);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  // ── casebook ───────────────────────────────────────────────────────────────
  /**
   * Resolve a usable Files API handle for the ACTIVE casebook.
   *
   * `fresh` is passed when an interview begins: the book is re-uploaded so the
   * case always comes from whatever is selected right now, which is what makes
   * swapping casebooks work. Within a running interview the handle is reused, so
   * turns still reference the PDF by handle instead of re-sending 5–20MB — the
   * Files API win the original was built for is kept.
   */
  const ensureHandle = useCallback(async ({ fresh = false } = {}) => {
    if (file && !fresh) return file;

    const rec = await getActiveCasebook();
    if (!rec) throw new Error('No casebook selected — add one first.');
    if (!rec.base64) throw new Error(`"${rec.name}" has no stored bytes — re-add the PDF.`);

    // Reuse a handle minted for THIS book recently. Re-uploading on every single
    // interview cost 3s on a 411-byte test PDF and far more on a real 5–20MB
    // casebook — paid before every case. The requirement is that the case comes
    // from the book selected NOW, which is satisfied by keying the cache to the
    // book id and dropping it the moment you switch, add or delete one.
    const cached = handleCache;
    if (!fresh && cached && cached.id === rec.id && Date.now() - cached.at < HANDLE_TTL_MS) {
      setFile(cached.file);
      return cached.file;
    }

    setInitStage('uploading');
    const f = await uploadCasebook(rec.base64, rec.name || 'casebook.pdf');
    handleCache = { id: rec.id, file: f, at: Date.now() };
    setFile(f);
    // Cached for reference/debugging only; never trusted across sessions.
    await saveCasebookHandle(rec.id, {
      fileUri: f.uri,
      fileName: f.name,
      fileExpiry: new Date(Date.now() + 47 * 3600 * 1000).toISOString(),
    }).catch(() => {});
    return f;
  }, [file]);

  /**
   * Run `fn` with a handle, and if it fails in a way that looks like a dead
   * handle, re-upload once and retry. Previously a stale handle was a dead end:
   * the only escape was the destructive reset that also wiped your transcript.
   */
  const withHandle = useCallback(async (fn) => {
    const f = await ensureHandle();
    try {
      return await fn(f);
    } catch (err) {
      const msg = String(err?.message || err);
      if (!/not found|PERMISSION_DENIED|403|404|expired|invalid/i.test(msg)) throw err;
      const id = await getActiveCasebookId();
      if (id) await clearCasebookHandle(id).catch(() => {});
      handleCache = null;
      setFile(null);
      const fresh = await ensureHandle({ fresh: true });
      return await fn(fresh);
    }
  }, [ensureHandle]);

  const handleUpload = async (e) => {
    const f = e.target.files?.[0];
    if (fileRef.current) fileRef.current.value = '';
    if (!f) return;
    if (f.type !== 'application/pdf') { setError('That is not a PDF.'); return; }

    setLoading(true);
    setError(null);
    try {
      const base64 = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result).split(',')[1]);
        r.onerror = () => reject(new Error('Could not read that file'));
        r.readAsDataURL(f);
      });
      // Adds to the library and selects it — the previous casebook is kept.
      await addCasebook({ name: f.name, size: f.size, base64 });
      await refreshLibrary();
      handleCache = null;
      setFile(null); // next interview uploads the newly selected book
      setPicker(false);
    } catch (err) {
      setError(String(err.message || err));
    } finally {
      setLoading(false);
    }
  };

  /** Switch casebooks. Does not touch the transcript or your case history. */
  const selectBook = async (id) => {
    await setActiveCasebookId(id);
    setActiveId(id);
    handleCache = null;
    setFile(null); // force the next interview to load the newly selected book
    setError(null);
    setPicker(false);
  };

  const removeBook = async (id) => {
    await deleteCasebook(id);
    const stillActive = await refreshLibrary();
    handleCache = null;
    if (stillActive !== id) setFile(null);
  };

  // ── interview ──────────────────────────────────────────────────────────────
  const begin = async (isNew = false) => {
    setLoading(true);
    setError(null);
    setPhase(PHASE.INIT);
    setMessages([]);
    setEvaluation(null);
    setEvalError(null);
    try {
      // The handle cache is keyed to the selected book and dropped whenever you
      // switch or re-add one, so this always uses the book selected NOW.
      const f = await ensureHandle();

      // Two calls: pick the case, then convert it to a fact sheet. The title is
      // now read off the fact sheet rather than regex-scraped out of the opening
      // prose — the old `/Case Title:\s*(.*)/` match failed silently whenever the
      // model phrased the opening any other way, which left caseTitle null and
      // broke the "avoid repeating this case" logic on the next run.
      const fs = await openCase(f, {
        avoidTitle: isNew ? caseTitle : null,
        onRetry,
        onStage: setInitStage,
      });

      setFactSheet(fs);
      setCaseTitle(fs.caseTitle);
      // The opening is read verbatim from the fact sheet, so what the candidate
      // sees and what the interviewer holds cannot drift apart.
      setMessages([{ role: 'model', text: fs.opening }]);
      setAlign(initAlignment());
      setPhase(PHASE.INTERVIEW);
    } catch (err) {
      setError(String(err.message || err));
      setPhase(PHASE.IDLE);
    } finally {
      setLoading(false);
      setInitStage(null);
      setRetryNote(null);
    }
  };

  /**
   * Comparison runs separately from the rubric so a failure here never costs you
   * the scorecard. Errors are SURFACED, not swallowed — the previous version
   * caught and discarded them, so a failed comparison rendered as nothing at all
   * and looked like the feature simply hadn't run.
   */
  const runComparison = useCallback(async (f, history) => {
    setComparing(true);
    setComparisonError(null);
    try {
      const c = await compareTranscript(f, history, caseTitle, { onRetry });
      if (!c) {
        setComparisonError('The comparison came back unreadable — the model returned something that did not match the expected shape. Nothing has been inferred from it.');
        setComparison(null);
        return null;
      }
      setComparison(c);
      return c;
    } catch (err) {
      console.error('[caseComparison]', err);
      setComparisonError(String(err?.message || err));
      setComparison(null);
      return null;
    } finally {
      setComparing(false);
    }
  }, [caseTitle]);

  /**
   * Score the finished case, then compare, then award.
   *
   * ORDER MATTERS AND IT CHANGED. v1 awarded XP and retired the case the moment
   * the rubric came back, firing the comparison afterwards without awaiting it.
   * Mastery now requires self-reliance, which only the comparison knows, so the
   * award has to wait for it.
   *
   * (That v1 line was broken anyway: it called runComparison(f, ...) outside the
   * arrow function that bound `f`, so every evaluation threw a ReferenceError
   * after rendering the scorecard — which is why a valid score kept appearing
   * next to an error, and why the comparison never ran.)
   */
  const runScoring = useCallback(async (history, finalAlign, fs) => {
    setPhase(PHASE.EVAL);

    // Refuse to score a transcript with nothing in it. A single line previously
    // came back as 68/100, which actively misleads you about your readiness.
    const a = assessability(history);
    if (!a.ok) {
      setEvalError(a.reason);
      setEvaluation(null);
      setLoading(false);
      return;
    }
    if (!fs) {
      setEvalError('The fact sheet for this case is missing, so there is nothing to score against. Start a new case.');
      setEvaluation(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      // Scored against the FACT SHEET, not the casebook — no PDF read here.
      const score = await requestScore(factSheetForScoring(fs), history, {
        terminated: finalAlign.terminated,
        onRetry,
      });
      if (!score) {
        setEvalError('The scorer returned an unreadable result. Nothing has been scored — rerun it rather than trusting a partial one.');
        return;
      }
      setEvaluation(score);
      setEvalError(null);
      setLoading(false);

      // Comparison needs the casebook itself, so it is the one step still
      // holding a handle. A failure here costs the mastery gate, never the score.
      let selfReliance = null;
      try {
        const c = await withHandle(f => runComparison(f, history));
        // Metrics are computed locally from the returned arrays, as they always
        // have been — the model judges, the arithmetic stays here.
        selfReliance = c ? computeMetrics(c).selfReliance : null;
      } catch (err) {
        console.error('[caseComparison]', err);
        setComparisonError(String(err?.message || err));
        setComparing(false);
      }

      if (typeof score.points === 'number') {
        const xp = itemXP('Hard', scoreQuality(score), 0);
        addXP(xp);
        recordGameResult('casesim', {
          type: 'casesim',
          score: score.points,
          xpEarned: xp,
          // The trend view's row. Stored now because none of it can be
          // reconstructed from the transcript later.
          log: logLine(score, {
            caseTitle: fs.caseTitle,
            type: fs.type,
            rigour: fs.rigour,
            counts: reliabilityCounts(finalAlign),
            selfReliance,
          }),
        });

        // Mastered only on a real score you were not carried to.
        if (isMastered(score, selfReliance)) {
          markProblemCorrect('casesim', { title: fs.caseTitle || 'Case', scenario: fs.opening || '' }, { score: score.points });
        }
        onComplete?.({ score: score.points, xp });
      }
    } catch (err) {
      setEvalError(String(err.message || err));
    } finally {
      setLoading(false);
    }
  }, [withHandle, runComparison, addXP, recordGameResult, onComplete]);

  const send = async () => {
    const text = input.trim();
    if (!text || loading) return;
    setInput('');
    const next = [...messages, { role: 'user', text }];
    setMessages(next);
    setLoading(true);
    setError(null);
    try {
      // No casebook handle: the turn runs against the fact sheet alone.
      const turn = await sendTurn(factSheetForPrompt(factSheet), next, text, { onRetry });
      if (!turn) {
        setError('The interviewer returned an unreadable turn. Your message is still in the transcript — send it again.');
        return;
      }

      const withReply = [...next, { role: 'model', text: turn.reply }];
      setMessages(withReply);

      // The score is computed here, from this turn's three observables. The
      // model no longer reports a number at all.
      const nextAlign = applyTurn(align, turn);
      setAlign(nextAlign);

      if (turn.interviewOver || nextAlign.terminated) {
        await runScoring(withReply, nextAlign, factSheet);
      }
    } catch (err) {
      setError(String(err.message || err));
    } finally {
      setLoading(false);
    }
  };

  /**
   * Clear the current SESSION only — transcript, scorecard, alignment.
   *
   * It used to delete the casebook too, which is why swapping books cost you
   * your case state. Your casebook library and your case history (XP, the
   * mastery ledger, gameHistory) are untouched here.
   */
  const resetSession = () => {
    localStorage.removeItem(STATE_KEY);
    setPhase(PHASE.IDLE); setMessages([]); setFile(null);
    setEvaluation(null); setEvalError(null); setAlign(initAlignment()); setFactSheet(null); setCaseTitle(null); setError(null);
    setComparison(null); setComparisonError(null);
  };

  // ── render ─────────────────────────────────────────────────────────────────
  if (!hasGeminiKey()) {
    return (
      <div className="glass-card" style={{ padding: 32, textAlign: 'center' }}>
        <AlertCircle size={32} style={{ color: '#E5A22E', margin: '0 auto 12px' }} />
        <div style={{ fontSize: 15, fontWeight: 700, color: '#E2E8F0', marginBottom: 6 }}>Gemini key not configured</div>
        <div style={{ fontSize: 12.5, color: 'rgba(226,232,240,0.5)', lineHeight: 1.6, maxWidth: 460, margin: '0 auto' }}>
          This game reads your casebook PDF directly, which needs Gemini — Groq's models can't read PDFs.
          Add <code style={{ color: '#1FC1A1' }}>VITE_GEMINI_API_KEY</code> to <code>.env.local</code> and restart.
        </div>
      </div>
    );
  }

  if (booting) {
    return <div style={{ padding: 60, textAlign: 'center', color: 'rgba(226,232,240,0.4)' }}><Loader2 size={28} className="animate-spin" /></div>;
  }

  const bar = alignment > 70 ? '#2FB186' : alignment > 40 ? '#E5A22E' : '#DE5E5E';
  const bars = signalBars(align);
  // Derived, not fetched — the firm panels are a view of the rubric.
  const lenses = evaluation ? deriveFirmLenses(evaluation) : null;
  const counts = reliabilityCounts(align);

  return (
    <div>
      <input ref={fileRef} type="file" accept=".pdf" onChange={handleUpload} style={{ display: 'none' }} />

      {error && (
        <div className="glass-card" style={{ padding: '10px 14px', marginBottom: 14, border: '1px solid rgba(222,94,94,0.3)', color: '#DE5E5E', fontSize: 12.5 }}>{error}</div>
      )}

      {/* IDLE */}
      {phase === PHASE.IDLE && (
        <div className="glass-card" style={{ padding: 28 }}>
          <div style={{ fontSize: 20, fontWeight: 800, color: '#E2E8F0', marginBottom: 6 }}>MBB Case Simulator</div>
          <div style={{ fontSize: 13, color: 'rgba(226,232,240,0.55)', lineHeight: 1.6, marginBottom: 22, maxWidth: 620 }}>
            Upload a casebook. The interviewer picks a case, gives you nothing you don't ask for, and tracks how
            aligned your reasoning stays. Drop below 30 and the interview ends — as it would in the room.
            Afterwards a three-firm panel scores you against the real rubrics.
          </div>

          {/* ── Casebook library ─────────────────────────────────────────────
              Multiple books live side by side, and the active one is a
              selection rather than "the only one stored". Adding a book no
              longer replaces anything, and switching costs you nothing. */}
          {activeBook ? (
            <div style={{ marginBottom: 18 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: 14, background: 'rgba(31,193,161,0.05)', borderRadius: 10, border: '1px solid rgba(31,193,161,0.22)' }}>
                <FileText size={20} style={{ color: '#1FC1A1', flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 650, color: '#E2E8F0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{activeBook.name}</div>
                  <div style={{ fontSize: 10.5, color: 'rgba(226,232,240,0.4)' }}>
                    {Math.round((activeBook.size || 0) / 1024)} KB · added {new Date(activeBook.uploadedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                    {books.length > 1 && ` · ${books.length} casebooks stored`}
                  </div>
                </div>
                <button
                  onClick={() => setPicker(p => !p)}
                  className="btn-secondary"
                  style={{ padding: '6px 12px', fontSize: 11.5, flexShrink: 0 }}
                >
                  {picker ? 'Done' : 'Change'}
                </button>
              </div>

              {picker && (
                <div style={{ marginTop: 10, border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, overflow: 'hidden' }}>
                  {books.map(b => {
                    const isActive = b.id === activeId;
                    return (
                      <div
                        key={b.id}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px',
                          background: isActive ? 'rgba(31,193,161,0.07)' : 'transparent',
                          borderBottom: '1px solid rgba(255,255,255,0.05)',
                        }}
                      >
                        <button
                          onClick={() => selectBook(b.id)}
                          style={{ flex: 1, minWidth: 0, textAlign: 'left', background: 'transparent', border: 'none', cursor: 'pointer', padding: 0, fontFamily: 'inherit' }}
                        >
                          <div style={{ fontSize: 12.5, fontWeight: isActive ? 700 : 500, color: isActive ? '#1FC1A1' : '#E2E8F0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {isActive ? '● ' : ''}{b.name}
                          </div>
                          <div style={{ fontSize: 10, color: 'rgba(226,232,240,0.35)' }}>
                            {Math.round((b.size || 0) / 1024)} KB · {new Date(b.uploadedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                          </div>
                        </button>
                        <button
                          onClick={() => removeBook(b.id)}
                          title={`Delete ${b.name}`}
                          style={{ background: 'transparent', border: 'none', color: 'rgba(226,232,240,0.3)', cursor: 'pointer', fontSize: 15, lineHeight: 1, flexShrink: 0 }}
                        >
                          ×
                        </button>
                      </div>
                    );
                  })}
                  <button
                    onClick={() => fileRef.current?.click()}
                    disabled={loading}
                    style={{ width: '100%', padding: '10px 12px', background: 'rgba(255,255,255,0.03)', border: 'none', color: '#1FC1A1', cursor: 'pointer', fontSize: 11.5, fontWeight: 650, fontFamily: 'inherit', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                  >
                    {loading ? <><Loader2 size={13} className="animate-spin" /> Reading…</> : <><Upload size={13} /> Add another casebook</>}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div
              onClick={() => fileRef.current?.click()}
              style={{ position: 'relative', padding: 34, border: '2px dashed rgba(255,255,255,0.14)', borderRadius: 12, textAlign: 'center', cursor: 'pointer', marginBottom: 18 }}
            >
              <BorderTrail active={loading} radius={12} size={110} duration={3} />
              {loading ? <Loader2 size={26} className="animate-spin" style={{ color: '#1FC1A1' }} /> : <Upload size={26} style={{ color: 'rgba(226,232,240,0.4)' }} />}
              <div style={{ fontSize: 13, color: '#E2E8F0', marginTop: 10, fontWeight: 600 }}>{loading ? 'Reading…' : 'Upload your casebook'}</div>
              <div style={{ fontSize: 11, color: 'rgba(226,232,240,0.35)', marginTop: 3 }}>PDF · stays on this device</div>
            </div>
          )}

          <button className="btn-primary" style={{ width: '100%', padding: 13 }} disabled={!activeBook || loading} onClick={() => begin(false)}>
            {loading ? 'Starting…' : <>Start interview <ArrowRight size={14} style={{ verticalAlign: -2 }} /></>}
          </button>
        </div>
      )}

      {/* INTERVIEW */}
      {(phase === PHASE.INIT || phase === PHASE.INTERVIEW) && (
        <div className="glass-card" style={{ padding: 20 }}>
          <div style={{ marginBottom: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'rgba(226,232,240,0.4)', marginBottom: 5 }}>
              <span>Alignment meter</span>
              <span style={{ color: bar, fontWeight: 700 }}>{alignment}%</span>
            </div>
            <div style={{ height: 6, background: 'rgba(255,255,255,0.06)', borderRadius: 99, overflow: 'hidden' }}>
              <div style={{ width: `${alignment}%`, height: '100%', background: bar, transition: 'width .4s, background .4s' }} />
            </div>
            {alignment < 45 && (
              <div style={{ fontSize: 10.5, color: '#E5A22E', marginTop: 5 }}>Below 30 the interview terminates.</div>
            )}

            {/* The three signals the number is computed from. A score that moves
                without a stated cause teaches nothing — these say which of the
                three is costing you, because each has a different fix. */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginTop: 10 }}>
              {Object.values(bars).map(s => (
                <div key={s.label} title={s.detail}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9.5, color: 'rgba(226,232,240,0.45)', marginBottom: 3 }}>
                    <span>{s.label}</span>
                    <span>{s.pct === null ? '—' : `${s.pct}%`}</span>
                  </div>
                  <div style={{ height: 3, background: 'rgba(255,255,255,0.06)', borderRadius: 99, overflow: 'hidden' }}>
                    <div style={{
                      width: `${s.pct ?? 0}%`,
                      height: '100%',
                      background: s.pct === null ? 'transparent' : s.pct >= 80 ? '#2FB186' : s.pct >= 50 ? '#E5A22E' : '#DE5E5E',
                      transition: 'width .4s, background .4s',
                    }} />
                  </div>
                  <div style={{ fontSize: 9, color: 'rgba(226,232,240,0.3)', marginTop: 3, lineHeight: 1.3 }}>{s.detail}</div>
                </div>
              ))}
            </div>
          </div>

          <div style={{ maxHeight: '52vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 14 }}>
            {phase === PHASE.INIT && (
              <div style={{ position: 'relative', textAlign: 'center', padding: 30, borderRadius: 12, border: '1px solid rgba(255,255,255,0.07)', color: 'rgba(226,232,240,0.4)', fontSize: 12.5 }}>
                <BorderTrail active radius={12} size={130} duration={2.6} />
                {/* Named stages, because this legitimately takes 15–60s: a bare
                    spinner for that long is indistinguishable from a hang. */}
                <Loader2 size={22} className="animate-spin" />
                <div style={{ marginTop: 8, color: '#E2E8F0', fontWeight: 600 }}>
                  {initStage === 'uploading' ? 'Uploading your casebook…'
                    : initStage === 'extracting' ? 'Building the case…'
                    : 'The interviewer is choosing a case…'}
                </div>
                <div style={{ marginTop: 4, fontSize: 11, color: 'rgba(226,232,240,0.35)' }}>
                  {initStage === 'uploading'
                    ? `Sending ${activeBook?.name || 'the casebook'} to Gemini — a large PDF can take a minute.`
                    : 'Reading the casebook and picking a case. This usually takes 15–30 seconds.'}
                </div>
                {retryNote && (
                  <div style={{ marginTop: 8, fontSize: 11, color: '#E5A22E' }}>{retryNote}</div>
                )}
              </div>
            )}
            {messages.map((m, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: m.role === 'user' ? 'flex-end' : 'flex-start' }}>
                <div style={{
                  maxWidth: '82%', padding: '11px 14px', borderRadius: 12, fontSize: 12.5, lineHeight: 1.6, whiteSpace: 'pre-wrap',
                  background: m.role === 'user' ? 'rgba(31,193,161,0.12)' : 'rgba(255,255,255,0.04)',
                  border: `1px solid ${m.role === 'user' ? 'rgba(31,193,161,0.25)' : 'rgba(255,255,255,0.08)'}`,
                  color: '#E2E8F0',
                }}>
                  {/* No stripping: turns arrive as structured JSON, so `reply`
                      never carried the old control markers in the first place. */}
                  {m.text}
                </div>
              </div>
            ))}
            {loading && phase === PHASE.INTERVIEW && (
              <div style={{ fontSize: 11.5, color: 'rgba(226,232,240,0.4)', display: 'flex', gap: 8, alignItems: 'center' }}>
                <Loader2 size={13} className="animate-spin" /> Interviewer is considering…
              </div>
            )}
            <div ref={endRef} />
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <textarea
              className="input-field"
              rows={2}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
              placeholder="Structure your approach, or ask for specific data…"
              disabled={loading}
              style={{ flex: 1, resize: 'vertical' }}
            />
            <button className="btn-primary" onClick={send} disabled={loading || !input.trim()} style={{ padding: '0 18px' }}>
              <ArrowRight size={16} />
            </button>
          </div>
          <div style={{ marginTop: 10, textAlign: 'right' }}>
            <button className="btn-secondary" style={{ fontSize: 11, padding: '5px 12px' }} disabled={loading} onClick={() => runScoring(messages, align, factSheet)}>
              End &amp; get scored
            </button>
          </div>
        </div>
      )}

      {/* EVALUATION */}
      {phase === PHASE.EVAL && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {loading && (
            <div className="glass-card" style={{ position: 'relative', padding: 30, textAlign: 'center', color: 'rgba(226,232,240,0.5)', fontSize: 12.5 }}>
              <BorderTrail active radius={12} size={150} duration={2.8} />
              <Loader2 size={22} className="animate-spin" /><div style={{ marginTop: 8 }}>Panel is deliberating…</div>
            </div>
          )}

          {evalError && !loading && (
            <div className="glass-card" style={{ padding: 20, border: '1px solid rgba(222,94,94,0.3)' }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                <AlertCircle size={18} style={{ color: '#DE5E5E', flexShrink: 0, marginTop: 2 }} />
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#DE5E5E', marginBottom: 4 }}>Not scored</div>
                  <div style={{ fontSize: 12, color: 'rgba(226,232,240,0.6)', lineHeight: 1.6 }}>{evalError}</div>
                  <button className="btn-secondary" style={{ marginTop: 12, fontSize: 11.5, padding: '6px 14px' }} onClick={() => runScoring(messages, align, factSheet)}>Rerun scoring</button>
                </div>
              </div>
            </div>
          )}

          {evaluation && !loading && (
            <>
              {/* The headline: five graded rows out of 16, and the band that
                  says what this performance would actually get you. */}
              <div className="glass-card" style={{ padding: 26 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 20 }}>
                  <div>
                    <div
                      title="The case-interviewer rubric: Clarify 3, Structure 4, Analyse 4, Conclude 3, Communication 2."
                      style={{ fontSize: 10.5, textTransform: 'uppercase', letterSpacing: '0.14em', color: 'rgba(226,232,240,0.4)' }}
                    >
                      Case score
                    </div>
                    <div style={{ fontSize: 46, fontWeight: 800, color: '#E2E8F0', lineHeight: 1.1 }}>
                      {evaluation.points ?? '—'}
                      <span style={{ fontSize: 20, color: 'rgba(226,232,240,0.3)' }}>/{evaluation.outOf}</span>
                    </div>
                  </div>

                  {evaluation.band && (
                    <div style={{
                      padding: '7px 14px', borderRadius: 99, fontSize: 12, fontWeight: 700,
                      background: BAND_TONE[evaluation.band.tone].bg,
                      color: BAND_TONE[evaluation.band.tone].fg,
                    }}>
                      {evaluation.band.label}
                    </div>
                  )}
                </div>

                {/* Terminated cases are scored out of 13, not 16, and get no
                    band — every band assumes all sixteen were on the table. */}
                {evaluation.terminated && (
                  <div style={{ marginTop: 14, padding: '10px 12px', borderRadius: 8, background: 'rgba(222,94,94,0.08)', border: '1px solid rgba(222,94,94,0.2)', fontSize: 11.5, color: 'rgba(226,232,240,0.7)', lineHeight: 1.6 }}>
                    The interview ended before you could conclude, so Conclude is not scored and this is out of {evaluation.outOf}, not {TOTAL_MAX}. No band is shown — the bands assume you reached the end.
                  </div>
                )}
              </div>

              {/* The five rows. Each shows the skill's own anchor for the score
                  it got, so a 2 is never just a 2. */}
              <div className="glass-card" style={{ padding: 22 }}>
                <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(226,232,240,0.4)', marginBottom: 14 }}>
                  The rubric
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {ROWS.map(key => {
                    const row = evaluation.rows[key];
                    const notReached = row.notReached;
                    const pct = typeof row.points === 'number' ? (row.points / row.max) * 100 : 0;
                    const anchor = row.points === null ? null
                      : row.points === 0 ? ANCHORS[key][0]
                      : row.points === row.max ? ANCHORS[key].max
                      : ANCHORS[key].mid;
                    return (
                      <div key={key} style={{ padding: '12px 14px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 9 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
                          <span style={{ fontSize: 13, fontWeight: 700, color: '#E2E8F0' }}>{ROW_LABEL[key]}</span>
                          <span style={{ fontSize: 13, fontWeight: 700, color: notReached ? 'rgba(226,232,240,0.35)' : '#E2E8F0' }}>
                            {notReached ? 'not reached' : <>{row.points ?? '—'}<span style={{ opacity: 0.4, fontSize: '0.75em' }}>/{row.max}</span></>}
                          </span>
                        </div>

                        {!notReached && (
                          <div style={{ height: 4, background: 'rgba(255,255,255,0.06)', borderRadius: 99, overflow: 'hidden', marginBottom: 8 }}>
                            <div style={{ width: `${pct}%`, height: '100%', background: pct >= 80 ? '#2FB186' : pct >= 50 ? '#E5A22E' : '#DE5E5E', transition: 'width .4s' }} />
                          </div>
                        )}

                        {anchor && !notReached && (
                          <div style={{ fontSize: 11, color: 'rgba(226,232,240,0.5)', lineHeight: 1.5, marginBottom: 7 }}>{anchor}</div>
                        )}

                        {/* The observables behind the number. This is what makes
                            a row auditable rather than a judgement call. */}
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                          {EVIDENCE_KEYS[key].map(ek => {
                            const on = row.evidence[ek];
                            return (
                              <span key={ek} style={{
                                fontSize: 9.5, padding: '2.5px 7px', borderRadius: 99,
                                background: notReached ? 'rgba(255,255,255,0.03)' : on ? 'rgba(47,177,134,0.13)' : 'rgba(255,255,255,0.04)',
                                color: notReached ? 'rgba(226,232,240,0.25)' : on ? '#2FB186' : 'rgba(226,232,240,0.35)',
                                border: `1px solid ${!notReached && on ? 'rgba(47,177,134,0.25)' : 'rgba(255,255,255,0.06)'}`,
                              }}>
                                {!notReached && on ? '✓ ' : ''}{EVIDENCE_LABEL[ek]}
                              </span>
                            );
                          })}
                        </div>

                        {row.note && !notReached && (
                          <div style={{ fontSize: 10.5, color: 'rgba(226,232,240,0.42)', marginTop: 7, lineHeight: 1.5 }}>{row.note}</div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Debrief item 1: the single turn the case turned on. */}
              {evaluation.momentThatMattered && (
                <div className="glass-card" style={{ padding: 22 }}>
                  <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(226,232,240,0.4)', marginBottom: 12 }}>
                    The moment that mattered
                  </div>
                  {evaluation.momentThatMattered.quote && (
                    <div style={{ paddingLeft: 14, borderLeft: '2px solid rgba(31,193,161,0.4)', fontSize: 13, color: '#E2E8F0', fontStyle: 'italic', lineHeight: 1.6, marginBottom: 10 }}>
                      “{evaluation.momentThatMattered.quote}”
                    </div>
                  )}
                  {evaluation.momentThatMattered.why && (
                    <div style={{ fontSize: 12, color: 'rgba(226,232,240,0.6)', lineHeight: 1.65 }}>{evaluation.momentThatMattered.why}</div>
                  )}
                </div>
              )}

              {/* Debrief item 2: handed vs earned. Counted locally from the
                  live interview, so this can never disagree with the meter. */}
              <div className="glass-card" style={{ padding: 22 }}>
                <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(226,232,240,0.4)', marginBottom: 4 }}>
                  Handed vs earned
                </div>
                <div style={{ fontSize: 10.5, color: 'rgba(226,232,240,0.35)', marginBottom: 14 }}>Zero is the target.</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
                  {[
                    ['Turns', counts.turns, false],
                    ['Handed to you', counts.handed, counts.handed > 0],
                    ['Nudges', counts.nudged, counts.nudged > 0],
                    ['Off your tree', counts.offStructure, counts.offStructure > 0],
                  ].map(([label, n, bad]) => (
                    <div key={label} style={{ padding: '11px 12px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 8 }}>
                      <div style={{ fontSize: 20, fontWeight: 800, color: bad ? '#E5A22E' : '#E2E8F0', lineHeight: 1.2 }}>{n}</div>
                      <div style={{ fontSize: 9.5, color: 'rgba(226,232,240,0.4)', marginTop: 2 }}>{label}</div>
                    </div>
                  ))}
                </div>
              </div>

              {evaluation.oneFix && (
                <div className="glass-card" style={{ padding: 22, border: '1px solid rgba(31,193,161,0.22)' }}>
                  <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(31,193,161,0.75)', marginBottom: 9 }}>
                    One fix for next time
                  </div>
                  <div style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.65 }}>{evaluation.oneFix}</div>
                </div>
              )}

              {/* The firm lenses — DERIVED from the rows above, not scored
                  separately, so they cannot disagree with the score. */}
              {lenses && (
                <div className="glass-card" style={{ padding: 22 }}>
                  <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(226,232,240,0.4)', marginBottom: 4 }}>
                    Firm lenses
                  </div>
                  <div style={{ fontSize: 10.5, color: 'rgba(226,232,240,0.35)', marginBottom: 14, lineHeight: 1.5 }}>
                    Mapped from the rubric above — one performance seen three ways, not three separate opinions.
                  </div>

                  <AnimatedTabs
                    value={firmTab}
                    onChange={setFirmTab}
                    tabs={['all', 'mckinsey', 'bain', 'bcg'].map(id => ({
                      id,
                      label: id === 'all' ? 'All firms' : FIRM[id].name,
                      color: id === 'all' ? undefined : FIRM[id].color,
                    }))}
                  />

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 14 }}>
                    {['mckinsey', 'bain', 'bcg'].filter(id => firmTab === 'all' || firmTab === id).map(id => (
                      <div key={id}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                          <span style={{ width: 8, height: 8, borderRadius: 2, background: FIRM[id].color }} />
                          <span style={{ fontSize: 12.5, fontWeight: 700, color: '#E2E8F0' }}>{lenses[id].name}</span>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                          {lenses[id].dims.map(d => (
                            <Row key={d.label} label={d.label} value={d.score} note={d.from} />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Named, not silently dropped. A dash reads as a bug; this reads
                  as a decision, and says where these are actually judged. */}
              <div className="glass-card" style={{ padding: 20 }}>
                <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(226,232,240,0.4)', marginBottom: 4 }}>
                  Not assessable from a case
                </div>
                <div style={{ fontSize: 10.5, color: 'rgba(226,232,240,0.35)', marginBottom: 12, lineHeight: 1.5 }}>
                  These are real firm criteria. A case transcript cannot evidence them, so they are not scored here rather than guessed at.
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {NOT_ASSESSABLE.map(n => (
                    <span key={`${n.firm}-${n.dimension}`} title={`Judged in ${n.where}`} style={{
                      fontSize: 10, padding: '4px 9px', borderRadius: 99,
                      background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)',
                      color: 'rgba(226,232,240,0.4)',
                    }}>
                      {n.firm} · {n.dimension}
                    </span>
                  ))}
                </div>
              </div>


              {/* Transcript comparison — the purest signal in the system,
                  because case performance under a fresh prompt can't be faked. */}
              {comparing && (
                <div className="glass-card" style={{ padding: 24, textAlign: 'center', color: 'rgba(226,232,240,0.5)', fontSize: 12.5 }}>
                  <Loader2 size={20} className="animate-spin" />
                  <div style={{ marginTop: 8 }}>Comparing your transcript against the casebook…</div>
                  <div style={{ marginTop: 4, fontSize: 10.5, color: 'rgba(226,232,240,0.3)' }}>Re-reading the case dialogue — this is the slow part.</div>
                </div>
              )}

              {comparisonError && !comparing && (
                <div className="glass-card" style={{ padding: 18, border: '1px solid rgba(222,94,94,0.3)' }}>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                    <AlertCircle size={17} style={{ color: '#DE5E5E', flexShrink: 0, marginTop: 2 }} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#DE5E5E', marginBottom: 4 }}>Comparison failed</div>
                      <div style={{ fontSize: 12, color: 'rgba(226,232,240,0.6)', lineHeight: 1.6 }}>{comparisonError}</div>
                      <div style={{ fontSize: 11, color: 'rgba(226,232,240,0.4)', marginTop: 6, lineHeight: 1.55 }}>
                        Your scorecard above is unaffected. Common causes: the casebook handle expired (over 47h old),
                        or the transcript plus casebook exceeded the request limit.
                      </div>
                      <button
                        className="btn-secondary"
                        style={{ marginTop: 10, fontSize: 11.5, padding: '6px 14px' }}
                        onClick={async () => { try { const f = await ensureHandle(); runComparison(f, messages); } catch (e) { setComparisonError(String(e.message || e)); } }}
                      >
                        Retry comparison
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {comparison && !comparing && !comparison.hasDialogue && (
                <div className="glass-card" style={{ padding: 18, border: '1px solid rgba(229,162,46,0.25)' }}>
                  <div style={{ fontSize: 12.5, color: 'rgba(226,232,240,0.65)', lineHeight: 1.6 }}>
                    <strong style={{ color: '#E5A22E' }}>No comparison available.</strong> This case has a solution outline
                    but no interviewer/candidate dialogue in the casebook, so there's nothing to attribute against.
                    Rather than invent an ideal path and grade you on it, the comparison is skipped.
                  </div>
                </div>
              )}

              {comparison?.hasDialogue && !comparing && (() => {
                const m = computeMetrics(comparison);
                const phases = phaseBreakdown(comparison);
                const worstPhase = PHASES
                  .filter(p => phases[p].total > 0)
                  .sort((a, b) => (phases[a].self / phases[a].total) - (phases[b].self / phases[b].total))[0];

                return (
                  <>
                    <div className="glass-card" style={{ padding: 22 }}>
                      <div style={{ fontSize: 14, fontWeight: 700, color: '#E2E8F0', marginBottom: 3 }}>Against the casebook</div>
                      <div style={{ fontSize: 11.5, color: 'rgba(226,232,240,0.45)', marginBottom: 16 }}>
                        The grey wireframe is the casebook's necessary insights. Reaching one by a different route still counts.
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(130px,1fr))', gap: 10, marginBottom: 18 }}>
                        {[
                          ['Coverage', m.coverage, '%', 'Necessary insights reached, by any path'],
                          ['Self-reliance', m.selfReliance, '%', 'Reached without a nudge'],
                          ['Soundness', m.soundness, '%', 'Right when you diverged'],
                          ['Extensions', m.extension, '', 'Material insights beyond the casebook'],
                        ].map(([label, val, unit, note]) => (
                          <div key={label} title={note} style={{ padding: 12, background: 'rgba(255,255,255,0.03)', borderRadius: 8, border: '1px solid rgba(255,255,255,0.06)' }}>
                            <div style={{ fontSize: 9.5, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'rgba(226,232,240,0.4)' }}>{label}</div>
                            <div style={{ fontSize: 24, fontWeight: 800, color: '#E2E8F0' }}>
                              {val ?? '—'}<span style={{ fontSize: 13, color: 'rgba(226,232,240,0.35)' }}>{val === null ? '' : unit}</span>
                            </div>
                          </div>
                        ))}
                      </div>

                      <InsightSphere comparison={comparison} height={400} />
                    </div>

                    {/* Prompt-dependency by phase — where you most need rescuing */}
                    <div className="glass-card" style={{ padding: 20 }}>
                      <div style={{ fontSize: 14, fontWeight: 700, color: '#E2E8F0', marginBottom: 4 }}>Where you needed help</div>
                      {worstPhase && (
                        <div style={{ fontSize: 11.5, color: '#E5A22E', marginBottom: 14 }}>
                          Weakest phase: <strong>{worstPhase}</strong> — least self-generated.
                        </div>
                      )}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                        {PHASES.filter(p => phases[p].total > 0).map(p => {
                          const r = phases[p];
                          const seg = [
                            [r.self, '#1FC1A1'], [r.prompted, '#E5A22E'],
                            [r.supplied, '#F97316'], [r.missed, '#475569'],
                          ];
                          return (
                            <div key={p} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <div style={{ width: 82, fontSize: 11, color: 'rgba(226,232,240,0.6)', textTransform: 'capitalize' }}>{p}</div>
                              <div style={{ flex: 1, display: 'flex', height: 14, borderRadius: 4, overflow: 'hidden', background: 'rgba(255,255,255,0.04)' }}>
                                {seg.map(([n, col], i) => n > 0 && (
                                  <div key={i} style={{ width: `${(n / r.total) * 100}%`, background: col }} />
                                ))}
                              </div>
                              <div style={{ width: 30, fontSize: 10.5, color: 'rgba(226,232,240,0.35)', textAlign: 'right' }}>{r.total}</div>
                            </div>
                          );
                        })}
                      </div>
                      {comparison.recovery && (
                        <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                          <div style={{ fontSize: 10.5, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'rgba(226,232,240,0.4)', marginBottom: 4 }}>Recovery after a nudge</div>
                          <div style={{ fontSize: 12.5, color: 'rgba(226,232,240,0.7)', lineHeight: 1.6 }}>{comparison.recovery}</div>
                        </div>
                      )}
                    </div>

                    {/* What you never got to — the actionable list */}
                    {comparison.sectors.some(s => s.status !== STATE.SELF) && (
                      <div className="glass-card" style={{ padding: 20 }}>
                        <div style={{ fontSize: 14, fontWeight: 700, color: '#E2E8F0', marginBottom: 12 }}>Insights you didn't generate</div>
                        {comparison.sectors.filter(s => s.status !== STATE.SELF).map((s, i) => (
                          <div key={i} style={{ padding: 11, background: 'rgba(255,255,255,0.03)', borderRadius: 8, border: '1px solid rgba(255,255,255,0.06)', marginBottom: 7 }}>
                            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 4, flexWrap: 'wrap' }}>
                              <span style={{ fontSize: 12.5, fontWeight: 650, color: '#E2E8F0' }}>{s.label}</span>
                              <span style={{ fontSize: 9.5, padding: '2px 7px', borderRadius: 4, textTransform: 'uppercase', letterSpacing: '0.05em',
                                background: s.status === STATE.PROMPTED ? 'rgba(229,162,46,0.15)' : s.status === STATE.SUPPLIED ? 'rgba(249,115,22,0.15)' : 'rgba(71,85,105,0.25)',
                                color: s.status === STATE.PROMPTED ? '#E5A22E' : s.status === STATE.SUPPLIED ? '#F97316' : '#94A3B8' }}>
                                {s.status === STATE.PROMPTED ? 'after a nudge' : s.status === STATE.SUPPLIED ? 'interviewer supplied' : 'missed'}
                              </span>
                              <span style={{ fontSize: 9.5, color: 'rgba(226,232,240,0.3)' }}>{s.phase}</span>
                              {!s.confident && <span title="Transcript too thin to attribute safely" style={{ fontSize: 9.5, color: 'rgba(226,232,240,0.3)' }}>low confidence</span>}
                            </div>
                            {s.note && <div style={{ fontSize: 11.5, color: 'rgba(226,232,240,0.55)', lineHeight: 1.55 }}>{s.note}</div>}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Credit where it's due, and unsound claims named plainly */}
                    {(comparison.extensions.length > 0 || comparison.unsound.length > 0) && (
                      <div className="glass-card" style={{ padding: 20 }}>
                        {comparison.extensions.filter(e => e.material).length > 0 && (
                          <>
                            <div style={{ fontSize: 13, fontWeight: 700, color: '#997BE0', marginBottom: 8 }}>Beyond the casebook</div>
                            {comparison.extensions.filter(e => e.material).map((e, i) => (
                              <div key={i} style={{ fontSize: 12, color: 'rgba(226,232,240,0.7)', lineHeight: 1.6, marginBottom: 6 }}>
                                <strong style={{ color: '#E2E8F0' }}>{e.label}</strong> — {e.rationale}
                              </div>
                            ))}
                          </>
                        )}
                        {comparison.unsound.length > 0 && (
                          <>
                            <div style={{ fontSize: 13, fontWeight: 700, color: '#DE5E5E', margin: '14px 0 8px' }}>Claims that don't hold</div>
                            {comparison.unsound.map((u, i) => (
                              <div key={i} style={{ fontSize: 12, color: 'rgba(226,232,240,0.7)', lineHeight: 1.6, marginBottom: 6 }}>
                                <strong style={{ color: '#E2E8F0' }}>{u.label}</strong>
                                {u.severity === 'major' && <span style={{ color: '#DE5E5E', fontSize: 10, marginLeft: 6 }}>MAJOR</span>}
                                <br />{u.why}
                              </div>
                            ))}
                          </>
                        )}
                        {comparison.extensions.some(e => !e.material) && (
                          <div style={{ fontSize: 10.5, color: 'rgba(226,232,240,0.3)', marginTop: 12, lineHeight: 1.5 }}>
                            {comparison.extensions.filter(e => !e.material).length} further point(s) were sound but wouldn't have
                            moved the assessment — they don't count as extensions.
                          </div>
                        )}
                      </div>
                    )}
                  </>
                );
              })()}

              {/* The teaching content — the original discarded all of this */}
              <div className="glass-card" style={{ padding: 20 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: '#E2E8F0', marginBottom: 12 }}>Debrief</div>
                {[
                  ['Where you went off track', evaluation.tangents],
                  ['What you should have done instead', evaluation.alternativeApproach],
                ].map(([k, v]) => (
                  <div key={k} style={{ marginBottom: 14 }}>
                    <div style={{ fontSize: 10.5, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'rgba(226,232,240,0.4)', marginBottom: 4 }}>{k}</div>
                    <div style={{ fontSize: 12.5, color: v ? 'rgba(226,232,240,0.75)' : 'rgba(226,232,240,0.3)', lineHeight: 1.65 }}>{v ?? 'not returned by the panel'}</div>
                  </div>
                ))}
                {evaluation.tips.length > 0 && (
                  <>
                    <div style={{ fontSize: 10.5, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'rgba(226,232,240,0.4)', marginBottom: 6 }}>Next time</div>
                    {evaluation.tips.map((t, i) => (
                      <div key={i} style={{ fontSize: 12.5, color: 'rgba(226,232,240,0.75)', lineHeight: 1.6, marginBottom: 4 }}>• {t}</div>
                    ))}
                  </>
                )}
              </div>

              {evaluation.practiceCases.length > 0 && (
                <div className="glass-card" style={{ padding: 20 }}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#E2E8F0', marginBottom: 12 }}>Practice on the same theme</div>
                  {evaluation.practiceCases.map((p, i) => (
                    <div key={i} style={{ padding: 12, background: 'rgba(255,255,255,0.03)', borderRadius: 8, border: '1px solid rgba(255,255,255,0.06)', marginBottom: 8 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 650, color: '#E2E8F0', marginBottom: 4 }}>{p.title}</div>
                      <div style={{ fontSize: 11.5, color: 'rgba(226,232,240,0.6)', lineHeight: 1.55 }}>{p.prompt}</div>
                      <div style={{ fontSize: 11, color: '#1FC1A1', marginTop: 5 }}>{p.objective}</div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {!loading && (
            <div style={{ display: 'flex', gap: 10 }}>
              <button className="btn-secondary" style={{ flex: 1, padding: 12 }} onClick={() => { setPhase(PHASE.IDLE); setMessages([]); setEvaluation(null); setEvalError(null); setAlign(initAlignment()); setFactSheet(null); }}>
                Back
              </button>
              <button className="btn-primary" style={{ flex: 1, padding: 12 }} onClick={() => begin(true)}>
                <Trophy size={14} style={{ verticalAlign: -2, marginRight: 6 }} />Another case
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
