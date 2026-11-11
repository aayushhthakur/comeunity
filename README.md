# ComeUnity

AI study guide that turns what a student reads and watches into daily, personalised
practice. Consulting placement prep is the first use case and the one this demo
shows. Learning apps track what you consumed; ComeUnity tracks what you can actually do.

> Status: **Phase 6 (demo polish).** Phases 0 to 6 are built. Phase 7 (professor lake)
> and Phase 8 (paid tiers) are not started.

## Run

```bash
npm install
cp .env.example .env   # set ADMIN_PASSWORD; GEMINI_API_KEY is optional (see below)
npm run demo:reset     # builds the lake and puts the app in the demo's starting state
npm run dev            # API on :4100, web on :5173
npm test
```

| Command | What it does |
|---|---|
| `npm run seed` | Builds the lake and seed data. Safe to re-run; changes nothing that exists. |
| `npm run seed:reset` | Empties every table and seeds again. The question bank is back to `needs_review`. |
| `npm run demo:reset` | `seed:reset`, then approves the bank and primers so the Arena has questions. Keeps sign-ins (see below). |
| `npm run seed:admin` | Creates the admin sign-in from `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env`, or changes its password. |
| `npm run demo:capture` | Sends the stand-in market entry transcript as a capture (needs `npm run dev`). |

Resets work in place, so `npm run dev` can stay running. The Admin screen has the same
**Reset to demo state** button.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    EXT["Chrome extension<br/>click-only capture"]
    WEB["Web app<br/>React + Vite"]
  end
  subgraph Server["API: Express + SQLite"]
    CAP["capture<br/>chunk, embed, tag"]
    MATCH["match<br/>captures to sprint cards"]
    GEN["generate<br/>daily set + quality guard"]
    EVAL["evaluate<br/>score, XP"]
    UPD["update<br/>ratings, mastery bar, re-tests"]
    ADJ["adjust<br/>next-day plan, blind spots"]
    RET["retrieve()<br/>system content + the student's own"]
  end
  subgraph Lakes["SQLite"]
    GL[("Generic lake<br/>user_id 0")]
    PL[("Personal lake<br/>per student")]
  end
  LLM["Gemini<br/>optional"]
  EXT -->|POST /api/capture| CAP --> PL
  CAP --> MATCH --> GEN --> EVAL --> UPD --> ADJ --> GEN
  GL --> RET
  PL --> RET
  RET --> GEN
  RET --> EVAL
  CAP -.-> LLM
  GEN -.-> LLM
  EVAL -.-> LLM
  WEB <--> Server
