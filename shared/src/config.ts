// Every tunable value in ComeUnity lives here so the demo can be re-calibrated
// without touching engine code.

export const config = {
  server: {
    port: 4100,
  },
  users: {
    // Reserved system owner of the generic lake.
    lakeUserId: 0,
    demoUserId: 1,
  },
  auth: {
    cookieName: 'comeunity_session',
    sessionDays: 30,
    minPasswordLength: 8,
    // The sign-in screen offers the seeded demo student without a password.
    demoSignIn: true,
    // The extension has no sign-in of its own. A capture that arrives without a
    // student's session goes to the demo student.
    captureFallsBackToDemoStudent: true,
  },
  lake: {
    // A source counts as aligned if any skill scores at or above this.
    alignmentThreshold: 0.6,
    chunkSize: 800,
    chunkOverlap: 120,
    searchLimit: 8,
  },
  capture: {
    // Shorter than this is usually a failed extraction, not real content.
    minChars: 100,
    maxChars: 400_000,
  },
  retrieval: {
    // With a goal set, a passage on one of the student's interests ranks this much
    // higher. Proposed: not yet calibrated.
    interestBoost: 0.15,
  },
  feed: {
    // Minimum share of the feed, when a goal is set, for skills not yet tested. Proposed.
    minGapShare: 0.2,
    // Sources shown in the feed, and how many passages are ranked to find them.
    limit: 12,
    // Share of the feed held for the student's own captures, newest first.
    captureShare: 0.25,
    candidatePassages: 400,
    excerptChars: 260,
  },
  sprint: {
    // Sizes a card can have. Each must have an entry in mastery.requiredQuestionsByPoints.
    storyPoints: [1, 2, 3, 5, 8],
    // Used when a card is sized without the LLM.
    defaultStoryPoints: 3,
    maxTitleChars: 80,
  },
  llm: {
    embedDimensions: 768,
    localEmbedDimensions: 512,
  },
  mix: {
    // Personal share of the daily set rises from start to end as the graph fills.
    personalShareStart: 0.2,
    personalShareEnd: 0.5,
    fullGraphChunks: 200,
  },
  arena: {
    dailySetSize: 10,
    // Chunk test: each captured passage gets this many quick questions plus one
    // explain-it question. Proposed values.
    quickPerChunk: 2,
    quickStoryPoints: 1,
    explainStoryPoints: 2,
    // Difficulty given to questions written without the LLM.
    offlineQuickDifficulty: 1,
    explainDifficulty: 3,
    // Shorter passages are not worth a test of their own.
    minChunkChars: 150,
    maxAnswerChars: 4000,
    citationChars: 240,
  },
  plan: {
    // How much more of the daily set the lowest-rated skill gets than the
    // best-rated one: weights run from 1 to 1 + weakBoost. Proposed.
    weakBoost: 2,
    // Questions asked when a finished card's re-test falls due.
    retestQuestions: 1,
  },
  graph: {
    // A skill's mastery on the graph is the score the rating model expects on a
    // question of this difficulty. Proposed.
    referenceDifficulty: 3,
    // The brain view: every skill is drawn as one neuron inside a brain outline.
    brain: {
      // Reach of a neuron's dendrites, in canvas units (the brain is about 900 wide).
      neuronRadius: 200,
      // Main dendrites grown from each cell body, and how many times they may fork.
      dendrites: 8,
      branchDepth: 4,
      // Zoom, relative to the whole brain fitting the view, at which a neuron's
      // terminals and figures appear.
      detailZoom: 1.7,
      // Zoom the view moves to when a skill is selected, and the furthest zoom allowed.
      focusZoom: 2.6,
      maxZoom: 6,
    },
  },
  batch: {
    // A student counts as ready on a skill when the rating model expects at least
    // this score from them on a graph.referenceDifficulty question. Proposed.
    readyScore: 0.5,
    // Width of each bar in the per-skill readiness distribution.
    binWidth: 0.1,
    // A student is listed as at risk when below readyScore on this many skills. Proposed.
    atRiskSkills: 7,
  },
  demo: {
    // The capture used in the demo script: the video shown in the pitch (it has
    // captions). `npm run demo:capture` sends a stand-in transcript under this URL.
    captureUrl: 'https://www.youtube.com/watch?v=LTkKeR2hQ9A',
    captureTitle: 'A Market Entry Case Study (demo stand-in transcript, not the video\'s own words)',
  },
  mastery: {
    minAverageScore: 0.8,
    hardDifficulty: 4,
    // Questions required on a card, by the card's story points.
    requiredQuestionsByPoints: { 1: 3, 2: 3, 3: 4, 5: 5, 8: 6 } as Record<number, number>,
  },
  scoring: {
    // Numeric answers count as correct within this fraction of the key, unless a
    // question sets its own absolute tolerance (needed when the answer is near zero).
    numericTolerance: 0.05,
    // An open answer counts as correct at or above this rubric score.
    openCorrectScore: 0.6,
    // Offline grading only: a rubric point counts as covered when the answer
    // shares this fraction of its key words. Proposed.
    offlineRubricOverlap: 0.4,
  },
  retest: {
    intervalsDays: [3, 7, 14, 30],
    passScore: 0.8,
  },
  rating: {
    // Adaptive rating model (Elo-style). This is not reinforcement learning.
    startRating: 1200,
    studentK: 32,
    questionK: 16,
    // A difficulty 3 question starts level with a new student.
    difficultyBase: 1200,
    difficultyStep: 150,
  },
  xp: {
    pointsBase: 10,
    difficultyMultiplier: { 1: 1, 2: 1.25, 3: 1.5, 4: 2, 5: 2.5 } as Record<number, number>,
    weakMultiplier: 1.5,
    normalMultiplier: 1,
    // The bottom third of a student's skills by rating count as weak.
    weakFraction: 1 / 3,
    // XP needed to reach level 1, 2, 3, ...
    levelThresholds: [0, 300, 800, 1500, 2500, 4000, 6000, 9000],
  },
} as const;

export type Config = typeof config;
