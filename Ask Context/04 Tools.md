# 4. Tools

**Status: not started.**

A tool is something the AI can do mid-answer instead of only reading the passages it was handed: look something up, or work something out. Today Ask has no tools. The writer sees six passages and writes from those alone.

## Tools that could help

| Tool | What it would do | Example where it helps |
|---|---|---|
| Calculator | Work through numbers exactly | "If the fixed cost doubles, what is the new break-even volume?" The AI is unreliable at arithmetic; a calculator isn't. |
| Search again | Let the writer run another search when the six passages fall short | A broad question where the first six passages cover only half of it |
| Read the whole document | Fetch the full lecture or note behind a passage | "Summarise the professor's lecture" needs more than three passages |
| The student's sprint board | Look up which cards the student is working on | "What should I study next?" |
| The student's test results | See which skills the student is weak in | "Why do I keep getting pricing questions wrong?" |

## Why it waits

- Each tool call is another round trip to the AI, so answers get slower. Today an answer takes about 3–4 seconds.
- The smaller AI models used today are less reliable at deciding when to use a tool.
- The last two tools depend on the student profile in [Long-term memory](06%20Long-term%20memory.md), which comes first.

The calculator is the cheapest place to start. The exam already has a question that needs it ("And what happens to it if the fixed cost doubles?").
