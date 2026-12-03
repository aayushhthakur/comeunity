# Plan: ComeUnity as a team of agents

*Status: plan only, not started. Written 29 Nov 2026, against version 0.0.7.*

## The idea

Every tab becomes its own agent: a worker that owns one job, its own data and its own instructions. Nothing passes directly from one tab to another. When something happens in one tab that another should know about (a file added in the Library should appear in the Feed), it goes through a **coordinator agent**, which decides who needs to hear about it.

Everything ComeUnity stores is reachable through **search by meaning** (RAG). In Ask, the AI finds the right passages, then **compresses** them, keeping only what matters, before writing the answer.

## How it works today

There is one shared database, and each tab's code reads and changes the others' data directly:

- **A capture** is stored and tagged, and then the same code moves matching sprint cards.
- **The Feed** reads captures, sprint cards and Arena results straight from their tables.
- **An answer in Ask** moves the sprint cards for the sources it cites.

This works at demo size, but every new connection is wired by hand, and one tab's change can quietly break another.

## The agents

| Agent | Tab | Its job | What it owns |
|---|---|---|---|
| Curator | Library (and Course material for professors) | Takes in files, videos and articles: reads them, cuts them into passages, tags skills, makes the meaning fingerprints | Sources, passages, fingerprints, skill tags |
| Editor | Feed | Decides what makes today's paper, writes the articles, picks photos | Articles, photos, what has been read |
| Tutor | Ask | Answers questions from the three lakes, with sources | Questions, answers, what each answer was built from |
| Planner | Sprint board | Breaks a goal into cards and moves them as evidence arrives | Goals, sprint cards |
| Examiner | Arena | Writes questions, builds the daily set, marks answers, schedules re-tests | Questions, attempts, daily sets |
| Analyst | Progress and Graph | Turns results into skill ratings and the brain map | Skill ratings, XP |
| Cohort analyst | Batch | Readiness across a batch, for admins | Read-only summaries |
| Reviewer | Admin | The queue of AI-written material waiting for human approval | Review status |
| **Coordinator** | none | Passes news between agents and keeps a record of everything that happened | The event board |

Brain games stays a copied StratEdge screen on sample data until it gets its own agent.

## The coordinator and the event board

Each agent announces what it did as a short **event** on an event board, for example "material added" or "test passed". The coordinator reads the board and hands each event to the agents that care. Agents never touch each other's data; they ask the owner.

| Event | Announced by | Who hears it, and what they do |
|---|---|---|
| Material added | Curator | Editor: a new story. Examiner: new passages to test. Planner: cards whose skill it covers move to "Ready to verify". |
| Question answered | Tutor | Planner: cards for the cited sources move. Editor: an "asked about" note. |
| Answer marked | Examiner | Analyst: update skill ratings. Planner: a card may pass. Editor: an Arena story. |
| Card passed | Planner | Editor: a "passed" story. Examiner: schedule re-tests. |
| AI question approved | Reviewer | Examiner: it can now enter the shared question bank. |
| New day | Clock | Examiner: build the daily set. Editor: a new edition. |

**My recommendation: the coordinator is mostly plain rules, not an AI.** "Material added goes to the Editor, Examiner and Planner" never changes, so a rule is instant, free and testable. The AI is called only where judgement helps, for example deciding what today's front page should lead with, or which weak skill to push in tomorrow's set. Turning every hand-off into an AI conversation would be slow, cost money on every click, and run into NVIDIA's request limits, which we already hit during exam runs.

Likewise, an agent uses the AI only for the parts of its job that need judgement (writing an article, marking an open answer). Moving a card or counting XP stays plain code.

## "Everything through RAG": what fits and what doesn't

**Text: yes, and most of it already is.** All three lakes (core curriculum, professor and student) are cut into passages with meaning fingerprints. The plan extends this to the text the agents produce: Feed articles, Ask answers and the feedback on open Arena answers. Each becomes searchable too, so the Tutor can answer "what did I get wrong on pricing last week?"

**Numbers and records: keep them as records, but make them findable.** Scores, ratings, XP and card states should stay as exact rows. Search by meaning finds things that are *about* something; it can't reliably add up, count or say "the latest". Asking a meaning search for "my average score this week" could return a passage that merely mentions averages.

The middle way: when something happens, the agent also writes a one-line **activity note** in plain English ("Scored 2 of 5 on pricing elasticity in the Arena, 24 Nov"). The notes are fingerprinted like passages. Ask can then find your history by meaning, while the exact numbers stay exact.

Every new table, including the event board and the activity notes, carries a `user_id`.

## The Ask agent with a compression step

Who does what in Ask:

1. **The quick AI reads the question:** it rewrites a follow-up, splits a comparison into separate searches and names the kind of question. *(Built.)*
2. **A fingerprint model maps the question to a point on the map of meanings,** and the nearest passages are retrieved. This is a small specialised model (`nemotron-3.5-embed`), not the chat AI. *(Built.)*
3. **New: compress.** The quick AI reads more passages than today (for example 12 instead of 6). It keeps only the sentences that bear on the question and drops the rest.
4. **The writer AI answers** from the compressed material, with citations. *(Built.)*

Why compress? The writer would see more sources but less noise. That should help the two weakest exam groups: the student's library (3 of 10, where the right material is found but used poorly) and case answers (8 of 11).

**One rule is essential.** Compression must *copy* sentences word for word, never reword them. Every citation shows a line quoted exactly from its source, so a reworded passage would break the "you can check every claim" promise.

**It must earn its place on the exam.** Compression adds one AI step to every question, and so about 2 to 4 more seconds. It goes in only if the 62-question consulting exam improves without the answer getting slower than students will accept. The exam runs before and after, as for every change to Ask.

## Order of work

| Phase | What | Why this order |
|---|---|---|
| 1 | **Event board and rules coordinator.** Re-route today's direct hand-offs (capture moves cards, answers move cards, Feed reads others' tables) through events. Nothing the student sees changes. | It gives the agents their wiring before anything moves, and the tests show nothing broke. |
| 2 | **Draw the agent boundaries.** Each agent's code owns its tables; others go through it. | It's the step that makes "every tab its own agent" true. |
| 3 | **Compression in Ask,** measured on the exam. | It's the change most likely to lift answer quality. It doesn't depend on phases 1 and 2, so it could move first. |
| 4 | **Activity notes,** so Ask can answer from your own history. | It needs the events from phase 1. |
| 5 | **AI judgement in the coordinator** (front-page choice, daily focus), where rules aren't enough. | Last, once the rules show where judgement is missing. |

As with every phase so far, each one ends with a summary, how to try it, and a stop for your go-ahead.

## Questions for you before we start

1. **Should agents be visible to students?** For example, a chat on each tab ("ask the Examiner why I got this wrong"). Or should agents work behind the scenes, with the screens staying as they are? This plan assumes behind the scenes. Visible agents would add a chat surface to each tab.
2. **Should the coordinator be shown in the pitch?** A picture of agents passing events is a strong slide for investors, even if the coordinator is mostly rules.
3. **Should compression go first** (phase 3 before 1 and 2), since it's the one students would notice?
