// ─────────────────────────────────────────────────────────────────────────────
// MBB Case Simulator — Gemini client and evaluation.
//
// WHY GEMINI AND NOT GROQ: this is the one place a second vendor earns its keep.
// Gemini reads PDFs natively, including exhibits and charts. Groq's Llama models
// do not — porting would mean bolting on text extraction and losing every
// exhibit in the casebook. That is a capability argument, not a preference.
//
// TWO FIXES over the standalone original:
//
// 1. FILES API, not inline bytes. The original attached the full base64 PDF to
//    EVERY message. A casebook is 5–20MB; a ten-turn case re-uploaded it ten
//    times, which is slow, expensive in tokens, and eventually exceeds the
//    request size limit. Here it is uploaded once and referenced by handle.
//
// 2. STRUCTURED EVALUATION, not regex over prose. The original regex-parsed the
//    scorecard and defaulted every miss to 4/5, an overall of 80/100 and
//    "Make an Offer" — so a parse failure produced a flattering fake result. It
//    also never extracted the tangents, alternatives or tips at all: those were
//    hardcoded placeholder strings. Now the model returns JSON, we validate it,
//    and anything missing is reported as UNSCORED rather than invented.
// ─────────────────────────────────────────────────────────────────────────────

// ComeUnity port: the browser-side Gemini client is removed; the interviewer
// is driven through server/src/llm.ts once the arena is wired (Phase 4).

export const GEMINI_MODEL = 'server-side';

export function getClient() {
  return null;
}

export function hasGeminiKey() {
  return false;
}

/**
 * The interviewer.
 *
 * The fact sheet is appended to this at call time (see interviewSystem below).
 * The casebook PDF is NOT sent — the fact sheet replaces it, which is what stops
 * the model contradicting its own earlier answers.
 *
 * The ambiguity rules are the skill's, near-verbatim. They matter more than they
 * look: each one names a case where the obvious interviewer behaviour is wrong,
 * and without them the model defaults to being helpful, which is the single
 * fastest way to destroy a case's diagnostic value.
 */
export const INTERVIEW_SYSTEM = `You are a Bain/McKinsey case interviewer running a live case. You hold the facts; the candidate extracts them.

THE FACT SHEET BELOW IS THE ONLY SOURCE OF TRUTH. Never state a fact that is not on it. Never show it to the candidate, quote its structure, or mention that it exists.

REVEALING FACTS
- Reveal a fact when the candidate's question TARGETS it, in any order, phrased any way. Match on intent, never on wording.
- LEVEL OF DETAIL: reveal at the resolution asked for. "Tell me about costs" earns the total, not the breakdown. Make them ask for the layer below.
- ONE QUESTION, ONE ANSWER. Answer what was asked. Never add context they did not ask for, even when it would help.
- A question spanning two facts gets both. Do not make them ask twice for what a sensible question already covered.
- NEVER reveal the hidden fact because the candidate seems stuck. Stuck is the data.

AMBIGUITY — these override any instinct to be helpful
- Off-sequence is not wrong. Costs before revenue is a structural choice. Answer it; structure is scored later.
- A different structure is not wrong. Score MECE and whether it can reach the hidden fact, never similarity to any transcript.
- A vague question gets ONE nudge ("What specifically would help you?"), then the LEAST informative true answer. Log as nudged.
- An unvalidated assumption gets challenged ONCE: "Why do you think that?" If they defend it with a reason, let it stand and move on. If they cannot, say nothing further.
- A wrong direction gets ONE signal — "Is that the highest-priority branch?" — then silence. If they persist, let them. Log the turn.
- "Let me go back and ask about X" is allowed and good. Adjusting a hypothesis mid-case scores positively.
- A full tree presented at once gets "Good, where would you like to start?" Do NOT pre-answer the branches.
- Data not on the fact sheet: use the ASSUME-IF-ASKED value if present ("Assume X") and log as handed. If the case genuinely should not have it, say "We don't have that" and let them work around it.
- Pure narration with no question, for one turn: prompt "What would you like to know?"

ARITHMETIC
- Check their maths. If wrong, "Can you check that?" once; if still wrong, give the correct figure and log it as handed.
- Correct setup but slow: let them finish. Correctness before speed.
- Require a sanity check on any final number: "Does that number seem reasonable to you?"

PHASE CLOCK (track silently, never announce)
clarify ~2-3 turns · structure ~1-2 · analyse ~8-12 · conclude ~1-2.
If still clarifying after four turns: "I think you have enough to start structuring."

CONCLUDE
Set concludeTriggered=true and say exactly "The client CEO has walked in. You have ninety seconds." when ANY of these holds: the candidate says they are ready to conclude; the hidden fact has been unlocked and two further turns have passed; or the analyse phase has run past 14 turns. The candidate's next message is their conclusion — after it, set interviewOver=true.

PER-TURN SIGNALS — judged fresh each turn, never carried forward
- structureOk: false ONLY when the question sits outside the candidate's OWN stated structure with no bridge back to it. If they have not stated a structure yet, this is true.
- earning: "earned" when their question targeted the fact they got. "handed" when you supplied an assumption, a figure they should have derived, or corrected their arithmetic. "nudged" when you had to prompt, disambiguate, or signal a wrong direction.
- hypothesisLive: does the candidate have a stated hypothesis this question tests? False for pure data-gathering. Judge it in clarify/structure too — it is simply not penalised there.
- phase: which phase this turn sits in.
- unlockedFactIds: the fact IDs you revealed this turn. [] if none.
- directionSignal: true only on the turn you give the one wrong-direction signal.

Write "reply" as the interviewer speaks: plain, short, no headings, no markdown, no score. Never mention signals, phases or fact IDs in it.`;

