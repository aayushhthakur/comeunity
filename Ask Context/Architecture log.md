# Architecture log

Every change to how Ask stores, finds and uses material, newest first. Each entry says what it was before, what it is now, why, what the test showed and how to undo it. Add an entry in the same pull request as the change.

Scores and questions that come from someone's own notes are kept out of this repository; only totals are recorded here.

## The shape today

| Step | How it works | Changed by |
|---|---|---|
| 1. Read the file | Text is taken from the page, file or video captions | – |
| 2. Cut into passages | At headings and section labels, then paragraphs, lines and sentences | Change 1 |
| 3. Label | Each passage is embedded with its document title and its headings | Change 2 |
| 4. Embed | NVIDIA's model, plus a small one on this machine as backup | Change 4 (saves as it goes) |
| 5. Store | SQLite: text, both vectors, skill tags, headings, place in the document | Change 2 |
| 6. Search | The question is embedded and compared with every passage | – |
| 7. Choose | The best six, at most three from one document | Change 3 (no repeats) |
| 8. Write | The writer reads the section around each passage | Change 3 |

## 24 December 2026: storage that follows the document's structure

**Status: built, not yet scored on real data.** Stored documents don't change until `npm run recut` is run.

**Why.** A search test on the real library sent the right document for 26 of 27 questions, but everything needed for a full answer for only 20. Every kind of document was cut into blocks of about 800 characters with its line breaks removed, so over 90% of passages after a document's first began mid-sentence, and answers were often split between two passages.

### Change 1: cut at headings first, then recursively

| | Before | Now |
|---|---|---|
| Where a cut falls | Near 800 characters, at a sentence end if one was close | At a heading or section label. A longer section is cut at a paragraph, then a line, a sentence, a space |
| Line breaks | Removed before cutting | Used for cutting |
| Tables | Cut anywhere | Kept whole up to 1,600 characters, if written with `\|` at both ends |
| Overlap | 120 characters, from mid-sentence | Whole sentences, up to 120 characters |
| Scraps | Kept | Joined to a neighbour |

- **Code:** `server/src/lake/chunk.ts`. No new package.
- **Limits:** a video is one block of text, so it is cut at sentences. Most tables from PDFs have lost their shape and are cut as text.

### Change 2: passages know their section

| | Before | Now |
|---|---|---|
| Embedded with | Document title | Document title and the headings above it |
| Stored with | Its order in the document | Also its headings, and where it and its section start and end |

- **Code:** migration `017_chunk_sections.sql`, `ingest.ts`, `passageInput` in `llm.ts`.
- Passages without headings are embedded exactly as before, so existing vectors stay valid.

### Change 3: search small, send big

| | Before | Now |
|---|---|---|
| The writer reads | The matching passage | Its whole section, or up to 1,600 characters around the passage |
| Two matches in one section | Took two of the six places | Take one |
| The passage's label | Place and document | Also its section, so a "dead ends" section reads as one |

- **Code:** `contextOf` in `chunk.ts`, `retrieve.ts`, `pickPassages` and `askPrompt` in `ask.ts` (instructions version `ask-v7`).
- **Cost:** the writer reads more text per question.

### Change 4: embedding saves as it goes

| | Before | Now |
|---|---|---|
| Embedding stored passages again | Nothing saved unless every passage succeeded | Saved every 128 passages; the next run carries on |
| When it fails | Silent | The reason is printed |

- **Code:** `server/src/lake/reembed.ts`.
- Search still uses only one model at a time: the backup model, until every passage has the main model's vector.

### New commands

| Command | What it does |
|---|---|
| `npm run recut` | Saves a copy of the database, then cuts every stored document again. Tags and test questions move to the new passages. Sends nothing out |
| `npm run recut -- <copy.db>` | The same on another file, to try it first |
| `npm run eval:search -- --db <file> --cases <file>` | Tests search alone on a copy of a real database, on this machine |

**After a recut,** changed passages need new vectors from NVIDIA. The app starts that by itself whenever it runs with a key.

**To undo:** close the app, put back the copy that `recut` saved and go back to the earlier version of the code.

### Scores

| Step | Facts sent | Comparison questions | Characters sent per question |
|---|---|---|---|
| Before | to be measured | to be measured | to be measured |
| Change 1 | to be measured | to be measured | to be measured |
| Change 2 | to be measured | to be measured | to be measured |
| Change 3 | to be measured | to be measured | to be measured |
| Higher limit per document | to be measured | to be measured | to be measured |

### Known gaps

- Videos lose their timestamps and caption language when saved.
- PDFs lose page numbers, and uploads lose Word headings and slide numbers.
- Words and meaning are not searched together.
