# Architecture log

Every change to how Ask stores, finds and uses material, newest first. Each entry says what it was before, what it is now, why, what the test showed and how to undo it. Add an entry in the same pull request as the change.

Scores and questions that come from someone's own notes are kept out of this repository; only totals are recorded here.

## The shape today

| Step | How it works | Last changed |
|---|---|---|
| 0. Approve | A document added to the core curriculum waits, unseen by Ask, until the admin approves it | 28 Dec 2026 |
| 1. Read the file | Text is taken from the page, file or video captions | – |
| 2. Cut into passages | Documents with headings: by section. Everything else: even blocks of about 800 characters | 24 Dec 2026, change 1 |
| 3. Label | Each passage is embedded with its document title, and its section if it has one | 24 Dec 2026, change 2 |
| 4. Embed | NVIDIA's model, plus a small one on this machine as backup | 24 Dec 2026, change 4 |
| 5. Store | SQLite: text, both vectors, skill tags, section, place in the document | 24 Dec 2026, change 2 |
| 6. Search | The question is embedded and compared with every passage of the core curriculum, the professors the student subscribes to and their own notes. A library copy of a material already searched is skipped. A business situation is searched for in four widening steps | 28 Dec 2026 |
| 7. Choose | The best six, at most three from one document, no section twice. Eight and two for a business situation | 25 Dec 2026 |
| 8. Write | The writer reads the section around each passage that has one, and what a case teaches | 25 Dec 2026 |

## 28 December 2026: the user chooses which libraries a question may use

**Why.** The person asking should control where an answer comes from. AI only brings together what is already in the chosen libraries.

| | Before | Now |
|---|---|---|
| Where Ask looks | Always all three libraries | The ones switched on beside the question: core curriculum, experts you subscribe to, your notes. At least one stays on |
| Nothing found | "I don't have enough material" | The same, and it names the libraries the question was limited to |
| Similar case | From the core curriculum | The same, and none is offered when the core curriculum is off |
| Follow-ups | The writer sees the last answers | An earlier answer that used a library now switched off is left out, so it can't bring that library back in |

**With fewer libraries on, there is less to find,** so four rules apply only then (`ask-v13`, `ask-v14`):

| Rule | Why |
|---|---|
| The minimum match score is 0.1 lower | A note that half answered a question fell just under it |
| Up to two places go to passages that hold a word of the question no better match has | That note then ranked 10th, and only six passages are sent |
| An answer without a source number in it is not accepted | One came from general knowledge, with a source listed beside it |
| When a word of the question is in none of the passages, the AI must copy the words that answer it and the code looks for them. If they aren't there, Ask says it has nothing. One extra AI call, only then, and not for a business situation | The writer put every source number at the end of a general-knowledge answer, which got past the rule above |

Two rules apply whichever libraries are on: an earlier answer is left out if its writer was sent a passage from a library that is now off, cited or not; and on a business situation the writer is told, beside the question, that a business described in the user's own notes is not theirs.

**Also changed: embedding stops when NVIDIA says "too many requests".** The background job that sends passages without vectors used to answer a refusal by sending them one at a time, up to 16 more requests every 10 minutes, all on the key that Ask needs. It now waits for its next run. It is not known whether this caused the refusals of 28 and 29 December.

- **Where the limit is enforced:** in the search itself. A passage from a library that is off never reaches the AI model.
- **An expert's material copied to your library** counts as your notes, so it is still used when experts are off.
- **The choice stays** on that device until it is changed. Each past answer shows what it was limited to.
- **General ideas** are not a library and keep their own button.
- **Names on screen:** the app says User and Expert, while the code, routes and tables keep `student` and `professor`.
- **Database:** migration `024_ask_libraries.sql`, one new column on `asks`.
- **Undo:** remove the "Look in" buttons from `web/src/pages/Ask.tsx`. Without a choice, Ask uses all three.
- **Code:** `LIBRARIES`, `nothingIn` and `recentTurns` in `ask.ts`, `routes/ask.ts`.

## 28 December 2026: Ask answers directly when asked what happened or what to recommend