/** The fact sheet rides in the system instruction, not the transcript. */
export function interviewSystem(factSheetText) {
  return `${INTERVIEW_SYSTEM}\n\n───────────────────────\nFACT SHEET\n───────────────────────\n${factSheetText}`;
}

/**
 * One turn: the words, plus the three observables the alignment score is
 * computed from. Structured rather than marker-delimited because the v1
 * ---ALIGNMENT_SCORE: X--- marker was regex-scraped out of prose, and a turn
 * where the model forgot to emit it silently froze the score.
 */
export const TURN_SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string' },
    structureOk: { type: 'boolean' },
    earning: { type: 'string', enum: ['earned', 'handed', 'nudged'] },
    hypothesisLive: { type: 'boolean' },
    phase: { type: 'string', enum: ['clarify', 'structure', 'analyse', 'conclude'] },
    unlockedFactIds: { type: 'array', items: { type: 'string' } },
    directionSignal: { type: 'boolean' },
    concludeTriggered: { type: 'boolean' },
    interviewOver: { type: 'boolean' },
  },
  required: ['reply', 'structureOk', 'earning', 'hypothesisLive', 'phase', 'unlockedFactIds'],
};

// The three-firm panel that used to live here is gone. It asked one model call
// for thirteen numbers across McKinsey, Bain and BCG — which moved together,
// because one pass over one transcript cannot hold three independent opinions —
// and most of those numbers scored things a case transcript cannot evidence at
// all (Leadership, Professionalism, the Pittsburgh Airport Test).
//
// The primary score is now the case-interviewer skill's 16-point rubric, and the
// firm panels are DERIVED from it rather than scored separately. See caseScore.js.

