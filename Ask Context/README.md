# Ask Context

This folder explains, in plain English, everything that goes into an answer from **Ask**, ComeUnity's question-and-answer screen. It follows the seven-part plan for Ask's "context": everything the AI is given before it writes an answer.

| # | Part | What it means | Status |
|---|---|---|---|
| 1 | [Instructions](01%20Instructions.md) | The standing rules the AI follows when it writes an answer | Built; being tuned |
| 2 | [The question](02%20The%20question.md) | How Ask reads the student's question before searching | Built |
| 3 | [Retrieved facts](03%20Retrieved%20facts.md) | How Ask finds the passages an answer is written from | Built; the move to NVIDIA's search model is [paused](Architecture%20log.md) |
| 4 | [Tools](04%20Tools.md) | Things the AI could look up or work out on its own | Not started |
| 5 | [Short-term memory](05%20Short-term%20memory.md) | The last few questions, so follow-ups make sense | Built (version 0.0.4) |
| 6 | [Long-term memory](06%20Long-term%20memory.md) | What Ask knows about the student over time | Not started |
| 7 | [Output format](07%20Output%20format.md) | The shape of the answer and how it is shown | Built |

The [Architecture log](Architecture%20log.md) records every change to how material is stored and found.

Three more documents cover how Ask is tested:

- [Exam questions](Exam%20questions.md): all 62 questions of the consulting exam set, with what a good answer must contain.
- [Exam results](Exam%20results.md): how the exam works, and every run so far.
- [Consulting exam set](Proposed%20consulting%20exam%20set.md): why the exam is built the way it is, its course pack, and how it was checked against your casebooks.

## The journey of one question

1. **The student asks.** For example: *"Which of those four is the riskiest?"*
2. **The question is read** (part 2). The quick AI model sees the student's recent questions (part 5) and decides three things:
   - Is this a follow-up? Here it is, so it rewrites it as *"Which of the four Ansoff growth options is the riskiest?"*
   - What to search for. A comparison gets one search per thing compared.
   - What kind of question it is: explain, how-to, compare, example, judgement or case.
3. **Passages are found** (part 3). Each search looks through three places: the core curriculum, the professor's course material and the student's own notes. The six best passages are kept, at most three from any one document. A question about a business situation is searched for in widening steps and keeps eight.
4. **The answer is written** (parts 1 and 7). The writing model gets:
   - the rules;
   - one extra line for this kind of question;
   - the earlier conversation, for a follow-up;
   - the rewritten question;
   - the six passages, each labelled with where it is from.

   It writes a short answer with a number after each claim, pointing to the passage it came from.
5. **The answer is checked and shown** (part 7). Every quote is checked against its passage, and sources are numbered in order. The answer appears with a coloured label for each source. A source the answer cites can move a sprint card to *Ready to verify*.
6. **Everything is logged.** Each answer records:
   - which passages were found, sent and cited;
   - the searches, the rewritten question and the kind;
   - the instruction version and the time taken.

   `npm run eval:trace` prints this for the latest answer.

## Where things live in the code

| What | Where |
|---|---|
| The rules, question reading, memory, answer checking | `server/src/ask.ts` |
| Searching the three places | `server/src/lake/retrieve.ts` |
| Every number you can tune (passages, memory length, score floors) | `shared/src/config.ts` |
| The exam questions | `server/eval/ask-cases.json` |
| Running the exam | `npm run eval:ask` (code in `server/src/eval/`) |

This folder describes the code as of version 0.0.7 (instructions version `ask-v9.2`). When the code changes, these documents should change with it. The exam questions document is generated from the exam file.
