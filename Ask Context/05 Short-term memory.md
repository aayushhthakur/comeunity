# 5. Short-term memory

**Status: built in version 0.0.4.**

Short-term memory lets a student ask a follow-up like *"Which of those four is the riskiest?"* and get an answer about the Ansoff matrix, not something random.

## What Ask remembers

- The student's **last 3 questions** that got an answer, from the **past 30 minutes**.
- For each one, the question and its answer, shortened to 600 characters and without the source numbers.
- A question that got no answer is left out.

## How it is used

1. The quick AI reads the new question together with the remembered ones and decides whether it is a follow-up (see [The question](02%20The%20question.md)).
2. **If it is a follow-up:**
   - it is rewritten to stand on its own, and searched for that way;
   - the writer gets the earlier conversation, so it knows what "those four" means. It is told to use the conversation only to understand the question; every claim must still come from a passage.
3. **If it is not a follow-up**, the remembered questions are ignored completely, so an unrelated earlier question can't confuse a new one.

## What the student sees and controls

- An answer read as a follow-up shows **"Follow-up to '…'"** above it.
- **Start a new topic**, a tick box next to the Ask button, asks the next question without any earlier ones. It unticks itself after that question.
- **Removing** a past answer also removes it from what Ask remembers.
- A line under the box explains: *Ask remembers your last few questions from the past half hour.*

## What it did on the exam

Six follow-up questions, run on the real AI:

| | Without memory | With memory |
|---|---|---|
| Passed | 2 of 6 | 5 of 6 (on two runs) |
| Right material found | 67% | 100% |

Without memory, "Which of those four is the riskiest?" was answered about ways to enter a market. "Give me an example" and "Why is it usually lower?" got no answer at all.

To see the difference yourself, run the exam with memory switched off: `npm run eval:ask -- --no-memory`.

## Settings

All in `shared/src/config.ts`, under `ask`:

| Setting | Value | Meaning |
|---|---|---|
| `memoryTurns` | 3 | How many earlier questions are remembered |
| `memoryMinutes` | 30 | How far back, in minutes |
| `memoryAnswerChars` | 600 | Longest piece of each earlier answer that is remembered |

## What is logged

Each answer's log keeps which earlier questions were used and the rewritten question. `npm run eval:trace` shows both.
