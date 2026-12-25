# 3. Retrieved facts

The writing AI only knows what it is handed. This part decides which passages it is handed.

## The three places Ask looks

| Place | On screen | What it holds |
|---|---|---|
| Core curriculum | grey label | The 25 consulting study notes (AI-drafted for the demo), plus, in your app's own data only, the case-interviewer skill: 178 casebook cases, 6 original practice cases and 10 guidance documents, all marked for admin review |
| Your professor | teal label | The professor's course material: lectures, PDFs, slides they upload |
| Your notes | amber label | What the student saved themselves: articles and videos from the browser extension, and uploaded files |

Every document is cut into passages of a few sentences each, by section if it has headings. Ask searches passages, not whole documents. For a document with headings, the writer reads the section around each passage found. [Architecture log](Architecture%20log.md) records how this has changed.

## How a passage is found: meaning, not just words

Each passage has a **fingerprint of its meaning**: a list of numbers that places it on a map of meanings. A question gets a fingerprint too. Passages whose fingerprints sit close to the question's are the best matches, even when they use different words. "How do I price a new product?" finds a passage about "setting the floor and the ceiling".

- **The main fingerprint model** is NVIDIA's `nemotron-3.5-embed-1b`, an online service.
- **Each fingerprint includes the document's title, and the passage's section if it has one**, so a question naming a document ("Outthink") finds it even when no passage repeats the name. Renaming a document redoes its fingerprints.
- **The backup model** runs on your laptop: `bge-small`, 34 MB, which never sends anything out. If NVIDIA is down or slow (over 5 seconds), Ask uses it instead. Every passage carries both fingerprints, so the switch is instant.
- **The last resort** is matching shared words, used only if neither fingerprint is available.

One model scores the whole search; scores from two models are never mixed.

**Passages NVIDIA refuses.** NVIDIA's content screening wrongly refuses a few harmless passages (4 of the 2,538 in your data: case figures on tariffs, fees and travel speeds). Such a passage is marked as refused and left out of NVIDIA searches. Without that mark, one refused passage would switch every question to the backup model. It keeps its backup fingerprint, so it is still found when the backup search is in use.

## Keeping out weak matches

A passage that scores below a floor is dropped, so an off-topic question gets no answer rather than a made-up one.

| Model | Floor | How it was set |
|---|---|---|
| NVIDIA | 0.2 | On the demo material, passages on the topic scored 0.27 and up; unrelated ones scored under 0.07 |
| Laptop backup | 0.6 | The right passages scored 0.61–0.84; the best match for an off-topic question scored 0.43–0.60 |

## Choosing the six passages

1. Each search (see [The question](02%20The%20question.md)) brings back its 18 best candidates.
2. The six slots are filled in turns: the best remaining passage from search one, then from search two, and so on.
3. **No document gives more than three of the six.** Before this, a 56-passage video could take all six slots.
4. The same passage is never sent twice.

The writer sees each passage labelled with its place and its document's title, for example: *(professor's course material, from "Lecture 6: Setting a price")*.

## Settings

All in `shared/src/config.ts`, under `ask` and `llm`:

| Setting | Value | Meaning |
|---|---|---|
| `ask.passages` | 6 | Passages sent to the writer |
| `ask.candidatesPerSlot` | 3 | Each search brings back 6 × 3 = 18 candidates |
| `ask.maxPerSource` | 3 | Most passages from one document |
| `ask.contextChars` | 1600 | Most text sent for one passage: its section, or the part around it |
| `ask.minScore` | 0.2 | Floor for the NVIDIA model |
| `ask.backupMinScore` | 0.6 | Floor for the laptop backup model |
| `llm.queryEmbedTimeoutMs` | 5000 | How long a question waits for NVIDIA before using the backup, in milliseconds |

## Known gaps

- **Search by meaning and words together.** A passage that shares the exact key term but sits a little further away in meaning can still be missed. Two exam questions fail today because the right passage was never found: due diligence red flags, and cutting price to enter a market. Combining word matching with meaning matching is the planned next improvement to this part.

## For a question about a business situation

- Four searches instead of one, and eight passages instead of six, at most two from one document.
- The first passage from a casebook case brings the case's question, its answer and its lessons with it, up to 1,800 characters. The writer then sees what the case teaches, not only the page of numbers that matched.
- A case is labelled with its type and industry, so the writer can tell how close it is.
- The interviewer guides are left out, because they are about running a mock interview.

The code is in `server/src/lake/cases.ts` and `withEssence` in `server/src/ask.ts`.