**Why.** Twenty questions were run again on the real library with `ask-v11`: 13 of 20 answers were good, against 12 and 10 in two runs of `ask-v9.4`, and nothing was wrongly refused (2 and 3 before). Marked by Claude, knowing the version, so the rise in good answers could be chance. Two of the weaker ones were coached when they needed an answer: why a company's board failed to act, and "what would you recommend?".

| | Before | Now |
|---|---|---|
| "Why didn't the board stop it?" | Coached: things to look at | The code sorts it as an explanation when it asks why, names people in charge and has no word about results. It opens with the reason |
| "What would you recommend?" | A diagnosis first | The recommendation first. For another business than the case's, a step that shows where the problem is, then what to do about it |
| "It charges more than its rival. Why does it make less money?" | Costs and revenue, possible reasons, then the similar case | The same |

**Tested with the writing model on demo and invented material only.** The board question opened with the reason 4 of 4 times (0 before), and a recommendation came first 12 of 12. The pricing question kept its shape 4 of 4. The rule sorted 18 of 20 new questions about decisions correctly (14 without it) and moved none of 24 about results. Demo exam: 47 of 62, nothing wrongly declined, all 7 that should be declined were.

- **Tried and dropped:** telling the sorting model the difference in words. It then treated questions about falling profit as explanations too, and the similar case was no longer offered.
- **Also fixed:** advice to "switch back" to something the student never said they changed. The code takes the "back" out, except in what is said about the case. A reply that writes a field's name twice can now be read; it had led to an unrelated quote as the answer.
- **Limit:** a recommendation can be thin when the student gives few facts, and the fix is often said again further down.
- **Limit:** "losing money" is still sometimes called a fall in profit.
- **Limit:** the rule goes by English words. "The head of the hospital" isn't on its list.
- **Undo:** remove the `asksWhatHappened` line in `searchesFor`, and `ADVICE_FIRST` from `askPrompt`.
- **Code:** `asksWhatHappened`, `asksAdvice`, `withoutUndoing` in `ask.ts` (instructions `ask-v12`), `extractJSON` in `llm.ts`.

## 28 December 2026: professors create their own account

**Why.** Only the admin could add a professor, and nothing checked their email or said what they teach.

| | Before | Now |
|---|---|---|
| Creating the account | The admin types the details and passes on a password | The professor does it from the home page. The admin's form still works |
| Checking the email | Not done | A 6-digit code is emailed. The account exists only once it is entered |
| Subject expertise | Not stored | At least one area, picked from the skills or written in. Students see it in the list of professors |

- **Ask is unchanged:** expertise is only shown. Search and answers don't use it.
- **Limit:** the code proves someone can read the inbox, not that they are a professor. Any address is accepted.
- **Limit:** with no email account in `.env` (`SMTP_*`), the code is printed in the server's terminal, so nothing is checked.
- **Safety:** a code works for 15 minutes and 5 tries, one address gets at most 5 an hour, and only hashes of the code and password are stored.
- **New dependency:** `nodemailer`, which sends the email.
- **Database:** migration `023_professor_sign_up.sql`, three new tables and `accounts.email_verified_at`.
- **Undo:** remove the `/professor/…` routes from `routes/auth.ts` and `ProfessorSignUp` from `web/src/pages/SignIn.tsx`. Accounts already made keep working.
- **Code:** `professorSignUp.ts`, `mail.ts`, `web/src/pages/ProfessorSignUp.tsx`.

## 28 December 2026: Ask uses only the professors a student subscribes to

| | Before | Now |
|---|---|---|
| Professor material in an answer | From every professor | Only from professors the student subscribes to |
| A copy in the student's library | Skipped while the original exists | Skipped only while the student is subscribed. After unsubscribing, Ask answers from the copy, as their own notes |
| Nothing found | "your professor's material" | Suggests subscribing to a professor who teaches it |

