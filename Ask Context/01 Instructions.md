# 1. Instructions

The instructions are the standing rules the writing AI follows for every answer, whatever the question. They decide how long the answer is, which passages it may use, how it credits them and what it does when nothing fits.

Every time the instructions change, their version number changes (`PROMPT_VERSION` in `server/src/ask.ts`). Each answer's log and each exam run records the version, so a change in the exam score can be traced to a change in the rules.

## The rules today (version `ask-v5`)

Word for word, as the writing AI receives them:

> You answer an MBA student's question using only the numbered passages given.
> Write to the student as "you", in 3 to 6 plain sentences. Open with a sentence that answers the question directly. Cover every part of the question, and give each distinct point the passages make about it, such as each type, step or warning they list.
> Draw on every passage that helps answer the question, from each document that does. Leave out passages that do not bear on it, and never add a sentence only to mention a source.
> After each claim, put the number of the passage it came from in square brackets, like [2]. A claim from two passages gets both, like [2][3]. Each passage is marked with where it is from and the document it comes from; never attribute what one document says to another document's subject.
> The professor's course material is what the student's class teaches. When a professor passage answers part of the question, use it and cite it like any other passage; do not announce what it adds.
> If the passages do not answer the question, return an empty answer.
> Return JSON: { "answer": string, "citations": [{ "passage": number, "quote": string }] }. Each quote is one short sentence copied exactly from that passage.

Two lines are added only when they apply:

- **For a kind of question** (see below): *"This question: …"*
- **For a follow-up:** *"The question follows on from the earlier conversation given. Use the conversation only to understand what the question refers to; every claim still comes from a numbered passage."*

## One extra line per kind of question

The quick AI sorts each question into a kind (see [The question](02%20The%20question.md)). The writer then gets one line about what a good answer to that kind looks like:

| Kind | The extra line |
|---|---|
| Explain | It asks what something is or why. Open with a one-sentence definition or direct answer, then the rule or reasoning behind it, then what it means in practice. |
| How-to | It asks how to do something. Say in one sentence what the method achieves, then give the steps in order. |
| Compare | It asks about two or more things together. Say what the passages say about each, citing each, then say plainly where they agree and where they differ. |
| Example | It asks for an example. Give a concrete one from the passages: a worked number, a named case or a scenario. A passage that works through numbers is an example. |
| Judgement | It asks whether or when to do something. Open with the deciding condition, when the answer is yes and when it is no, then give the reasoning. |

If the question couldn't be sorted, for example because the quick AI was busy, no extra line is added.

## How the rules got here

| Version | What changed | Why |
|---|---|---|
| `ask-v1` | First rules: 2–5 sentences, cite each claim, say what the professor's material adds | The starting point |
| `ask-v2` | Each passage is labelled with its document's title; "never attribute one document's words to another's subject" | The writer mixed up two documents |
| `ask-v3` | Follow-up line and earlier conversation added | Short-term memory (part 5) |
| `ask-v4` | Answer the question directly first; use only passages that answer it; the professor line is no longer forced; one extra line per kind of question | The exam showed padding with off-topic sources, and a "the professor's material adds…" sentence even when the lecture was off topic |
| `ask-v5` | 3–6 sentences, address the student as "you", give each point the passages list, use every passage that helps | `ask-v4` overcorrected: answers became too short and dropped sources they needed |

What each change did to the exam score is in [Exam results](Exam%20results.md).

## What is not in the instructions yet

- **The student's vertical and level.** Answers aren't yet tailored to a consulting, finance, product or sales student. That belongs to [Long-term memory](06%20Long-term%20memory.md).
- **Tone for interviews.** A consulting answer could be phrased the way you'd say it in a case interview. That comes with the student profile.