```

## The seven stages

| Stage | What happens | Where |
|---|---|---|
| 1. Capture | The student clicks the extension on a video, article or PDF. Nothing is sent without a click. | `extension/`, `server/src/routes/capture.ts` |
| 2. Tag | The text is chunked, embedded and scored 0 to 1 against each skill. 0.6 or above counts as aligned. | `server/src/lake/` |
| 3. Match | An aligned capture is linked to sprint cards on the same skill and moves them to Ready to verify, never to Done. | `server/src/sprint/match.ts` |
| 4. Generate | The day's set: due re-tests, questions written from the student's own passages, approved bank questions, gap questions. | `server/src/arena/` |
| 5. Evaluate | Answers are scored: exactly, within tolerance, or against a rubric with feedback that cites the source. | `server/src/arena/score.ts` |
| 6. Update | The adaptive ratings move, XP is paid, and a card that clears the mastery bar moves to Done and gets a re-test date. | `server/src/engine/` |
| 7. Adjust | The next day's set leans towards the lowest-rated skills, and the graph lists blind spots. | `server/src/arena/dailySet.ts`, `/graph` |

## Demo script (about 3 minutes)

Before you start: `npm run demo:reset`, `npm run dev`, and load the extension (see
Extension below). The demo video is set in `demo.captureUrl` in `shared/src/config.ts`:
<https://www.youtube.com/watch?v=LTkKeR2hQ9A> (a market entry case interview, with
auto-generated captions).

1. **Capture (20s).** Open the YouTube video and click **Send to ComeUnity**.
   Fallback if captions fail or you are offline: `npm run demo:capture` sends an
   original stand-in transcript under the same URL and title.
2. **Tag (20s).** `/library`: the capture appears with its skill scores and an Aligned
   badge on Market entry.
3. **Match (20s).** `/sprint`: the Market entry card has moved to Ready to verify with
   the capture linked. Point out that it is not Done. (The stand-in transcript also
   covers entry by acquisition, so the M&A card moves too.)
4. **Generate (25s).** `/arena`: today's set mixes bank questions, questions written from
   the capture ("From your capture") and gap questions, with the personal share shown.
5. **Evaluate (35s).** Answer two or three. Show the score, the feedback and the XP.
6. **Update (30s).** `/graph`: Market entry started as a dashed outline (nothing yet),
   became a hollow ring on capture (consumed, untested) and is now filled because it
   was tested. Blind spots are listed beside it.
7. **Adjust (30s).** Click **Simulate next day** in the header. A new set is built, the
   Pricing re-test falls due and leads the Arena set. Close on `/batch`: the same
   readiness measure across the whole batch.

`npm run demo:reset` puts everything back.

## Sign-in

- **Students** create an account on the sign-in screen (name, email, password). A new
  student sees only the onboarding screen until they save at least one interest. After
  that it never appears again; the same form is under the Preferences icon in the header.
  Interests and goal are stored against their own `user_id`, and they start with an empty
  sprint board and Library.
- **The demo student** has the seeded history and no password. **Continue as the demo
  student** on the sign-in screen opens it (`auth.demoSignIn` in `config.ts`).
- **The admin** is one account, created from `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env`
  by any seed or reset, or by `npm run seed:admin`. It cannot be created through sign-up.
  It sees Admin, Lake and Batch. Students do not get the Admin tab, `/admin` sends them
  Home, and every `/api/admin` route answers 403 for them.
- **Sessions:** passwords are stored as salted scrypt hashes. A session is a random token
  in an HttpOnly cookie, stored hashed, valid for `auth.sessionDays`.
- **The extension** sends the session cookie, so a capture lands in the signed-in
  student's lake. With no session it goes to the demo student
  (`auth.captureFallsBackToDemoStudent`), which keeps `npm run demo:capture` working.
- **Resets:** `demo:reset` and the Admin reset button keep accounts, sessions, interests
  and goals, and clear what students did (captures, cards, answers). `seed:reset` removes
  student accounts too.

## Batch, admin and the demo clock

- **Batch readiness** (`/batch`, `GET /api/batch`): for each skill, how the batch is
  spread by expected score on a difficulty 3 question, weakest skill first, and how many
  students are below the ready line (`batch.readyScore`). Students below the line on
  `batch.atRiskSkills` or more skills are listed. 30 of the 31 students are synthetic.
- **Admin** (`/admin`): review the question bank and primers (approve, reject, send back
  to review, filter by skill, bulk-approve), a coverage table of approved questions by
  skill and difficulty, and a read-only list of questions written from captures. Those
  are asked only of the student whose capture they came from and cannot be promoted to
  the shared bank.
- **Simulate next day:** moves this student's clock one day forward (`app_clock`), builds
  that day's set and reports the re-tests now due. Nothing else reads the system time
  directly, so re-tests and plans follow the simulated day.

## Two data lakes

- **Generic lake:** the same for every student: the skills map, primers in
  `server/seed/primers/` and the question bank in `server/seed/questions.json`.
  All of it is AI-drafted and starts as `needs_review`; approve it at `/admin`.
- **Personal lake:** built per student from what they send with the extension. It
  goes through the same pipeline as primers and shows up at `/library`.

- **Professor lake:** planned for Phase 7. The owner type exists in the data model,
  but there are no screens and retrieval does not return its content yet.

Generic rows belong to a reserved system user (`user_id = 0`). One function,
`retrieve()` in `server/src/lake/retrieve.ts`, serves every reader: a student only
ever gets system content and their own. It takes owners, domain, interests, goal,
tier and a query or skill. Tier has no effect until paid tiers exist (Phase 8).
Tunable values are in `shared/src/config.ts`.

**Without a Gemini key** the lake runs offline: a local hashed embedder that matches
vocabulary rather than meaning, and a keyword tagger. Results are stored in
`server/seed/embeddings.cache.json`, so a fresh clone seeds with no key. With a key,
`npm run seed:reset` replaces them with Gemini embeddings and tags, and you should
commit the updated cache.

## Sprint board and feed

- **Match:** a capture that is aligned on a card's skill is linked to the card and moves
  it to Ready to verify. Nothing here moves a card to Done; that takes a passed test.
- **Sprint board** (`/sprint`): five states. A student can move a card between Backlog,
  This sprint and In progress, and to Ready to verify only if the card has a linked
  capture. **Break down my goal** adds a backlog card for each goal skill with none;
  titles and story points come from Gemini when a key is set, defaults otherwise.
- **Feed** (`/feed`): generic primers chosen by interests and goal, plus the student's
  captures, all from `retrieve()`. Opening a primer records the read and moves no card.

## Arena

- **Today's set** (`/arena`): ten questions (`arena.dailySetSize`). Due re-tests come
  first, then questions written from the student's own captured passages, then approved
  bank questions for the open cards: every open card gets one when there is room, and
  the rest go to the lowest-rated skills. Bank questions for a card with no captured
  content are labelled as gap questions. The personal share is
  `0.2 + 0.3 * min(1, taggedChunks / fullGraphChunks)`. The set is fixed for the clock
  day and tops up if the bank is approved later. Unapproved bank questions are never asked,
  so approve the bank in Admin first.
- **Test what you captured:** each capture is split into passages, and each passage gets
  its own short test (quick checks, then one explain-in-your-own-words question). The
  one-question-at-a-time run is adapted from the Arise app, a read-only reference.
- **Quality guard:** Gemini writes the questions, then answers them blind from the passage.
  A question is kept only if that answer matches its key and the passage supports it.
  Generated questions are stored as personal, `needs_review`, with `source_chunk_id`, and
  never enter the shared bank.
- **Scoring:** multiple choice exactly, numeric within `scoring.numericTolerance`, open
  answers by Gemini against the rubric with feedback that quotes the source passage. XP
  goes to `xp_ledger` once per question, and the adaptive ratings move after every answer.
- **Without a Gemini key:** passage questions are fill-the-gap questions written offline,
  and open answers are graded by key-word overlap with the rubric. The screen says so.

## Mastery, re-tests and the graph

- **Mastery bar:** a card moves to Done when its scored answers average at least 80%
  (`mastery.minAverageScore`), include one question of difficulty 4 or above, and reach
  the count set by its story points (`mastery.requiredQuestionsByPoints`). Only a test
  does this; captures and reading never do.
- **Re-tests:** a Done card is tested again after 3, 7, 14 and 30 days
  (`retest.intervalsDays`). A due re-test leads that day's Arena set and is marked on the
  board. Scoring `retest.passScore` or more moves the card to the next interval. A lower
  score reopens the card to In progress, and only answers given after that count
  towards the bar.
- **Adaptive rating model:** every student-skill pair starts at 1200 and every question
  starts from its difficulty. Both move after each answer (`rating.studentK`,
  `rating.questionK`), Elo-style. This is a rating model, not reinforcement learning.
- **Skills graph** (`/graph`, `GET /api/graph`): a skill is filled in only once the
  student has answered a question on it. Fill size and colour show mastery: the score
  the rating model expects from the student on a difficulty 3 question
  (`graph.referenceDifficulty`). A hollow ring means content consumed (a capture or a
  primer read) but no test. A dashed outline means nothing yet. Solid edges are shared
  with fixed seed weights; dashed edges are the student's own, from captures aligned on
  both skills. The canvas is a copy of Gryphon's BrainCanvas, a read-only reference.
- **Blind spots:** the same page lists skills with no content and no tests, and skills
  consumed but never tested.
- **Tomorrow's plan** (`GET /api/graph/plan`): a preview of the next day's set that writes
  nothing. Question counts are weighted towards the lowest-rated skills (weights run
  from 1 to `1 + plan.weakBoost`), and re-tests due that day are listed.
- **Feed:** with a goal set, a share of the primer slots (`feed.minGapShare`) is held for
  goal skills the student has not been tested on.

## Extension

`npm install` copies Readability and pdf.js into `extension/vendor/`. Then open
`chrome://extensions`, enable Developer mode, **Load unpacked** → `extension/`.

