# Exam results

## How the exam works

The exam asks Ask every question in [Exam questions](Exam%20questions.md) and marks each answer automatically. It always runs on a fresh copy of the demo material held in memory, never on your real data, so every run starts from the same place.

Run it with `npm run eval:ask`. It takes about three minutes with the real AI. Each run is saved in `server/eval/runs/` (kept on this computer, not committed) and compared with the last run of the same kind, so a change shows up as a gain or a loss.

**Kinds of run:**

| Command | What it tests |
|---|---|
| `npm run eval:ask` | The real thing: NVIDIA's AI for search and writing (*live*) |
| `npm run eval:ask -- --backup` | NVIDIA's search switched off, so search uses the laptop backup model |
| `npm run eval:ask -- --offline` | No AI at all: word matching and quoted answers. Fast; only a rough check of search |
| `npm run eval:ask -- --no-memory` | Every question asked as a new topic, to show what follow-up memory adds |
| `--only id1,id2` | Just some questions, by case id |
| `--label "what changed"` | A note saved with the run |

## How to read the scores

| Column | Question it answers |
|---|---|
| **Passed** | How many questions got a fully right answer |
| **Found** | Of the sources a good answer needs, how many reached the writer? This measures search. |
| **Cited** | Of those sources, how many did the answer actually name? This measures the writer. |
| **Precision** | Of the sources the answer named, how many were right to name? Low precision means off-topic padding. |
| **Problems** | Questions that hit an AI outage or fell back to the backup search, so the run understates Ask |

**A word of caution.** The AI words its answers a little differently on every run, so a question can pass on one run and fail on the next on wording alone. Two runs of the same version can differ by two or three passes. The *Found* and *Cited* columns are steadier than *Passed*. Run a change at least twice before judging it.

## Every run so far

| When (UTC) | Mode | Prompt | Note | Passed | Found | Cited | Precision | Problems |
|---|---|---|---|---|---|---|---|---|
| 2026-11-21 14:56 | offline | ask-v1 | – | 7/32 | 100% | 71% | 78% |  |
| 2026-11-21 15:31 | offline | ask-v1 | – | 1/2 | 100% | 100% | 33% |  |
| 2026-11-21 15:52 | live | ask-v1 | baseline: one-shot prompt ask-v1 | 2/32 | 7% | 7% | 100% | 30 |
| 2026-11-21 16:43 | live | ask-v1 | baseline: ask-v1 | 24/32 | 96% | 96% | 89% | 32 |
| 2026-11-21 17:47 | backup | ask-v1 | backup: bge-small, floor 0.6 | 22/32 | 95% | 95% | 95% |  |
| 2026-11-21 18:03 | backup | ask-v1 | before: one search, no titles, no cap | 23/36 | 91% | 89% | 93% |  |
| 2026-11-21 18:08 | backup | ask-v2 | after: titles, split searches, 3 per document | 26/36 | 92% | 92% | 95% |  |
| 2026-11-21 18:12 | backup | ask-v2 | after: + writer retry, quote repair | 24/36 | 92% | 92% | 96% |  |
| 2026-11-22 13:44 | live | ask-v3 | ask-v3 follow-up memory | 25/36 | 98% | 98% | 95% |  |
| 2026-11-22 13:45 | live | ask-v2 | before memory (v0.0.3) | 3/4 | 100% | 100% | 100% |  |
| 2026-11-22 13:49 | live | ask-v3 | follow-up check 1 | 4/6 | 100% | 83% | 92% |  |
| 2026-11-22 13:49 | live-no-memory | ask-v3 | follow-up check 1 | 2/6 | 67% | 50% | 62% |  |
| 2026-11-22 13:50 | live | ask-v3 | follow-up check 2 | 3/6 | 100% | 83% | 92% |  |
| 2026-11-22 13:51 | live-no-memory | ask-v3 | follow-up check 2 | 2/6 | 67% | 50% | 62% |  |
| 2026-11-22 13:51 | live | ask-v3 | detail | 1/3 | 100% | 67% | 83% |  |
| 2026-11-22 13:53 | live | ask-v3 | rewritten question 1 | 5/6 | 100% | 100% | 100% |  |
| 2026-11-22 13:54 | live | ask-v3 | rewritten question 2 | 5/6 | 100% | 100% | 100% |  |
| 2026-11-22 13:57 | live | ask-v3 | ask-v3 memory + rewritten follow-ups | 30/38 | 100% | 100% | 96% |  |
| 2026-11-22 14:14 | live | ask-v4 | ask-v4 instructions + kinds, run 1 | 28/38 | 99% | 90% | 100% |  |
| 2026-11-22 14:17 | live | ask-v4 | ask-v4 instructions + kinds, run 2 | 31/38 | 99% | 96% | 100% |  |
| 2026-11-22 14:20 | live | ask-v5 | ask-v5 fuller answers, run 1 | 31/38 | 99% | 99% | 98% |  |
| 2026-11-22 14:29 | live | ask-v5 | ask-v5 fuller answers, run 2 | 30/38 | 94% | 94% | 97% |  |
| 2026-11-22 15:21 | live | ask-v5 | consulting set v1, run 1 | 39/62 | 99% | 96% | 93% |  |
| 2026-11-22 15:26 | live | ask-v5 | consulting set v1, run 2 | 40/62 | 99% | 97% | 92% |  |
| 2026-11-24 14:53 | live | ask-v6 | ask-v6 instructions only | 40/62 | 99% | 96% | 93% |  |
| 2026-11-24 15:00 | live | ask-v6 | ask-v6 + decline check in code | 44/62 | 99% | 96% | 95% |  |

