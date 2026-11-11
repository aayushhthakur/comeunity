// ─────────────────────────────────────────────────────────────────────────────
// Alignment — three observables, arithmetic done locally.
//
// WHAT WAS WRONG. v1's alignment was a single number the model held in its head:
// "maintain a score starting at 100, add 5-10 for good reasoning, deduct 10-20
// for poor logic", emitted as ---ALIGNMENT_SCORE: X--- and regex-scraped. Three
// problems compounded:
//
//   - The running total lived in the TRANSCRIPT. The model re-derived it every
//     turn by reading its own earlier markers, so one bad emission poisoned the
//     rest of the interview.
//   - "Relevant, well-reasoned" is not observable. Two runs of the same
//     transcript could differ by thirty points.
//   - Nothing told the candidate WHY it moved. A number that drops with no
//     stated cause teaches nothing, and this is a teaching tool.
//
// caseComparison.js already had the right pattern and said so in its header:
// the model judges, the arithmetic stays local, "because a model asked to
// self-report its own score has every incentive to be generous". This applies
// that same rule to the live interview.
//
// The model now emits three booleans per turn. The number is computed here.
// ─────────────────────────────────────────────────────────────────────────────

export const START_ALIGNMENT = 100;

/** Below this the interview ends. Deliberately unchanged from v1. */
export const TERMINATION_FLOOR = 30;

/**
 * Penalties. Every term is a deduction — there is no way to earn alignment back.
 *
 * That is intentional and it is the whole design: alignment measures how much of
 * this case the candidate got through under their own power. Handing points back
 * for a good recovery would let a candidate who was carried finish level with one
 * who was not, which is exactly the signal the score exists to separate.
 *
 * The budget is 70 points (100 → 30). Worth knowing what that buys before
 * changing any of these: pure data-gathering alone — the slowest way to fail —
 * terminates on turn 15, because 14 turns lands on exactly 30 and the floor is
 * strictly below. Turn 15 is also when the forced Conclude fires (analyse past
 * 14 turns), so the two collide, and termination wins: the candidate is cut off
 * before they can conclude. That is intended. The scorer handles it by marking
 * Conclude not-reached rather than zero — see caseScore.js.
 */
export const PENALTY = {
  OFF_STRUCTURE: -10,   // question sits outside their own stated tree, no bridge
  HANDED: -5,           // interviewer had to hand over an assumption
  NUDGED: -8,           // interviewer had to nudge — includes the wrong-direction signal
  NO_HYPOTHESIS: -5,    // a turn of pure data-gathering, after Structure
};

export const EARNING = { EARNED: 'earned', HANDED: 'handed', NUDGED: 'nudged' };

export const INTERVIEW_PHASES = ['clarify', 'structure', 'analyse', 'conclude'];

/** Fresh state at the top of a case. */
export function initAlignment() {
  return {
    alignment: START_ALIGNMENT,
    turns: 0,
    // Per-signal tallies. These drive the three bars under the number — the
    // candidate sees which of the three is costing them, not just that it fell.
    structure: { ok: 0, off: 0 },
    earning: { earned: 0, handed: 0, nudged: 0 },
    hypothesis: { live: 0, absent: 0 },
    // Turn indices where each thing happened, for the debrief's "the moment
    // that mattered". Cheap to keep, impossible to reconstruct afterwards.
    events: [],
    // Set once. The skill allows exactly one wrong-direction signal per case;
    // persisting after it costs nothing more, because real interviewers let you
    // walk into it and the debrief names the moment.
    directionSignalGiven: false,
    terminated: false,
  };
}

/**
 * Fold one turn's signals into the running state.
 *
 * @param state   previous state from initAlignment/applyTurn
 * @param signal  { structureOk, earning, hypothesisLive, phase, directionSignal }
 */