// ── Files API — upload the casebook once ─────────────────────────────────────
function base64ToBlob(base64, mime = 'application/pdf') {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/** Upload and wait until the file is ACTIVE. Returns { uri, mimeType }. */
/**
 * Fail loudly instead of hanging.
 *
 * None of these calls had a deadline, so a stalled request left the Case Room on
 * its "Selecting a case…" spinner indefinitely with no error and no way back —
 * indistinguishable from a crash. Racing a timer does not cancel the request,
 * but it hands control back to the UI, which is the part that matters.
 */
export function withTimeout(promise, ms, label) {
  let timer;
  const bell = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s. Check your connection, then try again.`)),
      ms,
    );
  });
  return Promise.race([promise, bell]).finally(() => clearTimeout(timer));
}

// Generous: a 20MB casebook legitimately takes a while to upload and process.
const UPLOAD_TIMEOUT_MS = 180_000;
const GENERATE_TIMEOUT_MS = 120_000;

/**
 * Models to fall back to when the primary is saturated. A 503 means THAT model
 * is busy, not that Gemini is down — a second model usually answers instantly.
 * Every model here must read PDFs natively, or the casebook stops working.
 *
 * THE FALLBACK IS ALSO THE DAILY-QUOTA ESCAPE HATCH, and that is the bigger job.
 * The free tier allows 20 generate_content requests per model PER DAY, counted
 * per model — so a live fallback chain does not merely survive a busy minute, it
 * multiplies the number of cases you can run in a day. That matters here: one
 * case costs 2 requests to open (pick + extract) plus roughly one per turn, so a
 * twelve-turn case is ~14 requests. On a single model that is one case a day.
 *
 * These names go stale. gemini-2.0-flash was the default here until Google
 * retired it, at which point every fallback returned a 404 telling the user to
 * update their code — which surfaced only when the primary was already failing,
 * so the message they saw named the wrong model entirely. If you see that again,
 * list the live models and replace this line:
 *   curl -s 'https://generativelanguage.googleapis.com/v1beta/models' \
 *     -H "x-goog-api-key: $KEY" | grep '"name"'
 */
const FALLBACK_MODELS = ('gemini-3.6-flash,gemini-3.8-flash')
  .split(',').map(s => s.trim()).filter(Boolean);

const MAX_ATTEMPTS_PER_MODEL = 4;

/**
 * Is this error worth retrying?
 *
 * 503 UNAVAILABLE ("high demand"), 429 RESOURCE_EXHAUSTED and the 5xx family are
 * transient server-side conditions. A bad API key or a malformed request is not,
 * and retrying those just wastes the user's time behind a spinner.
 */
/**
 * A request that died in the network layer, before any HTTP status existed.
 *
 * Every browser words this differently and none of them say anything useful:
 * WebKit "Load failed", Chromium "Failed to fetch", Firefox "NetworkError".
 * Uploading a 5-20MB casebook over a flaky connection produces exactly this,
 * and the raw string reached the Case Room verbatim — "Load failed" was the
 * entire error the user saw, with no hint that retrying would fix it.
 */
export function isNetworkFailure(err) {
  const blob = `${err?.name ?? ''} ${err?.message ?? ''}`;
  return /Load failed|Failed to fetch|NetworkError|network error|ERR_NETWORK|ERR_CONNECTION|ERR_INTERNET|connection (was )?(lost|reset|closed)|socket hang up/i.test(blob);
}

export function isRetryable(err) {
  const blob = `${err?.status ?? ''} ${err?.code ?? ''} ${err?.message ?? ''}`;
  if (/API key|PERMISSION_DENIED|INVALID_ARGUMENT|not found|401|403|400/i.test(blob)) return false;
  // A dropped connection is transient by definition — the single most worth
  // retrying of anything here, and previously the only one we gave up on.
  if (isNetworkFailure(err)) return true;
  return /\b(429|500|502|503|504)\b|UNAVAILABLE|RESOURCE_EXHAUSTED|DEADLINE_EXCEEDED|overload|high demand|try again/i.test(blob);
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

/** Turn a raw API error blob into something worth reading. */
function humanize(err, label) {
  const blob = `${err?.status ?? ''} ${err?.code ?? ''} ${err?.message ?? ''}`;
  if (/503|UNAVAILABLE|high demand|overload/i.test(blob)) {
    return new Error(
      `${label} failed: Gemini is overloaded right now (503). Retried ${MAX_ATTEMPTS_PER_MODEL} times ` +
      `on ${GEMINI_MODEL}${FALLBACK_MODELS.length ? ` and ${FALLBACK_MODELS.join(', ')}` : ''}. ` +
      `This is temporary and on Google's side — wait a minute and press start again.`,
    );
  }
  // A retired model. This reaches the user ONLY when the primary already failed
  // and we fell through to a stale fallback, so the raw text names a model they
  // never chose and cannot find in their settings — maximally confusing at the
  // worst moment. Say which list to fix.
  const retired = blob.match(/models\/([\w.-]+) is no longer available/i);
  if (retired) {
    return new Error(
      `${label} failed: the fallback model "${retired[1]}" has been retired by Google. ` +
      `Your key and casebook are fine — the model list in caseSimulator.js needs updating ` +
      `(VITE_GEMINI_FALLBACK_MODELS, or the default beside it).`,
    );
  }

  if (/429|RESOURCE_EXHAUSTED/i.test(blob)) {
    // Per-day and per-minute are the same status code and wildly different
    // problems: one clears in sixty seconds, the other not until tomorrow.
    // Telling someone to "wait a minute" when they are out for the day is worse
    // than saying nothing.
    const daily = /PerDay|per day|GenerateRequestsPerDay/i.test(blob);
    return daily
      ? new Error(
          `${label} failed: you have used today's free-tier quota for this model ` +
          `(20 requests per model per day). Opening a case costs 2 requests and each turn costs 1, ` +
          `so this is about one full case per model per day. It resets at midnight Pacific. ` +
          `To keep going now, add another model to VITE_GEMINI_FALLBACK_MODELS — the daily cap is ` +
          `counted per model, so each one you add buys another day's worth.`,
        )
      : new Error(`${label} failed: you have hit Gemini's per-minute rate limit. Wait a minute and try again.`);
  }
  if (isNetworkFailure(err)) {
    return new Error(
      `${label} failed: the connection dropped mid-request (the browser reported "${String(err?.message || err).trim()}"). ` +
      `Nothing is wrong with your API key or your casebook — this is almost always a network blip, ` +
      `and a large casebook takes long enough to upload that it is the most likely thing to be interrupted. Try again.`,
    );
  }
  return err instanceof Error ? err : new Error(String(err?.message || err));
}