It reads nothing from a page until you click **Send to ComeUnity**: there is no
content script and no background worker. It handles YouTube captions, articles and
PDFs. If it can't read something, such as a video with no captions, it opens a paste
box instead. Capture needs `npm run dev` running.

## Layout

- `shared/` — types and `config.ts` (every tunable value)
- `server/` — Express + SQLite API
- `web/` — React + Vite + Tailwind. `src/ported/` holds components copied from
  StratEdge, Gryphon and Mailroom; the reference repos are never modified.
- `extension/` — Chrome MV3, click-only capture

## v1 edge weights

- **Shared edges** are fixed weights set by judgment in `server/seed/edges.json`
  (0.5 to 0.8). They are the same for every student and are not learned from data.
- **Personal edges** link two skills when one capture is tagged 0.6 or above on both.
  Weight = the number of such captures, divided by the student's largest count
  (`server/src/engine/edges.ts`).

Both are a first version. Neither has been validated against outcomes.

## Known limitations

- **Basic sign-in.** There is no email verification, password reset or sign-in
  throttling, and the session cookie is not marked Secure (the demo runs on localhost).
  Students can open the Batch tab, which shows the synthetic batch.
- **Seed content is AI-drafted.** Primers, the question bank and the stand-in transcript
  are original drafts marked for review. `demo:reset` approves them in bulk for the demo;
  no subject expert has checked them.
- **Synthetic batch.** The 30 batch students have seeded ratings and no real answers.
- **Uncalibrated values.** Thresholds marked "Proposed" in `config.ts` (ready line,
  at-risk rule, plan weighting) and the rating K values are judgment calls.
- **Desktop-only capture.** The extension is Chrome on desktop. YouTube capture needs
  captions; otherwise it falls back to a paste box.
- **Offline mode is weaker.** Without a Gemini key, tagging matches vocabulary, captured
  passages get fill-the-gap questions, and open answers are graded by key-word overlap.
- **Consulting only.** Other subjects are not in the demo; the `domain` field is the
  only hook for them.
- **Brain games and Progress tabs** are ported StratEdge screens on stub data and are not
  part of the loop.
- **Localhost only.** The sign-in is demo grade (see above). Do not expose the server
  beyond localhost.