- **Subscribe to all:** one button on the Professors tab subscribes to every professor there is at that moment. One who joins later has to be subscribed to separately.
- **Limit:** a student who subscribes to nobody gets answers from the core curriculum and their own notes only. That includes every student who signed up before this, until they subscribe.
- **Limit:** past answers keep what they cited. The Arena, hidden for now, still tests on every professor.
- **The demo student** is seeded subscribed to the demo professor, so the demo exam reads the same material as before. A database seeded earlier needs that subscription made by hand.
- **Undo:** remove `subscribedOnly` from the two calls in `ask.ts` and `routes/student.ts`.
- **Code:** `subscribedOnly` in `lake/retrieve.ts`, `lake/copy.ts`.

## 28 December 2026: students subscribe to professors and add their materials

**Why.** A professor's material reached students only through answers. Students can now find professors, read what they share and keep it.

| | Before | Now |
|---|---|---|
| Finding a professor | Not possible | A **Professors** tab lists every professor, with how much they shared and on which skills |
| Reading a professor's material | Never listed to students | A student who subscribes can list it and read its full text |
| Keeping it | Not possible | **Add to library** stores a copy in the student's own library. It shows in their feed with its summary, like a capture |
| Search | The professor's passages and the student's own | The same, but a copy is skipped while the original can be read, so one text doesn't fill two places in an answer and the professor stays named |

- **Nothing is sent out to add a copy:** the passages, fingerprints and tags are copied as stored. The feed's summary is written by the AI service as for any capture, once per material: the next student who adds it gets the one already written, if it is ready.
- **What stays:** a copy survives unsubscribing, and the professor removing the original. Ask then answers from the copy, as the student's own notes.
- **Limit:** only the text of a file is kept, so a student reads text, not the slides. The original opens only if the professor set a link.
- **Limit:** a title, note or link the professor changes later doesn't reach copies already added.
- **Limit:** a text of 700 words or fewer has no summary (`feed.summarySkipWords`): the feed opens with its own first lines.
- **Database:** migration `021_professor_subscriptions.sql`, two new tables.
- **Undo:** remove the Professors tab from `web/src/App.tsx` and `/api/professors` from `app.ts`. Copies already added stay in libraries.
- **Code:** `routes/professors.ts`, `lake/copy.ts`, `web/src/pages/Professors.tsx`.

## 28 December 2026: new documents wait for approval, with a record of where they came from

**Why.** Imported documents were marked "needs review", but Ask used them at once, and the admin page could only review the primers. Nothing said where a document came from or why it may be used.

| | Before | Now |
|---|---|---|
| A new document | In Ask's search as soon as it is imported | In a waiting area. No search, case offer or case page reads it |
| When it is cut, tagged and embedded | On import | On approval, so nothing in a document is sent out before a person has read it |
| Where it came from | Not kept | Author, permission (own work, given by the owner, or an open licence), a note, a link and a date to check it again |
| Reviewing it | Primers only | **Admin → Documents** lists every document but the primers: read, record, approve, reject, send back |

- **Approving needs the author and the permission,** and for anything but your own work, the licence or who agreed.
- **Documents already stored stay in use** and are listed as "In use, not reviewed". Rejecting one, or sending it back, takes it out of Ask at once.
- **Many at once:** a source record can be saved on every ticked document, such as one casebook. Approval is one at a time on purpose.
- **Also new:** **Admin → Students** lists every student account with counts, not what they saved or asked.
- **Tested** on a sample library made by the earlier version and then opened by this one: all 228 of its documents stayed in use. Not run on the real library, or with NVIDIA's model.
- **Limit:** a passed review date is only shown under "Check again". The document stays in use.
- **Limit:** nothing checks for duplicates, personal details or unsupported figures yet.
- **Limit:** a new version of a document doesn't replace the old one: the import skips a title it already has.
- **Database:** migration `022_source_records.sql`, six new columns on `sources`.
- **Undo:** in `lake/import.ts`, drop `held: true`, and approve what is waiting first. The columns can stay.
- **Code:** `lake/record.ts` (`IN_USE`), `releaseSource` in `lake/ingest.ts`, `routes/documents.ts`, `web/src/pages/Documents.tsx`.

## 26 December 2026: asking for more profit isn't read as a fall in profit

**Why.** Asked how to increase a pickle company's profit, Ask answered about "your profit decline". The closest cases are mostly about a fall, and the writer passed that on to the student.

