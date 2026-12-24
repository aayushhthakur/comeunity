# 1. Instructions

The instructions are the standing rules the writing AI follows for every answer, whatever the question. They decide how long the answer is, which passages it may use, how it credits them and what it does when nothing fits.

Every time the instructions change, their version number changes (`PROMPT_VERSION` in `server/src/ask.ts`). Each answer's log and each exam run records the version, so a change in the exam score can be traced to a change in the rules.

## The rules today (version `ask-v7`)

Word for word, as the writing AI receives them:

> You answer an MBA student's question using only the numbered passages given.
> Write to the student as "you", in 3 to 6 plain sentences. Open with a sentence that answers the question directly. Cover every part of the question, and give each distinct point the passages make about it, such as each type, step or warning they list.
> Draw on every passage that helps answer the question, from each document that does. Leave out passages that do not bear on it, and never add a sentence only to mention a source.
> After each claim, put the number of the passage it came from in square brackets, like [2]. A claim from two passages gets both, like [2][3]. Each passage is marked with where it is from and the document it comes from; never attribute what one document says to another document's subject.
> The professor's course material is what the student's class teaches. When a professor passage answers part of the question, use it and cite it like any other passage; do not announce what it adds.
> Answer only the question asked. If the passages do not answer it, return an empty answer: that includes passages on a related topic that do not give what the question needs, such as the figure, calculation or method it asks for. Never answer a different question instead, and never say what the passages lack and then go on to other material.
> Return JSON: { "answer": string, "citations": [{ "passage": number, "quote": string }] }. Each quote is one short sentence copied exactly from that passage.

The rules themselves are the same as in `ask-v6`. `ask-v7` adds the section name to a passage's label when it has one, and has not been through the full exam yet.

Two lines are added only when they apply:

- **For a kind of question** (see below): *"This question: …"*
- **For a follow-up:** *"The question follows on from the earlier conversation given. Use the conversation only to understand what the question refers to; every claim still comes from a numbered passage."*

## One extra line per kind of question

The quick AI sorts each question into a kind (see [The question](02%20The%20question.md)). The writer then gets one line about what a good answer to that kind looks like:

| Kind | The extra line |
|---|---|
| Explain | It asks what something is or why. Open with a one-sentence definition or direct answer, then the rule or reasoning behind it, then what it means in practice. |
| How-to | It asks how to do something. Open with a sentence that names the approach and what it gets you, in the subject's own words (never "The method"), then give the steps in order. |
| Compare | It asks about two or more things together. Say what the passages say about each, citing each, then say plainly where they agree and where they differ. |
| Example | It asks for an example. Give a concrete one from the passages: a worked number, a named case or a scenario. A passage that works through numbers is an example. |
| Judgement | It asks whether or when to do something. Open with the deciding condition, when the answer is yes and when it is no, then give the reasoning. |

If the question couldn't be sorted, for example because the quick AI was busy, no extra line is added.

## When the writer declines

If the writer returns an empty answer, the student sees "Nothing in the core curriculum, your professor's material or your own notes covers that yet." The code also treats one more reply as a decline: an answer whose first sentence talks about "the passages" and says "not" (for example "The provided passages do not state…"). A real answer talks about the subject, never about "the passages", so this catches a writer that admits the gap and then pads with other material. Checked against about 250 earlier answers, it caught only those padded replies.

After a decline, Ask does not fall back to quoting passages. Quoting is only for when the writer fails (for example NVIDIA is down). Before `ask-v6`, a correct decline was quietly replaced by quotes from loosely related passages.

## How the rules got here

| Version | What changed | Why |
|---|---|---|
| `ask-v1` | First rules: 2–5 sentences, cite each claim, say what the professor's material adds | The starting point |
| `ask-v2` | Each passage is labelled with its document's title; "never attribute one document's words to another's subject" | The writer mixed up two documents |
| `ask-v3` | Follow-up line and earlier conversation added | Short-term memory (part 5) |
| `ask-v4` | Answer the question directly first; use only passages that answer it; the professor line is no longer forced; one extra line per kind of question | The exam showed padding with off-topic sources, and a "the professor's material adds…" sentence even when the lecture was off topic |
| `ask-v5` | 3–6 sentences, address the student as "you", give each point the passages list, use every passage that helps | `ask-v4` overcorrected: answers became too short and dropped sources they needed |
| `ask-v6` | Answer only the question asked, and decline when related passages don't give what it needs; the how-to line no longer says "the method achieves"; a padded decline is caught in code, and a decline is never replaced by quotes | Near misses (valuation, doubling time) got made-up answers, and 7 answers opened "The method achieves…" |
| `ask-v7` | Same rules; a passage's label also names its section | Course notes are now stored by section |

What each change did to the exam score is in [Exam results](Exam%20results.md).

## What is not in the instructions yet

- **The student's vertical and level.** Answers aren't yet tailored to a consulting, finance, product or sales student. That belongs to [Long-term memory](06%20Long-term%20memory.md).
- **Tone for interviews.** A consulting answer could be phrased the way you'd say it in a case interview. That comes with the student profile.