export function applyTurn(state, signal) {
  const s = {
    ...state,
    structure: { ...state.structure },
    earning: { ...state.earning },
    hypothesis: { ...state.hypothesis },
    events: [...state.events],
  };

  s.turns += 1;
  const turn = s.turns;
  let delta = 0;

  // 1. Structure. Judged against the candidate's OWN tree, never against the
  //    casebook's — a different structure is not a wrong structure.
  if (signal.structureOk === false) {
    delta += PENALTY.OFF_STRUCTURE;
    s.structure.off += 1;
    s.events.push({ turn, signal: 'structure', delta: PENALTY.OFF_STRUCTURE });
  } else {
    s.structure.ok += 1;
  }

  // 2. Earning. Did the question earn the fact, or did we have to give it?
  if (signal.earning === EARNING.HANDED) {
    delta += PENALTY.HANDED;
    s.earning.handed += 1;
    s.events.push({ turn, signal: 'handed', delta: PENALTY.HANDED });
  } else if (signal.earning === EARNING.NUDGED) {
    delta += PENALTY.NUDGED;
    s.earning.nudged += 1;
    s.events.push({ turn, signal: 'nudged', delta: PENALTY.NUDGED });
  } else {
    s.earning.earned += 1;
  }

  // 3. Hypothesis. Only bites after Structure — gathering data before you have a
  //    tree is the correct thing to be doing in Clarify.
  const pastStructure = signal.phase === 'analyse' || signal.phase === 'conclude';
  if (pastStructure) {
    if (signal.hypothesisLive === false) {
      delta += PENALTY.NO_HYPOTHESIS;
      s.hypothesis.absent += 1;
      s.events.push({ turn, signal: 'hypothesis', delta: PENALTY.NO_HYPOTHESIS });
    } else {
      s.hypothesis.live += 1;
    }
  }

  // The wrong-direction signal is a nudge and is already priced above. This only
  // records that the one allowance has been spent, so the interviewer knows to
  // go silent rather than nudge again.
  if (signal.directionSignal === true) s.directionSignalGiven = true;

  s.alignment = Math.max(0, Math.min(START_ALIGNMENT, s.alignment + delta));
  s.terminated = s.alignment < TERMINATION_FLOOR;

  return s;
}

/**
 * The three bars. Each is the share of turns where that signal was healthy —
 * so a candidate can see that their structure is fine and it is the handed
 * assumptions bleeding them, which is a different fix.
 *
 * null (not zero) when a signal has not been exercised yet: hypothesis has no
 * meaning before Analyse, and rendering it as 0% would read as a failure.
 */
export function signalBars(state) {
  const pct = (n, d) => (d > 0 ? Math.round((n / d) * 100) : null);
  const st = state.structure;
  const ea = state.earning;
  const hy = state.hypothesis;

  return {
    structure: {
      label: 'Structure',
      pct: pct(st.ok, st.ok + st.off),
      detail: st.off ? `${st.off} question${st.off === 1 ? '' : 's'} outside your own tree` : 'On your own tree',
    },
    earning: {
      label: 'Earned',
      pct: pct(ea.earned, ea.earned + ea.handed + ea.nudged),
      detail: [
        ea.handed ? `${ea.handed} handed` : null,
        ea.nudged ? `${ea.nudged} nudged` : null,
      ].filter(Boolean).join(', ') || 'Nothing handed to you',
    },
    hypothesis: {
      label: 'Hypothesis',
      pct: pct(hy.live, hy.live + hy.absent),
      detail: hy.absent ? `${hy.absent} turn${hy.absent === 1 ? '' : 's'} of data-gathering with no hypothesis` : 'Hypothesis-driven',
    },
  };
}

/**
 * Counts the comparison module consumes so the live number and the post-hoc
 * number cannot disagree.
 *
 * Note the units: these are per-TURN events, while caseComparison's selfReliance
 * is a ratio over INSIGHTS. They are not interchangeable, and dividing one by
 * the other would produce a number that means nothing. The contract is that a
 * logged handed/nudged event forces that insight's status down (self → prompted
 * → supplied) at comparison time; the denominator stays the fact sheet's own
 * insight count. See caseComparison.js.
 */
export function reliabilityCounts(state) {
  return {
    handed: state.earning.handed,
    nudged: state.earning.nudged,
    offStructure: state.structure.off,
    noHypothesis: state.hypothesis.absent,
    turns: state.turns,
  };
}