| | Before | Now |
|---|---|---|
| The student asks how to increase, improve or grow something, and says nothing went wrong | The writer decides what the situation is | The code tells the writer that nothing was said to have fallen, and to write about what could raise it |
| The student says it fell, is stuck or is losing money | Treated as a fall | The same |

**Tested with the writing model on demo material and invented cases,** three questions, 4 times each: the student was told that something of theirs fell in 10 of 12 answers before and 0 of 12 after. A question about a real fall was still treated as one, 4 of 4.

**Demo exam: 51, 48 and 47 of 62,** about the same as before, with nothing wrongly declined. The last run is on the final wording. No exam question asks how to do better, so the exam doesn't test this change.

- **Also fixed:** if the call that sorts the question fails, it is now tried once more. In one test it timed out, the question wasn't seen as a business situation, and a case's facts were given as the student's own. If it fails twice, the code treats a question about "my", "our" or a client's business as a business situation, by its words, and also searches for how to increase profitability in general. Telling the writer to keep the facts apart wasn't enough: 4 of 4 answers still mixed them. With the sorting made to fail, 8 of 8 answers now keep them apart and none is refused. The second try can add up to 12 seconds when the AI service is slow.
- **Limit:** when sorting fails, Ask can say it has no close case and still cite one for an idea.
- **Limit:** it goes by a list of English words. In another language, or with a word not on the list, Ask behaves as before or may miss that something went wrong.
- **Undo:** remove `ONLY_MORE` from `askPrompt` in `ask.ts`.
- **Code:** `onlyWantsMore` in `ask.ts` (instructions `ask-v11`).

## 26 December 2026: students can rate an answer

Each answer has **Liked this answer?** and **Not helpful**. The second can take one reason: something is wrong, didn't answer my question, too general, or the case didn't fit.

- **A rating changes nothing in Ask.** It is saved with the answer, so its sources, case, kind of question and version are known. A like means the answer helped, not that it is right.
- **The admin page has an "Ask ratings" tab:** counts by version and kind of question, then the answers, unhelpful ones first. A percentage appears only after 20 ratings.
- **Privacy:** the admin sees the question and answer, not the student's name. The student is told so. Taking a rating back, or removing the answer, deletes it.
- **Case quotes:** the file's labels, such as "OPENING (read verbatim)", no longer show in a quote, in past answers too.
- **Also fixed:** the admin page's "Reset to demo state" button, `npm run demo:reset` and `npm run seed:reset` would have deleted a real library. They now refuse once the core curriculum holds anything but the starter primers.
- **Database:** migration `020_ask_ratings.sql`, a new table.
- **Undo:** remove `RateAnswer` from `web/src/pages/Ask.tsx`. The table can stay.
- **Code:** `routes/ask.ts`, `routes/admin.ts`, `caseQuote` in `lake/cases.ts`, `web/src/pages/AskRatings.tsx`.

## 26 December 2026: the same question gets the same similar case

**Why.** Asked the same pickle question three times, Ask offered a biscuit maker, a cinema chain and a grocery store. It words its own searches a little differently each time, and passages about profit in general look alike whatever the business.

| | Before | Now |
|---|---|---|
| Who picks the similar case | The writer, from whatever the searches found | The code: the case whose name, type and industry are closest to the question and to the search for the same kind of business |
| When no case is close | Up to the writer | None is offered below a score of 0.66 (`ask.caseMinScore`) |
| What the writer is told | Every case found is a case | Only the picked one is a close case, and it comes first. Others may give ideas, but aren't called close |
| Wording of the searches | Could vary each time | Asked for at temperature 0, so it varies less |

**Tested on this machine, sending nothing out:** 36 wordings of business questions against the 184 real cases. A close case came first in 9 of 10 pickle wordings, against 1 of 10 when judged by passages. All 12 other real-library wordings with a matching case got a close one.

**Tested with the writing model, on demo material plus three invented cases:** five business questions, 4 times each, got the same case every time. Two with no close case were offered none. The demo exam scored 47 and 49 of 62, about the same as before. In 4 of the 20 answers the writer gave the case's facts to the student ("since your sales are steady"). Forbidding it in the instructions didn't help (4 of 20 again), so the code now cuts such a clause when the student said nothing of the kind.

