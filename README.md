# ComeUnity

AI study guide that turns what a student reads and watches into daily, personalised
practice. Consulting placement prep is the first use case and the one this demo
shows. Learning apps track what you consumed; ComeUnity tracks what you can actually do.

> Status: Phases 0 to 6 are built, and so is the professor lake (Phase 7): a professor
> sign-in, three lakes with access rules, and Ask. Phase 8 (paid tiers) is not started.

## Names on screen

People see **User** and **Expert**. The code, the API, the database and the rest of this file
keep the older names for the same two roles, `student` and `professor`. The labels are in
`ROLE_LABEL` in `web/src/auth.tsx`; use User and Expert in any text a person reads.

## Run

```bash
npm install
cp .env.example .env   # set ADMIN_PASSWORD; an LLM key is optional (see below)
npm run demo:reset     # builds the lake and puts the app in the demo's starting state
npm run dev            # API on :4100, web on :5173
npm test
```

| Command | What it does |
|---|---|
| `npm run seed` | Builds the lake and seed data. Safe to re-run; changes nothing that exists. |
| `npm run seed:reset` | Empties every table and seeds again. The question bank is back to `needs_review`. |
| `npm run demo:reset` | `seed:reset`, then approves the bank and primers so the Arena has questions. Keeps sign-ins (see below). |
| `npm run seed:admin` | Creates the admin and professor sign-ins from `ADMIN_*` and `PROFESSOR_*` in `.env`, or changes their passwords. Adds the seeded professor lecture if it is missing. |
| `npm run demo:capture` | Sends the stand-in market entry transcript as a capture (needs `npm run dev`). |
| `npm run eval:ask` | Scores Ask against the fixed question set (see [Evaluating Ask](#evaluating-ask)). Never touches the dev database. |
| `npm run eval:trace` | Shows what one answer in the dev database was prepared from. |

Resets work in place, so `npm run dev` can stay running. The Admin screen has the same
**Reset to demo state** button.

### Run the demo in a GitHub Codespace

On the repository page choose **Code → Codespaces → Create codespace on main**. The first
start installs and seeds the demo data (a few minutes); then the app opens in a new tab.
To show it to someone else, make port 5173 public in the **Ports** tab and share its address.

- Keys are Codespaces secrets (GitHub **Settings → Codespaces → Secrets**, with access to
  this repository), never files in the repo. Without an AI key the app runs offline.
- A codespace stops after about 30 idle minutes. Open it again from **Code → Codespaces**.
- The extension does not reach a codespace, so capture by uploading files in the Library.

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
    ASK["ask<br/>cited answer"]
    RET["retrieve()<br/>generic + professor + the student's own"]
  end
  subgraph Lakes["SQLite"]
    GL[("Generic lake<br/>user_id 0")]
    PR[("Professor lake<br/>per professor")]
    PL[("Personal lake<br/>per student")]
  end
  LLM["NVIDIA NIM or Gemini<br/>optional"]
  EXT -->|POST /api/capture| CAP --> PL
  CAP --> MATCH --> GEN --> EVAL --> UPD --> ADJ --> GEN
  GL --> RET
  PR --> RET
  PL --> RET
  RET --> ASK --> MATCH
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
  user** on the sign-in screen opens it (`auth.demoSignIn` in `config.ts`).
- **The admin** is one account, created from `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env`
  by any seed or reset, or by `npm run seed:admin`. It cannot be created through sign-up.
  It sees Admin, Lake and Batch. Students do not get the Admin or Lake tab, `/admin` and
  `/lake` send them to the feed, and every `/api/admin` and `/api/lake` route answers 403 for them.
- **Professors** create an account on the sign-in screen: name, email, password and at least
  one area of subject expertise. A 6-digit code is emailed to them, and the account exists only
  once they enter it (`auth.professorCode` in `config.ts` has the time and try limits). This
  proves they can read that inbox, not that they are a professor. The code goes through the
  `SMTP_*` account in `.env`; with none set it is printed in the server's terminal, which checks
  nothing. The admin can also add one under Admin → Experts, without the check, and passes
  on the password. That list shows whose email is confirmed and what they teach. Students see a
  professor's expertise in their list, and the professor can change it on their page. The seeded demo professor is created from `PROFESSOR_EMAIL` and
  `PROFESSOR_PASSWORD`. A professor sees one screen, Your material (`/expert`): attach files
  or paste text into the professor lake, and see how many students subscribe and how many an answer has cited it to.
  **Edit details** renames a material, adds a short note on what it is about (shown to
  students under the title, never searched) or sets its link.
  **Remove** deletes it and its passages; test questions written from it stay. It gets 403
  on every student and admin route.
- **Sessions:** passwords are stored as salted scrypt hashes. A session is a random token
  in an HttpOnly cookie, stored hashed, valid for `auth.sessionDays` when "Keep me signed in"
  is ticked. Without it the cookie ends with the browser and the session lasts
  `auth.briefSessionHours`.
- **The home page** is the first screen on every load, signed in or not. It asks whether
  you are a student, a professor or an admin, then shows that sign-in. Someone already
  signed in continues with one click.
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
- **Admin** (`/admin`): review the documents of the core curriculum and record where each came
  from, list every student account (counts only, not what they saved or asked), review the question bank and primers (approve, reject, send back
  to review, filter by skill, bulk-approve), a coverage table of approved questions by
  skill and difficulty, and a read-only list of questions written from captures. Those
  are asked only of the student whose capture they came from and cannot be promoted to
  the shared bank.
- **Simulate next day:** moves this student's clock one day forward (`app_clock`), builds
  that day's set and reports the re-tests now due. Nothing else reads the system time
  directly, so re-tests and plans follow the simulated day.

## Three data lakes

| Lake | Holds | Who can list it | How a student reaches it |
|---|---|---|---|
| **Generic** | The skills map, primers in `server/seed/primers/` and the question bank in `server/seed/questions.json`. AI-drafted, starts as `needs_review`; approve it at `/admin`. | The admin only (`/lake`, `/api/lake`). | Answers in Ask, and bank questions in the Arena. |
| **Professor** | What a professor adds at `/expert`. The seed adds one AI-drafted lecture, marked for review. | The professor who added it, and students who subscribe to them (`/experts`). | Reading it and adding it to their library once subscribed; answers in Ask once subscribed; passage tests in the Arena, for every student. |
| **Personal** | What the student sends with the extension, uploads in the Library or adds from a professor. | That student (`/library`). | Directly: the student curates it. |

- **Experts** (`/experts`, `/api/professors`): a student subscribes to a professor to read
  their materials. **Add to library** puts a copy in the student's personal lake, and so in their
  feed. The copy stays if they unsubscribe or the professor removes the original. Ask and the
  Arena skip a copy while its original can be read, so the same passage is not used twice.
- **Ask** (`/ask`, `POST /api/ask`): the student asks a question and the answer is
  prepared from all three lakes (`server/src/ask.ts`). Every answer names its sources,
  says which lake each came from and quotes a line of each; a quote the passage does not
  contain is replaced. With no LLM key the answer is the best-matching sentences quoted
  from the sources, and a question the lakes do not cover gets no answer. **Remove** on a
  past answer takes it and its log out of the student's history; the sources it cited
  still count as read and a card it moved stays where it is.
- **What an answer does:** each cited source is recorded as consumed, and a cited source
  aligned on a waiting card's skill moves that card to Ready to verify. That is the only
  way generic and professor material moves a card. Done still takes a passed test.
- **The Arena** writes passage tests from professor material as well as captures. A
  professor passage is not shown before its test, unless the student subscribed and read it.
- **Ask reads only the professors a student subscribes to.** The demo student is seeded
  subscribed to the demo professor. The Arena, hidden for now, still tests on every professor. `ask.minScore` is a proposed value, not a calibrated one.

Generic rows belong to a reserved system user (`user_id = 0`). One function,
`retrieve()` in `server/src/lake/retrieve.ts`, serves every reader: a student only
ever gets generic content, professor content and their own, and only the callers above
ask for the shared lakes. It takes owners, domain, interests, goal,
tier and a query or skill. Tier has no effect until paid tiers exist (Phase 8).
Tunable values are in `shared/src/config.ts`.

**The LLM is optional and has two providers**, both behind `server/src/llm.ts`: NVIDIA
NIM (`NVIDIA_API_KEY`) and Gemini (`GEMINI_API_KEY`). If both keys are set NVIDIA is used
unless `LLM_PROVIDER=gemini`. NVIDIA's hosted endpoints are for prototyping and testing,
its requests are logged and its rate limits are not published, so use it with demo data
only. Vectors from different embedding models are not comparable: after adding or
changing a key, run `npm run reembed` so the whole lake is embedded by one model. It
works in place and keeps captures, uploads and progress; `seed:reset` would wipe them.
`npm run label` labels stored passages with their industries and business problems, and can
be stopped and run again.

**Without a key** the lake runs offline: a local hashed embedder that matches
vocabulary rather than meaning, and a keyword tagger. Results are stored in
`server/seed/embeddings.cache.json`, so a fresh clone seeds with no key. With a key,
`npm run seed:reset` replaces them with the provider's embeddings and tags, and you should
commit the updated cache.

## The first version: Feed, Ask and Library

A student sees three tabs. The Sprint board, Arena, Brain games, Progress, Graph and Batch
tabs, the demo clock and the pitch page (`/welcome`) are hidden, their addresses go to the
feed, and Feed, Ask, Library and the extension no longer mention them. The feed lists
captures only. Nothing was deleted: the code, the API routes and the stored data stay, and
sprint cards still move in the background when a source they cover is saved or cited.

To bring everything back, set `features.practice` to `true` in `shared/src/config.ts`, and
`practice` in `showSaved` in `extension/popup.js`. The sections below on those screens
describe the app with it on. The admin still has the Batch tab.

## Sprint board and feed

- **Match:** a capture that is aligned on a card's skill is linked to the card and moves
  it to Ready to verify. Nothing here moves a card to Done; that takes a passed test.
- **Sprint board** (`/sprint`): five states. A student can move a card between Backlog,
  This sprint and In progress, and to Ready to verify only if the card has a linked
  capture. **Break down my goal** adds a backlog card for each goal skill with none;
  titles and story points come from the LLM when a key is set, defaults otherwise.
- **Feed** (`/`, the student's home screen): a record of what the student has done: their
  captures, the sprint cards they passed and their days in the Arena. Nothing from the
  shared lakes is listed. A capture opens as an article the LLM writes from it, 500 to
  1,000 words depending on the source's length (`feed.summary*`), stored per student in
  `source_summaries`. It is written in the background after a capture, or on first open,
  which takes about twenty seconds. A short capture, or any capture when no LLM key is set,
  opens as its own text. The full text stays one click away.
  With `UNSPLASH_API_KEY` set, each capture also gets one lead photo from Unsplash, found
  once from a two- or three-word phrase the LLM writes (the only thing sent to Unsplash),
  kept in `source_images` and shown with the photographer's credit.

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
- **Quality guard:** the LLM writes the questions, then answers them blind from the passage.
  A question is kept only if that answer matches its key and the passage supports it.
  Generated questions are stored as personal, `needs_review`, with `source_chunk_id`, and
  never enter the shared bank.
- **Scoring:** multiple choice exactly, numeric within `scoring.numericTolerance`, open
  answers by the LLM against the rubric with feedback that quotes the source passage. XP
  goes to `xp_ledger` once per question, and the adaptive ratings move after every answer.
- **Without an LLM key:** passage questions are fill-the-gap questions written offline,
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
  (`graph.referenceDifficulty`). A hollow ring means content consumed (a capture, or a
  shared source cited in an answer) but no test. A dashed outline means nothing yet. Solid edges are shared
  with fixed seed weights; dashed edges are the student's own, from captures aligned on
  both skills. The canvas is a copy of Gryphon's BrainCanvas, a read-only reference.
- **Blind spots:** the same page lists skills with no content and no tests, and skills
  consumed but never tested.
- **Tomorrow's plan** (`GET /api/graph/plan`): a preview of the next day's set that writes
  nothing. Question counts are weighted towards the lowest-rated skills (weights run
  from 1 to `1 + plan.weakBoost`), and re-tests due that day are listed.

## Extension

`npm install` copies Readability and pdf.js into `extension/vendor/`. Then open
`chrome://extensions`, enable Developer mode, **Load unpacked** → `extension/`.

It reads nothing from a page until you click a button: there is no content script and
no background worker. Capture needs `npm run dev` running.

- **Send this page** handles YouTube captions, articles, PDFs and Google Docs (through
  the document's own plain-text export). If it can't read something, such as a video
  with no captions, it opens a paste box instead.
- **Send only what I selected** sends the highlighted text and nothing else. It is saved
  under a link that opens the page at that passage, so several selections from one page
  are kept apart.
- The title can be edited before sending. The popup says whose personal lake the capture
  goes to; with no student signed in, that is the demo student.
- A long capture shows a progress bar. The server streams each step to the popup: the
  passages tagged so far, then the embedding, then the write. Closing the popup does not
  stop a capture; it appears in the Library when it is done.

Tagging is most of the wait. The model takes `tagging.batchSize` passages per request,
`tagging.parallel` requests at a time: a 28-minute video (32 passages) took 9 to 10 minutes
one passage at a time, and about 2 to 2.5 minutes this way when NVIDIA is not overloaded.
A batch the model fails twice gets keyword tags. If the embedding model is down, the
capture is still saved, and the server embeds it again every `llm.catchUpMinutes` until
the model answers. Search keeps working by meaning meanwhile (see
[The backup search](#the-backup-search)).

## The backup search

Every passage has two fingerprints: one from the main embedding model (NVIDIA) and one
from a small open model that runs on this machine, `backup.model` (bge-small-en-v1.5 by
BAAI, 384 numbers per passage). Search uses one model for every passage: the main one
when it answers and has embedded the whole lake, otherwise the backup, otherwise shared
words. Each meaning model has its own score floor (`ask.minScore`, `ask.backupMinScore`).
The answer's log names the model used and why.

- The model (about 34 MB, the 8-bit ONNX version) is downloaded once from Hugging Face
  into `server/data/models/` (not committed) the first time the server needs it. After
  that the library is not allowed to reach the internet, and passages and questions never
  leave the machine. The library is `@huggingface/transformers`, pinned to one version.
- New material gets its backup fingerprint when it is added. Older material, or material
  added while the backup could not load, gets it from the catch-up when the server starts
  and every `llm.catchUpMinutes`.
- `BACKUP_EMBEDDINGS=off` in `.env` switches the backup off (the tests do this).
- Both meaning models embed a passage together with its document's title, so a question
  naming a document ("Outthink") finds it even when no passage repeats the name. Renaming
  a material embeds its passages again.

## How Ask picks passages

The [Ask Context](Ask%20Context/README.md) folder explains every part of what goes into an
answer in plain English: the writer's instructions, how a question is read, search,
memory, the answer's format, and the exam questions and results.


1. **Searches.** The quick chat model splits a question about several things (a
   comparison, two topics) into up to `ask.maxSearches` searches, one per thing. A question
   about one thing, or a split that fails or takes longer than `ask.splitTimeoutMs`, is
   one search.
2. **Candidates.** Each search returns `ask.passages × ask.candidatesPerSlot` passages,
   scored by one model for the whole lake, and those under that model's floor are dropped.
3. **Picking.** The `ask.passages` slots are filled by taking the best remaining passage of
   each search in turn, never more than `ask.maxPerSource` from one document. Before this,
   a comparison of a 56-passage video with a PDF got six passages from the video.
4. **Writing.** Each passage is shown to the writer with its lake and its document's title.
   A reply that is not valid JSON is asked for again (`ask.writerAttempts`), and quote marks
   a model leaves unescaped inside its text are repaired before that.

On the eval with the backup model, the four comparison questions went from 63% to 100% of
their sources found. The searches each answer ran are in its log (`npm run eval:trace`).
- `ask.backupMinScore` (0.6) is set from the eval questions: the right passages scored
  0.61 to 0.84 against their question, and the best match for an off-topic question 0.43
  to 0.60. Black-Scholes scored 0.67 because it shares "pricing"; the writer is left to
  decline it. With the main model switched off, the eval passed 22 of 32 and found 95% of
  the expected sources (`npm run eval:ask -- --backup`).

A PDF opened from your own disk (`file://`) needs **Allow access to file URLs** switched
on for the extension. Uploading it in the Library is simpler.

## Follow-up questions

Ask remembers the student's last `ask.memoryTurns` (3) answered questions from the past
`ask.memoryMinutes` (30), each answer cut to `ask.memoryAnswerChars`. Before searching,
the quick chat model reads the new question with them and decides whether it is a
follow-up, one that only makes sense with the earlier conversation ("Which of those four
is the riskiest?"). A follow-up is rewritten to stand on its own ("Which of the four
Ansoff growth options is the riskiest?"); its searches name what it refers to, and the
writer answers the rewritten question with the earlier conversation in view. A question
that makes sense on its own is searched and answered as if nothing came before.

The Ask screen labels an answer read as a follow-up ("Follow-up to …"). Ticking
**Start a new topic** asks the next question without the earlier ones (`newTopic: true`
on `POST /api/ask`). Removing an answer also takes it out of what Ask remembers. The log
keeps the earlier asks used and the rewritten question; `npm run eval:trace` prints both.

On the live eval, the six follow-up cases passed 5 of 6 on two runs, against 2 of 6 with
memory off (`npm run eval:ask -- --no-memory`). Without memory, "Give me an example" after
a question on price elasticity got no answer, and "Which of those four is the riskiest?"
after the Ansoff matrix was answered about market entry modes.

## Adding material to the core curriculum

`npm run lake:import -- <folder>` adds every markdown file in a folder to the waiting area of
the core curriculum (the generic lake). Each file starts with front-matter: a `title:` and,
optionally, a `skill:` id and the source record, which is `author:`, `permission:` (`own`,
`granted` or `open`), `permission_note:` (which licence, or who agreed), `url:` and
`review_by:` (YYYY-MM-DD). A title that is already there is skipped, and a mistake in one file
stops the run before anything is added.

Only the text is stored. Ask can't see the document, and nothing in it is sent to a model,
until the admin approves it at Admin → Documents. Approving runs the same store-and-tag
pipeline as a capture. It needs the author and the permission first. Documents stored before
the waiting area existed stay in use until someone reviews them.

The case-interviewer skill was imported into the live database from `server/data/imports/` (not
committed); a copy of the database from before the import is kept as
`server/data/comeunity-before-casebooks.db`.

A passage NVIDIA's content screening refuses to embed is marked
`refused:<model>` and left out of that model's searches, instead of holding the whole lake
on the backup model.

## Uploading files

The Library (`/library`) takes files straight into the student's personal lake: drop
them on **Add your own files** or choose them. A professor does the same on Your
material (`/expert`) under **Attach files**, and those go into the professor lake.
Both accept `.pdf`, `.pptx`, `.docx`, `.txt` and `.md` up to `upload.maxBytes` (20 MB).
The bin on a capture in the Library removes it and its passages from the personal lake
(`DELETE /api/library/:id`); the student's skill links are worked out again without it,
while card progress and answered tests stay.

The server reads the text (`server/src/lake/extract.ts`), keeps only that, and runs it
through the same store-and-tag pipeline as a capture, so a student's upload can move a
card to Ready to verify. The same text is stored once, whatever the file is called.

- **Text in the file is read directly.** PDF text, Word paragraphs, and for PowerPoint
  each slide's text and speaker notes, in the order the slides are shown.
- **Pictures are read by NVIDIA's image-reading model** (`NVIDIA_VISION_MODEL`). A PDF
  page with fewer than `upload.pageMinChars` characters is a scan or a slide exported as
  an image: it is rendered and sent to the model. So is each picture on a slide larger
  than `upload.pictureMinBytes`. One file sends at most `upload.visionMaxImages` images.
  This needs `NVIDIA_API_KEY`. Without it, a scanned PDF is refused with that reason and
  slide pictures are left out. NVIDIA's hosted endpoints log requests: demo material only.
- Old `.doc` and `.ppt` files have to be saved as `.docx`, `.pptx` or PDF first.

## Evaluating Ask

`server/eval/ask-cases.json` holds the consulting exam set: 62 original questions in seven
groups. *Core* has two per consulting skill. *Case* applies a framework to a short case, as
in an interview. *Class* tests the professor's material and *library* the student's own
saves, mostly without the student saying "my notes". *Comparison* asks about two things at
once. *Follow-ups* only make sense after the question before them; each case starts a new
topic, so it is never read as a follow-up to the case before it. *Not covered* should get
no answer; some are near misses close to the material.

The exam answers from the seed plus its own course pack in `server/eval/pack/`: two more
made-up lectures and a student library of eight saves (including a long video transcript,
an article that disagrees with the study notes, and two unrelated saves that should never
be cited). The pack is loaded by `server/src/eval/pack.ts` for the exam only; the demo
content is unchanged. `python3 server/eval/questions-doc.py` rewrites the question list in
`Ask Context/Exam questions.md` after the cases change. A run in which the model was busy
or rate-limited says so and is not used as the baseline for the next run.
Each case lists the sources the answer must cite, sources it may also cite, and phrases
it must contain. The writer's wording varies a little from run to run, so a case can pass
or fail on the phrases alone; the *retrieved* and *cited* columns are the steadier measure.

`npm run eval:ask` builds a fresh seed in memory, asks every question and prints, per
group: how many cases passed; how many expected sources were sent to the model
(*retrieved*); how many the answer cited (*cited*); how many cited sources were expected
(*precision*); and how many required phrases appeared (*mentions*). A case passes when it
cites every expected source, nothing unexpected, and makes every mention. Each run is
saved to `server/eval/runs/` (not committed) and compared with the last run of the same
mode, so a change to Ask shows as a gain or a loss.

- `--offline` runs without the model: local embeddings and the quoted answer. It is fast
  and repeatable, and measures retrieval only roughly.
- `--backup` switches the main embedding model off, so search uses the backup model on
  this machine; the chat model still writes the answers.
- `--no-memory` asks every question as a new topic, to show what follow-up memory adds.
- `--only id1,id2` runs some cases. `--label "what changed"` is saved with the run.
- A live run calls the model once per question and once per earlier turn, about 40
  calls. It uses `NVIDIA_API_KEY` or `GEMINI_API_KEY` like the app.

Every answer also logs what it was prepared from, in `ask_contexts`: each passage
retrieval returned with its score, whether it cleared `ask.minScore` and was sent, whether
it was cited, the prompt version (`PROMPT_VERSION` in `server/src/ask.ts`, changed with
every prompt change), the models, the prompt size, the time taken, and why the model's
answer was not used if it was not. `npm run eval:trace` prints this for the latest
question in the dev database, or `npm run eval:trace 42` for ask 42.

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
- **Offline mode is weaker.** Without an LLM key, tagging matches vocabulary, captured
  passages get fill-the-gap questions, open answers are graded by key-word overlap, and
  Ask quotes the sentences that share the most words with the question, which can cite a
  passage that is only loosely related.
- **Consulting only.** Other subjects are not in the demo; the `domain` field is the
  only hook for them.
- **Brain games and Progress tabs** are ported StratEdge screens on stub data and are not
  part of the loop.
- **Localhost only.** The sign-in is demo grade (see above). Do not expose the server
  beyond localhost.