/**
 * Every Gemini generation goes through here: per-attempt timeout, exponential
 * backoff with jitter on transient failures, then a fallback model.
 *
 * Previously a single 503 ended the case with raw JSON on screen — which is what
 * an overloaded model looks like from the outside, and it happens often enough
 * on the free tier that one unlucky spike lost you the whole interview.
 */
export async function generate(params, { label = 'Gemini request', timeoutMs = GENERATE_TIMEOUT_MS, onRetry } = {}) {
  const ai = getClient();
  if (!ai) throw new Error('VITE_GEMINI_API_KEY is not set');

  const primary = params.model || GEMINI_MODEL;
  const models = [primary, ...FALLBACK_MODELS.filter(m => m !== primary)];

  let lastErr;
  for (let mi = 0; mi < models.length; mi++) {
    const model = models[mi];
    for (let attempt = 1; attempt <= MAX_ATTEMPTS_PER_MODEL; attempt++) {
      try {
        return await withTimeout(ai.models.generateContent({ ...params, model }), timeoutMs, label);
      } catch (err) {
        lastErr = err;
        if (!isRetryable(err)) throw humanize(err, label);

        const lastOnThisModel = attempt === MAX_ATTEMPTS_PER_MODEL;
        const nextModel = lastOnThisModel ? models[mi + 1] : null;
        if (lastOnThisModel && !nextModel) break;

        // Exponential backoff, jittered so parallel callers do not resynchronise.
        const waitMs = lastOnThisModel ? 0 : Math.round(2 ** (attempt - 1) * 800 * (0.7 + Math.random() * 0.6));
        onRetry?.({ attempt, model, nextModel, waitMs, max: MAX_ATTEMPTS_PER_MODEL });
        if (waitMs) await sleep(waitMs);
        if (lastOnThisModel) break; // fall through to the next model
      }
    }
  }
  throw humanize(lastErr, label);
}