- **When no case is close,** the code adds "I don't have a case close to this in my library."
- **Temperature 0 isn't enough by itself:** the searches still vary a little. The case stays the same because the choice tolerates it.
- **Limit:** only facts about something being steady or flat are cut. "Since your costs are rising" would get through.
- **Also fixed:** the check once accepted a quote about dividing by churn as proof of dividing by the required return, and a made-up valuation got through. The code now compares what is divided by what.
- **Limit:** with no gym or courier case in the real library, a gym question can be offered a jewellery shop and a courier a steel maker. The answer says it has no case on the student's business. A higher cut-off would lose pickle.
- **Also fixed:** "divided by churn" now counts as given when a passage "divides … by churn", which had wrongly refused a churn question. "Five times" now counts as a figure.
- **Limit:** the gap between close and wrong is thin. The lowest close case scored 0.666 and the best wrong one 0.652, apart from one restaurant question that would get the biscuit maker at 0.679.
- **Limit:** it uses the small model on this machine even when NVIDIA's is back, because 0.66 means nothing for another model. Without it, the writer chooses as before.
- **Undo:** pass `undefined` as `near` in `ask.ts`.
- **Code:** `closestCase` in `lake/cases.ts`, `withEssence` in `ask.ts` (instructions `ask-v10`).

## 26 December 2026: a rewritten answer is refused only for a real borrowing

**Why.** In one demo exam run, a market-sizing answer was refused because it said to "multiply" factors its passage lists. The check objected twice in a row, both times wrongly.

| | Before | Now |
|---|---|---|
| The check objects to the rewritten answer too | The answer is refused | A method nothing Ask was given names, such as "perpetuity" or "divided by": refused. A figure from nowhere: only its sentence is removed. Neither: shown |

**Demo exam on `ask-v9.6`: 50 and 48 of 62**, about the same as before (47, 49 and 44 on `ask-v9.5`). Nothing was wrongly declined. Four test questions were asked 6 times each: the two that should be answered always were, and the two that should be declined always were.

- **Not gone:** outside the exam, one churn question was still wrongly refused 1 time in 5, on this version and the next. The entry above fixes the cause.
- **Limit:** a borrowed step in plain words, with no new figure, is now shown after one rewrite.
- **Examples aren't cut,** because the rest leans on the figures: one with a figure from nowhere is refused.
- **Limit:** a correct figure the writer worked out itself can be removed too, so an answer may lose its worked example.
- **Undo:** in `ask.ts`, set `declined` to true in place of the call to `withoutBorrowed`.
- **Code:** `withoutBorrowed` and `newTo` in `ask.ts` (instructions `ask-v9.6`).

## 26 December 2026: a button for general ideas

| | Before | Now |
|---|---|---|
| Ideas from outside the three libraries | Not allowed, though some answers credited them to a source | Only when the student turns on **General ideas**, in a box of their own with no source numbers |
| AI calls for one answer | – | One more when the button is on |

- **The library answer can't change.** The ideas are asked for after it is finished, in a separate call that gets the question and the answer, not the passages.
- **No formulas or new figures.** The code drops any idea that holds a formula, or a figure in neither the question nor the answer.
- **Not for every question.** A question about what something means, or for an example, gets none.
- **The boundary stays.** If the material doesn't answer the question, Ask still declines, with the button on or off.
- **Database:** migration `019_ask_ideas.sql` stores the ideas beside the answer, so they show in the history.
- **Tested on demo questions:** a declined question never got ideas. Of 71 ideas, 6 clashed with the question or the answer. The instructions were tightened after that test. The ideas add about 2 seconds, 9 at worst.
- **Limit:** follow-ups don't see earlier general ideas, so "tell me more about the second idea" won't work.
- **Limit:** an idea that names a company or states a fact in words is only discouraged by the instructions. The code can't spot it.
- **Undo:** remove the button from `web/src/pages/Ask.tsx`. The column can stay.
- **Code:** `generalIdeas` in `ask.ts`, `routes/ask.ts`, `web/src/pages/Ask.tsx`.

