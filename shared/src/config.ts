// Every tunable value in ComeUnity lives here so the demo can be re-calibrated
// without touching engine code.

export const config = {
  // The first version is Feed, Ask and Library. This brings back the rest for students: Sprint
  // board, Arena, Brain games, Progress, Graph, Batch, the demo clock and the pitch page.
  features: { practice: false as boolean },
  server: {
    port: 4100,
    // Only this machine can connect: other devices on the network can't reach the API.
    host: '127.0.0.1',
  },
  users: {
    // Reserved system owner of the generic lake.
    lakeUserId: 0,
    demoUserId: 1,
    // The seeded professor, who owns the seeded professor-lake material.
    demoProfessorId: 2,
  },
  auth: {
    cookieName: 'comeunity_session',
    // How long a sign-in lasts with "Keep me signed in" ticked.
    sessionDays: 30,
    // Without it the cookie ends with the browser, and the server forgets the session after this long.
    briefSessionHours: 12,
    minPasswordLength: 8,
    // The code a professor is emailed to confirm their address when they create an account.
    professorCode: {
      minutes: 15,
      // Wrong tries before a new code is needed.
      attempts: 5,
      resendSeconds: 60,
      // The most codes sent in an hour to one address, and in all.
      perAddressPerHour: 5,
      perHour: 50,
    },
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
    // A table stays in one passage up to this many times chunkSize. A passage shorter than
    // minPassage at the end of a section joins the one before it.
    tableFactor: 2,
    minPassage: 100,
    // A section shorter than this joins the next one.
    minSection: 100,
    searchLimit: 8,
  },
  tagging: {
    // Tries of the tagging model for one batch before the keyword tagger is used for it.
    liveAttempts: 2,
    // Passages tagged in one request, and requests sent at a time. Measured on NVIDIA's
    // free endpoint with the large model: one passage per request took 15 to 19 s, six took
    // 33 s, and three requests at a time came close to the 60 s timeout.
    batchSize: 6,
    parallel: 2,
  },
  labels: {
    // Passages labelled with their industries and problems in one request.
    batchSize: 6,
    // `npm run label` stops after this many failed requests in a row, or at once when the
    // service says "too many requests". The next run carries on from there.
    failuresInARow: 3,
    // The most industries and problems kept for one passage.
    maxEach: 3,
  },
  capture: {
    // Shorter than this is usually a failed extraction, not real content.
    minChars: 100,
    maxChars: 400_000,
  },
  upload: {
    // Files a student can add to their personal lake from the Library.
    maxBytes: 20 * 1024 * 1024,
    extensions: ['pdf', 'pptx', 'docx', 'txt', 'md'],
    // A PDF page with less text than this is treated as a picture of a page (a scan,
    // or slides exported as images) and is read by the image-reading model.
    pageMinChars: 40,
    // The most page images and slide pictures one file sends to the model, and how
    // many are read at once.
    visionMaxImages: 40,
    visionParallel: 4,
    // The long side, in pixels, of a page rendered for the model.
    visionPagePixels: 1400,
    // Slide pictures smaller than this are logos and icons, not content.
    pictureMinBytes: 15_000,
    maxSlides: 500,
  },
  professor: {
    // Longest title, and longest note on what a material is about, a professor can set.
    titleMaxChars: 200,
    descriptionMaxChars: 600,
    // Skills named under a professor in the student's list, the most taught first.
    topicsShown: 4,
    // Areas of expertise a professor can list, and the longest one.
    expertise: { maxAreas: 8, maxChars: 60 },
  },
  backup: {
    // A small open meaning model that runs on this machine. Every passage also gets its
    // fingerprint, and search uses it when the main embedding model can't be reached.
    // bge-small-en-v1.5 by BAAI: 384 numbers per passage, about 34 MB compressed (q8).
    model: 'Xenova/bge-small-en-v1.5',
    dtype: 'q8' as const,
    // The model's own instruction for a search question, as its makers recommend.
    queryPrefix: 'Represent this sentence for searching relevant passages: ',
    batch: 32,
  },
  retrieval: {
    // With a goal set, a passage on one of the student's interests ranks this much
    // higher. Proposed: not yet calibrated.
    interestBoost: 0.15,
  },
  ask: {
    // Passages from the three lakes handed to the model for one answer.
    passages: 6,
    // A question about several things is split into at most this many searches; each
    // returns passages * candidatesPerSlot candidates, and no document gives more than
    // maxPerSource of the passages sent. Splitting gives up after splitTimeoutMs.
    maxSearches: 3,
    candidatesPerSlot: 3,
    maxPerSource: 3,
    // Search matches on a short passage; the writer reads the section around it, up to this
    // many characters. 0 sends only the passage.
    contextChars: 1600,
    splitTimeoutMs: 12_000,
    // How long to wait for the check of an answer that holds a figure or formula from nowhere.
    checkTimeoutMs: 15_000,
    // Most general ideas shown beside an answer when the student asks for them, and how long
    // to wait for them.
    maxIdeas: 4,
    ideasTimeoutMs: 15_000,
    // Longest answer the writer is asked for, in sentences.
    maxSentences: 6,
    // The same for a how-to question, and for one about a business situation.
    maxSentencesLong: 8,
    maxSentencesCase: 10,
    // A question about a business situation is searched for from the closest match outwards
    // (the product, the kind of business, the sector, the problem in general), with more
    // passages from more documents. Each case brings its question, answer and lessons along.
    caseSearches: 4,
    casePassages: 8,
    caseMaxPerSource: 2,
    caseEssenceChars: 1800,
    // A case scoring below this against the question, by its name, type and industry, is not
    // called close or offered. Set for backup.model on 36 question wordings: close cases
    // scored 0.67 and up, the best of the wrong ones 0.65.
    caseMinScore: 0.66,
    // Tries of the writer when its reply is not valid JSON, before the answer is quoted instead.
    writerAttempts: 2,
    // Ask remembers the student's last memoryTurns questions from the past memoryMinutes, so
    // a follow-up ("which of those four is riskiest?") is read with them. Each earlier answer
    // is cut to memoryAnswerChars. The student can start a new topic to ask without them.
    memoryTurns: 3,
    memoryMinutes: 30,
    memoryAnswerChars: 600,
    // With the live embedder, a passage scoring below this against the question is
    // not handed to the model. Set from nvidia/nemotron-3.5-embed-1b on the demo lake:
    // passages on the topic scored 0.27 and up, unrelated ones under 0.07.
    minScore: 0.2,
    // The same floor for the backup model on this machine (backup.model), whose scores run
    // higher. Set from the eval questions: the right passages scored 0.61 to 0.84; the best
    // match for an off-topic question scored 0.43 to 0.60 (0.67 for Black-Scholes, which
    // shares "pricing" and is left for the writer to decline).
    backupMinScore: 0.6,
    // Without the LLM, passages are re-ranked by the words they share with the
    // question: how many are looked at, and how many words a cited sentence must share.
    offlineCandidates: 60,
    offlineMinShared: 2,
    // Longest excerpt of a source shown under an answer.
    quoteChars: 220,
    // Sources cited when the answer is put together without the LLM.
    offlineCitations: 3,
    maxQuestionChars: 500,
    // Past questions listed on the Ask screen.
    historyLimit: 20,
  },
  feed: {
    // Newest captures shown in the feed.
    limit: 12,
    // Days of Arena answers shown, one story per day.
    arenaDays: 7,
    excerptChars: 260,
    // A capture is read in the feed as an article written from it, not as its full text.
    // The article's length is this share of the source's, held between the two limits.
    summaryMinWords: 500,
    summaryMaxWords: 1000,
    summaryRatio: 0.2,
    // A source this short is already an article and is shown as it is.
    summarySkipWords: 700,
    // The most of a source used for its article.
    summarySourceChars: 150_000,
    // An article shorter than this share of the minimum is thrown away, not stored.
    summaryAcceptShare: 0.6,
    // The article is written one paragraph at a time, each from its own part of the
    // source, by the fast model. Asked for a whole article at once, the stronger model
    // wrote twice the length on a long source and often took over two minutes.
    summaryParagraphWords: 110,
    // The fast model writes about a quarter under what it is asked for, so it is asked for more.
    summaryParagraphAsk: 1.3,
    // A paragraph running past this many words is cut at a sentence end.
    summaryParagraphMaxWords: 170,
    // The lead photo of a capture comes from Unsplash. The search phrase is written
    // from this much of the article, and is cut to this many words.
    imagePhraseChars: 800,
    imagePhraseMaxWords: 4,
    imageTimeoutMs: 10_000,
    // Photos asked for per search, so two captures on one subject need not share a photo.
    imageCandidates: 8,
    // Named in the credit links, as Unsplash asks.
    imageCreditSource: 'comeunity',
    // The masthead is a landscape in layers that slide at different speeds as the page
    // scrolls: each value is how far that layer moves, as a share of the scene's height,
    // by the time the scene has scrolled out of view. Positive sinks (slower than the
    // page, so further away); negative rises (faster, so nearer).
    parallax: { sun: 0.5, farHills: 0.34, midHills: 0.2, masthead: 0.28, nearHills: 0.08, foliage: -0.16 },
    // How far a story's photo drifts inside its frame while it crosses the screen, as a share of its height.
    photoDrift: 0.08,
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
    // NVIDIA NIM. Its free endpoints are slower and stricter than Gemini's.
    requestTimeoutMs: 60_000,
    nvidiaEmbedBatch: 32,
    // Passages embedded between saves when stored passages are embedded again.
    reembedBatch: 128,
    // A rate-limited or overloaded reply is tried again this many times, waiting
    // busyRetryMs, then twice that, and so on.
    busyRetries: 3,
    // An embedding request takes well under a second, so one taking longer than this is
    // treated as busy and tried again.
    embedTimeoutMs: 15_000,
    // Embedding a student's question while they wait: a short timeout and one more try,
    // then Ask searches by shared words instead.
    queryEmbedTimeoutMs: 5_000,
    queryEmbedRetries: 1,
    // How often the server re-embeds passages stored with offline vectors during an outage.
    catchUpMinutes: 10,
    busyRetryMs: 1500,
    // When a batch is refused, texts are embedded one per request, this many at once.
    nvidiaEmbedParallel: 4,
    nvidiaMaxTokens: 4096,
    nvidiaTemperature: 0.2,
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