**Notes on the history:**

- **21 Nov, live runs:** NVIDIA's search was down for most questions, so these counted as problem runs, not a fair baseline.
- **21 Nov, backup runs:** these measured the laptop backup search and the comparison-question fixes (titles in fingerprints, split searches, three per document). Comparison questions went from 63% to 100% of sources found.
- **22 Nov 13:57:** the first clean live run with all 38 questions: **30 of 38**. This is the baseline for the instruction work.
- **22 Nov 15:21 onwards:** the **consulting exam set** (62 questions, approved 22 Nov), so scores don't compare with the 38-question runs above.
- **22 Nov 14:14–14:29:** instruction versions `ask-v4` and `ask-v5` (see [Instructions](01%20Instructions.md)). The last `ask-v5` run was hit by NVIDIA's "Too Many Requests" limit after several runs in a row, so its failures say little.

## The consulting exam set: starting score

Two runs on 22 Nov, both with NVIDIA steady. Run 2 accepted the spelling "utilization" as well as "utilisation", which run 1 wrongly marked as missing.

| Group | Run 1 | Run 2 |
|---|---|---|
| Core knowledge | 14 of 18 | 13 of 18 |
| Applying it to a case | 6 of 11 | 7 of 11 |
| Class material | 5 of 6 | 5 of 6 |
| Student's library | 3 of 10 | 4 of 10 |
| Comparison | 3 of 4 | 2 of 4 |
| Follow-up | 3 of 6 | 4 of 6 |
| Should decline | 5 of 7 | 5 of 7 |
| **All** | **39 of 62** | **40 of 62** |

Search found the right material 99% of the time in both runs. What holds the score down:

1. **The student's library (3–4 of 10).** Library material is found but used poorly. Answers miss the library's key point (for example "turnaround" for budget airlines), attach unrelated class material (the pricing lecture to interview feedback), and leave out the opposing view when the library disagrees with the study notes (cost-plus).
2. **Case answers are shallow (6–7 of 11).** They miss the point a case turns on: "price war", "segment first", "compare with the next-best option".
3. **Two near misses are answered instead of declined, in both runs.** Valuation at a required return and doubling time get made-up answers from loosely related notes. These are the most serious failures, because a student can't tell the answer isn't grounded.
4. **The how-to instruction is echoed.** Several answers open with "The method achieves…", lifted from the writer's instructions.

## Fixing the made-up answers and the echo (instructions `ask-v6`, 24 Nov)

| Group | Before (run 2) | After |
|---|---|---|
| Core knowledge | 13 of 18 | 16 of 18 |
| Applying it to a case | 7 of 11 | 8 of 11 |
| Class material | 5 of 6 | 4 of 6 |
| Student's library | 4 of 10 | 3 of 10 |
| Comparison | 2 of 4 | 2 of 4 |
| Follow-up | 4 of 6 | 4 of 6 |
| Should decline | 5 of 7 | **7 of 7** |
| **All** | **40 of 62** | **44 of 62** |

- **Every question that should be declined is now declined,** including both near misses. No question that should be answered was declined.
- **No answer opens "The method achieves…"** (7 did before).
- The new instructions alone were not enough: the writer admitted the gap in its first sentence, then padded with other material. The decline check in code (see [Instructions](01%20Instructions.md)) closes that.
- The other groups moved by one or two either way, which is normal swing between runs. The two comparison misses each left out one expected term ("new entrants", "capacity").

Still open: the student's library (3 of 10) and case answers (8 of 11).

## Before the consulting set: where things stood (instructions `ask-v5`)

From the clean `ask-v5` run compared with the `ask-v3` baseline:

- **Precision went from 96% to 97–100%** across the `ask-v4` and `ask-v5` runs. The forced "the professor's material adds…" sentence and the off-topic padding are mostly gone.
- **Passed: 31 of 38**, against 30 of 38.
- **Still failing:**
  - **Search misses (part 3).** For two questions the right passage never reached the writer: due diligence red flags, and cutting price to enter a market. Better instructions can't fix these; the planned fix is searching by meaning and words together.
  - **Wording misses.** For example, the bottleneck answer never uses the word "throughput", and the class-exercise follow-up doesn't name the streaming service. The answers are reasonable but miss a word the exam checks for.
  - **Comparison answers** sometimes skip the key contrast (for example "price war" in the lecture-versus-competitor-response question).