## 26 December 2026: the made-up answer check stops refusing good answers

**Why.** On 20 questions put to the real library twice, the check wrongly refused 5 of the 34 answers Ask should have given. It objected 12 times: 10 were wrong, 2 debatable. Each time, the method it was asked about was already in the sources. The demo exam had shown no wrong refusals.

| | Before | Now |
|---|---|---|
| When an answer is checked | It holds any method word, such as "minus", or a new figure | It holds a method word or figure that nothing Ask was given contains |
| What counts as given | The passages and the question | Also the titles and, for a follow-up, the earlier turns |
| What the check looks for | Any outside method, formula, rule or fact | Methods, formulas and figures only |
| Who decides | The AI alone | The AI must quote where each one is stated, and the code looks for it too. It counts as outside only when neither finds it |

**Demo exam on `ask-v9.5`: 47 and 49 of 62**, against 45 and 48. That is within the normal swing. Nothing was wrongly declined. Of the 7 questions it should decline, 6 and 7 were declined. The one miss used no outside method. The valuation and doubling-time questions were declined 4 times out of 4 each.

- **Replayed on the saved real answers:** none of the 12 objections would happen now. The questions themselves haven't been asked again.
- **Limit:** the AI still objects wrongly about half the time or more, and two wrong objections in a row would refuse a good answer. That didn't happen in 124 demo answers, and only 9 checks were made.
- **Limit:** a borrowed formula passes unchecked if its signal word is also in the passages and it brings no new figure. A general idea credited to the wrong source isn't checked, as before.
- **Undo:** go back to the code before this change. Nothing stored has changed.
- **Code:** `needsCheck`, `fromOutside` and `statedIn` in `ask.ts` (instructions `ask-v9.5`).

## 26 December 2026: the app is private to this machine, and library copies stay out of git

| | Before | Now |
|---|---|---|
| Who can reach the API (port 4100) | Any device on the same network | Only this machine |
| Name of the copy that `npm run recut` saves | `comeunity.db.before-recut-<time>`, which git didn't ignore | `comeunity-before-recut-<time>.db`, which it does. Copies with the old name are ignored too |

How Ask stores, finds and uses material hasn't changed.

- **Limit:** a phone or another computer can't use the app until it is hosted somewhere.
- **Undo:** remove `host` from `server` in `shared/src/config.ts` and from `listen` in `server/src/index.ts`.

## 25 December 2026: a writing model that works, and a check on borrowed formulas

| | Before | Now |
|---|---|---|
| Model that writes answers and articles | `nemotron-3.5-bolt-e4b`, which stopped replying | `nemotron-3.5-super-vl-120b-a12b`, with thinking out loud switched off |
| Model that tags uploads | `nemotron-3-ultra-550b-a55b`, not available to this account | The same `super-vl-120b` |
| An answer with a figure or formula from nowhere | Shown, with a source's number on it | Checked by a second call, written again without it, or declined |
| `npm run recut` | Cut every document again | Leaves the interviewer guides as they are, so their text isn't sent out again |

**Demo exam on `ask-v9.4`: 45 and 48 of 62.** All 7 questions it should decline were declined in both runs, for the first time, and nothing was wrongly declined. Of 66 answers to core, case and comparison questions, 8 were checked and 3 written again. Two of those three were false alarms and one was debatable, and all three answers were still good. The rest of the scores are within the normal swing. An answer takes just under 6 seconds on average, 17 at worst.

- **Undo the model change:** name another model in `.env` (`NVIDIA_CHAT_MODEL`, `NVIDIA_FAST_CHAT_MODEL`).
- **Cost:** a checked answer takes one more call, and up to two more if it is written again.
- **Limit:** a borrowed idea with no figure and no word like "formula" isn't checked.
- **Code:** `llm.ts`, `needsCheck` and `fromOutside` in `ask.ts`, `lake/recut.ts`.

## 25 December 2026: the first version is Feed, Ask and Library

