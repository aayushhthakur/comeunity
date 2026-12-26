# 7. Output format

This part covers what the writing AI hands back, how Ask checks it, and how it appears on screen.

## What the AI returns

A small structured reply, never free text:

- **answer:** 3 to 6 sentences, each claim followed by the number of the passage it came from, like `[2]`;
- **citations:** for each passage used, one short sentence copied exactly from it.

If the reply isn't in this shape, Ask asks once more (`ask.writerAttempts`, 2 tries in all). Before that, it repairs a common slip: quote marks the AI forgot to escape, as in a passage mentioning "Skunkworks".

## How Ask checks it

1. **Every source number must point to a passage that was sent.** Anything else is dropped.
2. **Every quote must appear word for word in its passage.** If it doesn't, the passage's first sentence is shown instead. A student never sees a quote the source doesn't contain.
3. **Sources are renumbered** in the order the answer uses them, one number per document, so two passages from the same note both show as `[1]`.
4. **An answer that cites nothing doesn't count.** Ask asks once more, then says it doesn't have enough material.
5. **A figure or formula must come from somewhere.** If the answer holds one that isn't in the passages, the question or, for a follow-up, the earlier turns, a second quick AI call looks for where it came from. The code then looks for it too, because the AI often misses what is there. If neither finds it, Ask writes the answer again without it. If the new answer still borrows a method, Ask says it doesn't have enough material. If it only holds a figure from nowhere, that sentence is removed.

## When the AI can't write an answer

| Situation | What the student gets |
|---|---|
| No AI available, or the AI fails twice | A **quoted answer**: the sentences from the passages that best match the question, one per source, marked *"This answer is quoted from the sources, not written."* |
| Nothing in the material covers the question | *"I don't have enough material to answer that. Nothing in the core curriculum, your professor's material or your own notes covers it yet. Try other words, or capture something on it."* No card moves. |

## How it appears on screen

- The question, with *"Follow-up to …"* above it when it was read as one.
- The answer, with each `[n]` turned into a coloured label naming the source's place: **Core curriculum** (grey), the professor's name (teal), **Your notes** (amber).
- Under it, each source: its title, a link to the original if it has one, the professor's description of the material, the quoted sentence, and **Read the passage this came from**.
- For a business situation, an offer: *"I have a similar case in my library: … Would you like to explore it?"* **Explore the case** opens it in place, from the problem and the facts to how it was solved. Notes meant for the interviewer are left out. A case's raw passage isn't shown under the sources, because it can hold those notes.
- If the student turned on **General ideas**, a separate dashed box, *"General ideas, not from your library"*: up to 4 things to think about, with no source numbers. They are asked for after the answer is finished, so they can't change it, and any idea with a formula, or a figure in neither the question nor the answer, is dropped, and so is one that mentions the library. A question about what something means, or for an example, gets none. The button is off at first and goes off again with a new topic. When the material doesn't answer, there are no general ideas either.
- Which sprint cards moved to *Ready to verify* because of the sources cited. Only passing a test in the Arena moves a card to *Done*.
- **Liked this answer?** and **Not helpful**. The rating is saved for the admin to read, without the student's name, and changes nothing in Ask.
- A **Remove** button to take the answer out of the history.

## Settings

| Setting | Value | Meaning |
|---|---|---|
| `ask.maxSentences` | 6 | Longest answer the writer is asked for |
| `ask.writerAttempts` | 2 | Tries before falling back to the quoted answer |
| `ask.quoteChars` | 220 | Longest quote shown under an answer |
| `ask.offlineCitations` | 3 | Sources used in a quoted answer |
| `ask.historyLimit` | 20 | Past answers listed on the Ask screen |
