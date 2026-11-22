# Writes "Ask Context/Exam questions.md" from eval/ask-cases.json, so the two always match.
# Run from the repository root: python3 server/eval/questions-doc.py
import json
d = json.load(open('server/eval/ask-cases.json'))
GROUPS = [
    ('core', 'A. Core knowledge', 'Two questions for each of the nine consulting skills, answered from the core curriculum. Citing class material or the library here counts against the answer unless it is listed.'),
    ('case', 'B. Applying it to a case', 'Short case situations, as in an interview: structure, brainstorm, maths and recommendation.'),
    ('class', 'C. Class material', "How Ask uses the professor's material: finding it when asked, blending it with the curriculum, and comparing the two."),
    ('library', "D. The student's own library", "How Ask uses what the student saved, mostly without the student saying \"my notes\". The two unrelated saves must never be cited."),
    ('comparison', 'E. Comparison', 'Questions about two things at once, so both must be found.'),
    ('follow-up', 'F. Follow-up', 'The second question only makes sense after the first. Only the second one is marked.'),
    ('not-covered', 'G. Not covered', 'Nothing in the material covers these, so Ask should politely decline. Some are near misses: business questions close to the material.'),
]
out = ['# The exam questions', '',
       f"These are the {len(d['cases'])} questions ComeUnity's Ask is tested on: the consulting exam set approved on 22 Nov 2026. They live in `server/eval/ask-cases.json`; this page is generated from that file by `server/eval/questions-doc.py`, so the two match.", '',
       'The exam answers them from its own material: the 25 core-curriculum study notes, plus a course pack of made-up class material and a student library in `server/eval/pack/` (see [the approved proposal](Proposed%20consulting%20exam%20set.md) for what each document says).', '',
       '**How a question is marked.**',
       '- **Must cite:** the sources the answer has to name. A core-curriculum note is shown by its short name (for example `pricing-elasticity`); anything else by its title.',
       '- **May also cite:** sources that are fine to name as well. Naming any other source counts against the answer.',
       '- **Must mention:** words the answer has to contain. Each bullet is one check, and any one of the words in it passes that check.', '',
       'A question passes when the answer cites every *must cite* source, nothing unexpected, and passes every *must mention* check. A *not covered* question passes when Ask gives no answer.', '']
n = 0
for key, name, desc in GROUPS:
    cases = [c for c in d['cases'] if c['category'] == key]
    out += [f'## {name} ({len(cases)} questions)', '', desc, '']
    for c in cases:
        n += 1
        e = c['expect']
        out.append(f"### {n}. {' → '.join(c['turns'])}" if len(c['turns']) > 1 else f"### {n}. {c['turns'][0]}")
        out.append('')
        if e.get('notCovered'):
            out += ['- **Expected:** no answer.', f"- *Case id: `{c['id']}`*", '']
            continue
        out.append('- **Must cite:** ' + ', '.join(f'`{s}`' for s in e.get('sources', [])))
        if e.get('also'): out.append('- **May also cite:** ' + ', '.join(f'`{s}`' for s in e['also']))
        if e.get('mentions'):
            out.append('- **Must mention:**')
            for g in e['mentions']: out.append('  - ' + ' or '.join(f'“{w}”' for w in g))
        out.append(f"- *Case id: `{c['id']}`*")
        out.append('')
assert n == len(d['cases']), 'a case has a group this script does not know'
open('Ask Context/Exam questions.md', 'w').write('\n'.join(out).rstrip() + '\n')
print(n, 'questions written')