Students see only those three tabs. The other screens are hidden behind one setting, `features.practice` in `shared/src/config.ts`, and nothing was deleted. Ask's answers no longer mention sprint cards, though cards still move in the background. See the main `README.md`.

## 25 December 2026: Ask coaches a business situation, and looks wider before it declines

**Status: built; being tested on a copy of the real library.**

**Why.** In a smoke test, *"How can I increase profitability of my pickle company?"* was declined, because Ask searched once for the exact words and its rules forbid answering from related material. A question about Otis got the case's numbers back instead of a way to think.

| | Before | Now, for a question about a business situation |
|---|---|---|
| Searches | One, or one per thing compared | Four: the product, the kind of business, the sector, the problem in general |
| Passages sent | 6, at most 3 per document | 8, at most 2 per document |
| What the writer sees of a case | The passage that matched | Also the case's question, answer and lessons |
| Declines when | The passages don't answer exactly | Not even the general problem is covered |
| The answer | The cause and its numbers | How to think about it, what the closest case teaches, what to check first |
| After the answer | Sources only | An offer to open the closest case, solution included. Ask is for help; practising gets its own tab |

- **Database:** migration `018_ask_case.sql` stores which case an answer offers.
- **Code:** `server/src/lake/cases.ts` (new), `ask.ts` (instructions `ask-v9.4`), `routes/ask.ts`, `web/src/pages/Ask.tsx`.
- **Cost:** a longer prompt, so more to read for the writing model on these questions.
- **All kinds of question:** an answer that cites nothing is asked for once more, then declined. Before, loosely matching sentences were quoted in its place.
- **Limit:** only casebook and practice cases can be opened. They are recognised by their titles.

**Demo exam, 62 questions**, with a stand-in writing model (`nemotron-3.5-super-vl-120b-a12b`), because the usual one was not replying. These scores don't compare with earlier runs.

| Version | Run 1 | Run 2 |
|---|---|---|
| `ask-v7` | 45 | 47 |
| `ask-v8.1` | 46 | 47 |
| `ask-v8.2` | 49 | 46 |
| `ask-v8.3` | 45 | 49 |
| `ask-v9` | 47 | – |
| `ask-v9.2` | 44 | 46 |

`ask-v9.2` also made up a case in one answer. `ask-v9.3` stops that in code and hasn't been through the exam yet.

The same version moves by up to four between runs, so no version is clearly ahead. The demo material has no casebook cases, so it can't show what `ask-v9` adds. **Known gap:** the writer sometimes answers from its own knowledge and names a source that doesn't say it. Between one and three of the seven questions that should be declined were answered in every run, which is the main thing to fix.

## Paused: moving Ask's search to NVIDIA's embedding model

**Status on 24 December 2026: waiting on NVIDIA.** Ask keeps working with the backup model on this machine.

| Step | State |
|---|---|
| Store course notes by section | Built, in a pull request; stored documents not cut again yet |
| Give every passage NVIDIA's vector, on a copy of the library | Blocked: 0 of 3,867 done. NVIDIA's service answered `DEGRADED function cannot be invoked` six times out of six |
| Compare NVIDIA's model with the backup on the 45 real questions | Waiting for the step above |
| Choose the model, then cut and embed the live library | Waiting for the comparison |

**To pick it up again:** run the embedding on the copy, then the comparison. NVIDIA has to find clearly more answers to be worth depending on a service that can go down.

## 24 December 2026: course notes are stored by section

**Status: built and tested on a copy of the real library.** Stored documents don't change until `npm run recut` is run.

**Why.** Every kind of document was cut into blocks of about 800 characters with its line breaks removed. Most passages began mid-sentence, and answers were often split between two passages.

### Change 1: documents with headings are cut by section

| | Before | Now, for a document with two or more headed sections |
|---|---|---|
| Where a cut falls | Near 800 characters, at a sentence end if one was close | At a heading. A longer section is cut recursively: paragraph, line, sentence, space |
| Tables | Cut anywhere | Kept whole up to 1,600 characters, when written with bars |
| Overlap | 120 characters, from mid-sentence | Whole sentences, up to 120 characters |

