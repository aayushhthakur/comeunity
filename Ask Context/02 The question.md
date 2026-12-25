# 2. The question

Before searching, Ask reads the student's question with a quick, cheap AI model. This takes about half a second and settles three things.

## 1. Is it a follow-up?

The quick AI sees the student's last few questions (see [Short-term memory](05%20Short-term%20memory.md)). A question is a follow-up when it only makes sense with what came before: *"those four"*, *"it"*, *"that exercise"*, *"and if the cost doubles?"*.

A follow-up is **rewritten to stand on its own**. For example:

| Earlier question | Follow-up | Rewritten as |
|---|---|---|
| What is the pocket price? | Why is it usually lower? | Why is the pocket price usually lower than the list price? |
| What is the Ansoff matrix? | Which of those four is the riskiest? | Which of the four Ansoff growth options is the riskiest? |

The writer answers the rewritten question. The student still sees their own words on screen, with a small *"Follow-up to …"* line above.

A question that makes sense on its own is not a follow-up, even on a similar subject. It is answered as if nothing came before.

## 2. What to search for

- **A question about one thing** gets one search: the question itself, or the rewritten version for a follow-up.
- **A question about several things**, such as a comparison or two topics, gets one short search per thing, up to three. Each search keeps the names the student used (companies, frameworks, documents).

- **A question about a business situation** gets four searches, from the closest match to the most general. It is declined only if even the last one finds nothing useful.

| Step | For *"How can I increase profitability of my pickle company?"* |
|---|---|
| 1. The same product or company | pickle company profitability |
| 2. The same kind of business | food business profitability |
| 3. The wider sector | consumer goods company profitability |
| 4. The problem in general | how to increase profitability: revenue side and cost side |

*Why:* no source mentions pickles, so a single search for the exact words found a bed-sheets case and Ask declined.

*Why a comparison is split:* with one search, the thing with the most matching passages takes every slot. When a student compared Anthropic's strategy with the "Outthink" PDF, a long video about Anthropic filled all six slots and the PDF never reached the writer. Splitting the search fixed that.

## 3. What kind of question it is

| Kind | For example |
|---|---|
| Explain | What is price elasticity? |
| How-to | How do I find the bottleneck in a process? |
| Compare | How does the Ansoff matrix compare with choosing adjacencies? |
| Example | Give me an example. |
| Judgement | Should we cut price to win share when entering a market? |
| Case | How can I increase profitability of my pickle company? |

A question that only wants a figure, a calculation, a definition or today's news is never a case, and neither is one about the student's own notes.

The kind adds guidance to the writer's instructions (see [Instructions](01%20Instructions.md)).

## When the quick AI fails

If the quick AI is slow (over 12 seconds) or busy, Ask doesn't wait. It searches with the question exactly as asked, treats it as a new topic and adds no kind line. The student still gets an answer, though a follow-up may then be answered less well.

## The instructions the quick AI gets

The quick AI gets one of two sets of instructions. Questions with no recent questions before them get the shorter set; questions with recent questions before them get the follow-up set. Both are in `server/src/ask.ts`, named `SPLIT` and `SPLIT_FOLLOW_UP`.

**Follow-up set:**

> A student asked a question about MBA study material. Their earlier questions in this conversation are given, with the answers. Write the searches needed to find the passages that answer the new question.
> First decide whether it is a follow-up. It is when it only makes sense with the earlier conversation: it refers back to something ("those four", "it", "that exercise", "and if the cost doubles?"). A question that makes sense on its own is not a follow-up, even on a similar subject.
> For a follow-up, also rewrite the question so it stands on its own, naming what it refers to ("Why is it usually lower?" after a question on the pocket price becomes "Why is the pocket price usually lower than the list price?").
> Every search must make sense on its own: for a follow-up, name what the question refers to, using the terms from the earlier conversation.
> If it asks about one thing, return one search. If it asks about several things, such as a comparison or two topics, return one short search per thing, keeping the names and terms the student used. At most 3.
> Also say what kind of question it is: "explain" (what something is or why), "how-to" (how to do something), "compare" (two or more things together), "example" (asks for an example), "judgement" (whether or when to do something) or "case" (a business situation, the student's own or a company's: why something happened, how to improve it or what to do about it; "How can I increase the profit of my bakery?" and "Why did the airline lose money?" are both "case"). A question that only wants a figure, a calculation, a definition or today's news is never "case", and neither is one about the student's own notes, practice or mistakes ("What did I get wrong in my practice?" is "explain").
> For a "case" question, ignore what was said about the number of searches and return exactly 4, from the closest to the most general, so that a near case is found when there is no exact one:
> 1. the same company or product and its problem ("bakery profit falling");
> 2. the same kind of business ("food business profitability, restaurant or packaged food maker");
> 3. the wider sector ("consumer goods company profitability");
> 4. the problem in general, as a framework ("how to increase profitability: revenue side and cost side"). For a follow-up, the kind of the rewritten question.

## Settings

All in `shared/src/config.ts`, under `ask`:

| Setting | Value | Meaning |
|---|---|---|
| `maxSearches` | 3 | Most searches one question is split into |
| `splitTimeoutMs` | 12 s | How long Ask waits for the quick AI, in milliseconds |
| `maxQuestionChars` | 500 | Longest question a student can ask |