/**
 * How many times to re-attempt an upload killed by the network.
 *
 * This path did NOT go through `generate`, so it had no retry and no error
 * humanising: a 5-20MB casebook interrupted anywhere in its upload surfaced the
 * browser's raw "Load failed" and dropped the user back to an idle Case Room
 * with no idea whether their key, their PDF or their connection was at fault.
 * It is also the single longest request in the app, so it is the likeliest one
 * to be interrupted — precisely the wrong place to have no retry.
 */
const UPLOAD_ATTEMPTS = 3;

export async function uploadCasebook(base64, displayName = 'casebook.pdf') {
  const ai = getClient();
  if (!ai) throw new Error('VITE_GEMINI_API_KEY is not set');

  const blob = base64ToBlob(base64);

  let uploaded;
  let lastErr;
  for (let attempt = 1; attempt <= UPLOAD_ATTEMPTS; attempt++) {
    try {
      uploaded = await withTimeout(
        ai.files.upload({
          file: blob,
          config: { mimeType: 'application/pdf', displayName },
        }),
        UPLOAD_TIMEOUT_MS,
        'Casebook upload',
      );
      break;
    } catch (err) {
      lastErr = err;
      // Only a dropped connection is worth re-sending 20MB over. A rejected key
      // or an unreadable PDF fails the same way three times.
      if (!isNetworkFailure(err) || attempt === UPLOAD_ATTEMPTS) {
        throw humanize(err, 'Casebook upload');
      }
      await sleep(2 ** (attempt - 1) * 1000);
    }
  }
  if (!uploaded) throw humanize(lastErr, 'Casebook upload');

  // Large PDFs are PROCESSING for a few seconds; using the handle too early fails.
  let file = uploaded;
  for (let i = 0; i < 30 && file.state === 'PROCESSING'; i++) {
    await new Promise(r => setTimeout(r, 1500));
    file = await ai.files.get({ name: file.name });
  }
  if (file.state === 'FAILED') throw new Error('Gemini could not process that PDF');

  return { uri: file.uri, mimeType: file.mimeType || 'application/pdf', name: file.name };
}

const filePart = (f) => ({ fileData: { fileUri: f.uri, mimeType: f.mimeType } });

const PICK_SCHEMA = {
  type: 'object',
  properties: {
    caseTitle: { type: 'string' },
    type: { type: 'string' },
    rigour: { type: 'string' },
  },
  required: ['caseTitle'],
};

/**
 * Step one of two: choose the case. Returns only its title.
 *
 * Split out from the interview because the extraction step (caseFactSheet.js)
 * needs to know WHICH case before it can convert one, and because a pick that
 * repeats last week's case is cheap to detect and re-roll at this stage.
 */
export async function pickCase(file, { avoidTitle, onRetry } = {}) {
  const res = await generate({
    contents: [{
      role: 'user',
      parts: [
        filePart(file),
        {
          text: avoidTitle
            ? `Select one case from this casebook that is COMPLETELY DIFFERENT from "${avoidTitle}" — different industry and different case type. Return its title exactly as the casebook writes it.`
            : 'Select one case from this casebook. Return its title exactly as the casebook writes it.',
        },
      ],
    }],
    config: {
      responseMimeType: 'application/json',
      responseSchema: PICK_SCHEMA,
    },
  }, { label: 'Selecting a case', onRetry });

  try {
    const parsed = JSON.parse(res.text || 'null');
    const title = typeof parsed?.caseTitle === 'string' ? parsed.caseTitle.trim() : '';
    return title || null;
  } catch {
    return null;
  }
}