- Videos, casebook cases, most PDFs and other documents without headings are cut exactly as before.
- **Code:** `server/src/lake/chunk.ts`. No new package.

### Change 2: passages know their section

- A passage from a document with headings is embedded with its title **and** its headings, and stored with its place in the document.
- Passages without headings are embedded as before, so their vectors stay valid.
- **Code:** migration `017_chunk_sections.sql`, `ingest.ts`, `passageInput` in `llm.ts`.

### Change 3: search small, send big

| | Before | Now, for a passage with a section |
|---|---|---|
| The writer reads | The matching passage | Its section, or up to 1,600 characters around the passage |
| Two matches in one short section | Took two of the six places | Take one |
| The passage's label | Place and document | Also its section |

- **Code:** `contextOf` in `chunk.ts`, `retrieve.ts`, `pickPassages` and `askPrompt` in `ask.ts` (instructions version `ask-v7`).

### Change 4: embedding saves as it goes

| | Before | Now |
|---|---|---|
| Embedding stored passages again | Nothing saved unless every passage succeeded | Saved every 128 passages; the next run carries on |
| When it fails | Silent | The reason is printed |

- When NVIDIA reports its own model as down, the run stops after one request and says so, instead of trying passages one by one.
- **Code:** `server/src/lake/reembed.ts`, `isOutage` in `llm.ts`.
- Search still uses one model at a time: the backup model, until every passage has the main model's vector.

### New commands

| Command | What it does |
|---|---|
| `npm run recut` | Saves a copy of the database, then cuts stored documents again where the result would differ. Tags and test questions move to the new passages. Sends nothing out |
| `npm run recut -- <copy.db>` | The same on another file, to try it first |
| `npm run eval:search -- --db <file> --cases <file>` | Tests search alone on a copy of a real database, on this machine. `--live` uses NVIDIA's model, and sends it the questions |

### Scores

Search only, on a copy of the real library with the backup model. The number is how many questions had a full answer in what was sent to the writer, read by hand.

| | Before | Now |
|---|---|---|
| **27 questions the design was tuned on** | 23 | 25 |
| – Videos (9) | 7 | 7 |
| – Casebook (13) | 13 | 13 |
| – Course notes (5) | 3 | 5 |
| **18 new questions, written before the new version was tried on them** | 15 | 16 |
| – Videos (6) | 4 | 4 |
| – Casebook (6) | 6 | 6 |
| – Course notes (6) | 5 | 6 |
| Comparisons in one search (6) | 3 | 3 |
| Comparisons split into two searches (6) | 4 | 4 |
| Characters sent per question, 27 questions | 3,681 | 4,057 |

**How to read this.** No question got worse. The gain on new questions is one, which could be chance, and allowing the old version four passages per document finds that one too. So the change is safe, and probably but not certainly better.

**Not measured yet:** NVIDIA's model on this storage. On 24 December its embedding service was down (`DEGRADED function cannot be invoked`), so every score above is the backup model's.

### Tried and dropped

| Idea | What happened |
|---|---|
| Cut everything by structure, casebook labels included | 21 of 27 against 23. A case's opening repeats the question's words and ranks above its answer |
| Recursive splitting alone, at 800 or 1,200 characters | Fewer broken sentences (64% to 9%), no more answers found |
| Keyword search merged with meaning search | No more answers found, on the old storage |
| Four passages per document instead of three | No more full answers with the new storage |

### What it changes in the library

- 39 of 269 documents are cut again: 30 of the 34 course notes and 9 interviewer guides.
- 354 more passages need NVIDIA's vectors, on top of 3,517 that already lacked them.
- The app sends passages without vectors to NVIDIA by itself whenever it runs with a key.

**To undo:** close the app, put back the copy that `recut` saved and go back to the earlier version of the code.

### Known gaps

- Videos lose their timestamps and caption language when saved, and one is stored in Hindi script, so English questions miss it.
- PDFs lose page numbers, and uploads lose Word headings and slide numbers, so an uploaded Word file is still cut into even blocks.
- The same video saved twice takes two places in an answer.
- A few headings in the notes are really sentences or bullets, and become odd section names.