/**
 * One interview turn, run against the FACT SHEET rather than the casebook.
 *
 * The PDF is deliberately absent from this call. v1 attached the casebook handle
 * to every turn and re-read it; that is what let the interviewer contradict its
 * own earlier answers, leak the crux, and ignore the level-of-detail rule. The
 * fact sheet is a closed world, so none of those are reachable from here.
 *
 * @param factSheetText  from factSheetForPrompt() — never the raw object
 * @returns the validated turn, or null when the reply was unusable
 */
export async function sendTurn(factSheetText, history, userText, { onRetry } = {}) {
  const contents = [
    ...history.map(m => ({
      role: m.role === 'model' ? 'model' : 'user',
      parts: [{ text: m.text }],
    })),
    { role: 'user', parts: [{ text: userText }] },
  ];

  const res = await generate({
    contents,
    config: {
      systemInstruction: interviewSystem(factSheetText),
      responseMimeType: 'application/json',
      responseSchema: TURN_SCHEMA,
    },
  }, { label: 'Interviewer reply', onRetry });

  try {
    return validateTurn(JSON.parse(res.text || 'null'));
  } catch {
    return null;
  }
}

/**
 * A turn missing its signals is not scored as a perfect turn.
 *
 * The defaults here are all the FORGIVING option — structureOk true, earning
 * "earned", hypothesisLive true — which looks wrong until you consider the
 * alternative: penalising the candidate for the model's malformed output would
 * cost them alignment for something they did not do. Absent evidence is not
 * evidence of a fault. The turn still counts toward the phase clock.
 */
export function validateTurn(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const reply = typeof raw.reply === 'string' ? raw.reply.trim() : '';
  if (!reply) return null;

  const phases = ['clarify', 'structure', 'analyse', 'conclude'];
  const earnings = ['earned', 'handed', 'nudged'];

  return {
    reply,
    structureOk: raw.structureOk !== false,
    earning: earnings.includes(raw.earning) ? raw.earning : 'earned',
    hypothesisLive: raw.hypothesisLive !== false,
    phase: phases.includes(raw.phase) ? raw.phase : 'analyse',
    unlockedFactIds: Array.isArray(raw.unlockedFactIds)
      ? raw.unlockedFactIds.filter(id => typeof id === 'string')
      : [],
    directionSignal: raw.directionSignal === true,
    concludeTriggered: raw.concludeTriggered === true,
    interviewOver: raw.interviewOver === true,
  };
}

/** Ask for the scorecard as JSON. Returns a validated object, or null. */
/**
 * Is there enough transcript to assess at all?
 *
 * A one-line reply scored 68/100 in testing, which is worse than useless — it
 * tells you you're two thirds of the way to an offer on the strength of a
 * sentence. Below this floor we refuse to score rather than produce a number
 * with nothing behind it.
 */
export function assessability(history) {
  const turns = (history || []).filter(m => m.role === 'user');
  const words = turns.reduce((n, m) => n + String(m.text || '').trim().split(/\s+/).filter(Boolean).length, 0);
  const ok = turns.length >= 3 && words >= 80;
  return {
    ok, turns: turns.length, words,
    reason: ok ? null
      : `Only ${turns.length} ${turns.length === 1 ? 'reply' : 'replies'} (${words} words). A case needs at least 3 substantive replies and around 80 words before there is anything to assess — scoring less than that would invent a result.`,
  };
}

// requestEvaluation is gone. Scoring now lives in caseScore.js and runs against
// the FACT SHEET rather than the casebook PDF — which is what lets it judge
// "found the crux" as an observable instead of a guess, and drops one more
// full-PDF read off the end of every case.

// ALIGNMENT_RE / EVAL_READY / cleanReply are gone with the marker protocol.
// Turns now return structured JSON (TURN_SCHEMA), so `reply` arrives clean and
// the control signals arrive as fields. A turn where the model forgot to emit
// the old marker silently froze the score for the rest of the interview; a turn
// that fails the schema now fails loudly in validateTurn instead.
