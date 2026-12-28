import { config } from '@comeunity/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { aboutBusiness, ask, asksAdvice, asksWhatHappened, askHistory, askPrompt, businessOf, inTheirWords, needsCheck, onlyWantsMore, recentTurns, searchesFor, statedIn, withNamed, withoutAssumed, withoutBorrowed, withoutUndoing } from '../src/ask';
import { openDb, type DB } from '../src/db';
import { caseEssence, caseQuote, caseName, caseSubject, caseView, isCase, isInterviewerGuide } from '../src/lake/cases';
import { ingestSource, loadSkills } from '../src/lake/ingest';
import { localEmbedder } from '../src/llm';
import { resetToDemo, seedAll } from '../src/seed/seed';

const TITLE = 'Casebook CB-T01-001 — Jam Maker, Falling Profit';
const BODY = `CASE-ID: CB-T01-001
TYPE: Profitability (cost side)
INDUSTRY: FMCG (jams)
OPENING (read verbatim): A jam maker's profit is falling although sales are steady. What is going on?
FACTS:
  F1 [scope]: Sales are flat.
      UNLOCKS ON: asks about revenue
        or starts structuring
  F2 [hidden]: Fruit wastage has doubled.
      UNLOCKS ON: asks about raw material
      DETAIL: "how much?" → from 10 to 20 percent
  F3 [scope]: It sells in two cities.
      DETAIL: ask the candidate to list them
        and then wait
  F4 [trap]: A rival cut its price.
HIDDEN: F2
TRAPS: Chasing the price.
QUANT: Wastage of 20 percent costs 4 a jar.
GOOD ANSWER (debrief only): Fruit spoils because it is bought in bulk; buy smaller lots more often.
INTERVIEWER-LED SCRIPT: Ask the candidate for a structure.
DEBRIEF TAKEAWAYS: Flat revenue points at cost. Follow the material from purchase to sale.
\`\`\``;
const GUIDE = 'Case interviewer: the scoring rubric';

describe('reading a case', () => {
  it('knows a case and an interviewer guide by title', () => {
    expect([TITLE, 'Original practice case 1. PROFITABILITY — Cinema', GUIDE, 'Marketing notes'].map(isCase)).toEqual([true, true, false, false]);
    expect(isInterviewerGuide(GUIDE)).toBe(true);
    expect(caseName(TITLE)).toBe('Jam Maker, Falling Profit');
    expect(caseName('Original practice case 1. PROFITABILITY — Cinema')).toBe('PROFITABILITY — Cinema');
  });

  it('quotes a case without the labels of its file or the interviewer notes', () => {
    const body = 'CASE-ID: X\nOPENING (read verbatim): Our client makes biscuits. Profit is falling.';
    expect(caseQuote('24-26 (converted; own words) OPENING (read verbatim): Our client makes biscuits.', body)).toBe('Our client makes biscuits.');
    expect(caseQuote('UNLOCKS ON: asks about stock', body)).toBe('Our client makes biscuits.');
    expect(caseQuote('Older stock expired at the back.', body)).toBe('Older stock expired at the back.');
  });

  it('keeps what the case teaches, not its numbers or the interviewer notes', () => {
    const essence = caseEssence(BODY, 1800);
    expect(essence).toContain('profit is falling');
    expect(essence).toContain('buy smaller lots');
    expect(essence).toContain('Flat revenue points at cost');
    expect(essence).not.toMatch(/UNLOCKS|HIDDEN|TRAPS|4 a jar|structure/);
    expect(caseEssence(BODY, 90).length).toBeLessThan(200);
    expect(caseSubject(BODY)).toBe('Profitability (cost side), FMCG (jams)');
    expect(caseEssence('Plain notes.', 1800)).toBe('');
  });
});

describe('a question about a business situation', () => {
  const QUESTION = 'How can I increase profitability of my pickle company?';
  const SEARCHES = ['pickle company profit falling', 'jam maker profit falling fruit wastage', 'consumer goods profitability', 'revenue side and cost side'];
  let db: DB;
  let jam: number;
  const split = (async () => ({ kind: 'case', searches: SEARCHES })) as any;
  const embedded = { embedder: localEmbedder, backup: null, split, newTopic: true };

  beforeAll(async () => {
    db = openDb(':memory:');
    await seedAll(db, { embedder: localEmbedder, cachePath: null, admin: false });
    const add = async (title: string, text: string) => {
      await ingestSource(db, { userId: config.users.lakeUserId, lake: 'generic', title, type: 'doc', text, createdBy: 'ai', reviewStatus: 'needs_review', capturedAt: '2026-12-25' },
        { embedder: localEmbedder, skills: loadSkills(db), backup: null });
      return db.prepare('SELECT id FROM sources WHERE title = ?').pluck().get(title) as number;
    };
    jam = await add(TITLE, BODY);
    await add(GUIDE, 'Score how the candidate looks at jam maker profit falling, fruit wastage, revenue side and cost side. '.repeat(4));
  });

  it('is searched for from the closest match to the most general, and other kinds are not', async () => {
    expect((await searchesFor(QUESTION, split)).searches).toEqual(SEARCHES);
    const other = (async () => ({ kind: 'explain', searches: SEARCHES })) as any;
    expect((await searchesFor(QUESTION, other)).searches).toHaveLength(config.ask.maxSearches);
  });

  it('gives the writer what the case teaches, leaves out interviewer guides, and offers the case', async () => {
    let prompt = '';
    const chat = (async (input: any) => {
      prompt = input.user;
      const n = Number(input.user.match(/\[(\d+)\] \([^\n]*Jam Maker/)[1]);
      return { thinking: 'Look at revenue, then cost.', lesson: `I don't have a pickle case, but a jam maker is close [${n}].`, checkFirst: 'Check wastage first.', citations: [], openCase: n };
    }) as any;
    const result = await ask(db, 1, QUESTION, { ...embedded, chat });
    expect(prompt).toContain('a case on Profitability (cost side), FMCG (jams)');
    expect(prompt).toContain('How it was solved: Fruit spoils');
    expect(prompt).not.toContain(GUIDE);
    expect(result.explore).toEqual({ sourceId: jam, title: 'Jam Maker, Falling Profit' });
    expect(result.answer.split('\n\n')).toHaveLength(3);
    // The raw passage can hold interviewer notes, so it is not shown under the sources.
    expect(result.citations[0].passage).toBeUndefined();
    expect(askHistory(db, 1)[0].explore).toEqual(result.explore);
  });

  it('drops a lesson about a case the writer was not given, and offers none', async () => {
    const reply = (lesson: string) => (async () => ({ thinking: 'Look at both sides [1].', lesson, checkFirst: 'Check cost.', citations: [], openCase: 1 })) as any;
    const invented = await ask(db, 1, QUESTION, { ...embedded, chat: reply('A biscuit maker faced something close.') });
    expect(invented.answer).not.toContain('biscuit');
    expect(invented.explore).toBeNull();
    const named = await ask(db, 1, QUESTION, { ...embedded, chat: reply('A jam maker with falling profit faced something close.') });
    expect(named.answer).toContain('jam maker');
    expect(named.explore?.sourceId).toBe(jam);
  });

  it('keeps a switched-off library out: no passage, no case, and no earlier answer that used it', async () => {
    const seen: string[] = [];
    const chat = (async (input: any) => { seen.push(input.user); return { thinking: 'Look at both sides [1].', lesson: '', checkFirst: '', citations: [], openCase: 1 }; }) as any;
    // The question before this one was answered from the core curriculum.
    await ask(db, 1, QUESTION, { ...embedded, chat });
    const asked: string[] = [];
    const follow = (async (input: any) => { asked.push(input.user); return { kind: 'case', followUp: true, question: QUESTION, searches: SEARCHES }; }) as any;
    seen.length = 0;
    // The picking model is on, as in the real app.
    const result = await ask(db, 1, 'And what else?', { embedder: localEmbedder, backup: localEmbedder, split: follow, chat, libraries: ['personal'] });
    expect(asked[0]).toContain('left out: it used a library that is switched off');
    expect(asked[0]).not.toContain('Look at both sides');
    for (const prompt of seen) expect(prompt).not.toMatch(/core curriculum|Jam Maker|Look at both sides/);
    expect(result.explore).toBeNull();
    expect(result.citations.every(c => c.lake === 'personal')).toBe(true);
    expect(result.lookedIn).toEqual(['personal']);
    expect(askHistory(db, 1)[0].lookedIn).toEqual(['personal']);
    expect(result.answer).not.toContain("I don't have a case close");
    if (result.answeredBy === 'none') expect(result.answer).toContain('You limited this question to your own notes');
  });

  it('leaves out an earlier answer whose writer read a switched-off library without citing it', async () => {
    const uncited = (async () => ({ thinking: 'A jam maker had this [1].', lesson: '', checkFirst: '', citations: [], openCase: null })) as any;
    const { id } = await ask(db, 1, QUESTION, { ...embedded, chat: uncited });
    db.prepare(`UPDATE asks SET citations = '[]', case_id = NULL WHERE id = ?`).run(id);
    expect(recentTurns(db, 1).at(-1)!.answer).toContain('jam maker');
    expect(recentTurns(db, 1, ['personal']).at(-1)!.answer).toContain('left out');
  });

  it('accepts no answer without a source number when a library is switched off', async () => {
    const vague = (async () => ({ answer: 'Barriers keep new firms out.', citations: [{ passage: 1, quote: '' }] })) as any;
    const explain = (async () => ({ kind: 'explain', searches: ['profit'] })) as any;
    const how = { ...embedded, split: explain, chat: vague };
    expect((await ask(db, 1, 'What are barriers?', how)).answeredBy).toBe('gemini');
    const limited = await ask(db, 1, 'What are barriers?', { ...how, libraries: ['generic'] });
    expect(limited.answeredBy).toBe('none');
    expect(limited.answer).toContain("I couldn't find anything there");
  });

  it('sends the passage that names what is asked, though others score higher', () => {
    const hit = (chunkId: number, text: string, score: number) => ({ chunkId, sourceId: chunkId, sourceTitle: 'Note', lake: 'personal', text, section: null, score, scoredBy: 'm', tags: [] }) as any;
    const close = [1, 2, 3].map(i => hit(i, 'How a price is agreed in a negotiation.', 0.7 - i / 100));
    const named = hit(9, 'The floor is what it costs; the ceiling is what it is worth.', 0.51);
    const ids = (question: string, all: any[]) => withNamed(question, close, all, 3).map(h => h.chunkId);
    expect(ids('What are the floor and ceiling of a price?', [...close, named])).toEqual([1, 2, 9]);
    expect(ids('How is a price agreed?', [...close, named])).toEqual([1, 2, 3]);
    expect(ids('What are the barriers?', [...close, named])).toEqual([1, 2, 3]);
  });

  it('declines general knowledge when a library is off: a passage has to hold the answer', async () => {
    const split = (async () => ({ kind: 'explain', searches: ['profit'] })) as any;
    const run = (quote: unknown, libraries?: any) => ask(db, 1, 'What are zebra barriers?', { ...embedded, split, libraries,
      chat: (async (input: any) => (input.system.startsWith('You check whether') ? { quote } : { answer: 'Barriers keep new firms out [1].', citations: [] })) as any });
    expect((await run('')).answeredBy).toBe('gemini');
    expect((await run('', ['generic'])).answeredBy).toBe('none');
    expect((await run('Zebras keep firms out of the market.', ['generic'])).answeredBy).toBe('none');
    // Words that really are in a passage let the answer through.
    const copied = (async (input: any) => (input.system.startsWith('You check whether')
      ? { quote: input.user.split(/\n\n\[1\] \(from "[^"]*"\) /)[1].split(/(?<=[.!?])\s/)[0] } : { answer: 'Barriers keep new firms out [1].', citations: [] })) as any;
    expect((await ask(db, 1, 'What are zebra barriers?', { ...embedded, split, chat: copied, libraries: ['generic'] })).answeredBy).toBe('gemini');
    // A check that fails leaves the answer alone.
    expect((await run(undefined, ['generic'])).answeredBy).toBe('gemini');
  });

  it('calls what it read the reader\'s sources, not passages', () => {
    expect(inTheirWords('Cost is the floor [1]. The passages do not cover the ceiling.')).toBe('Cost is the floor [1]. Your sources do not cover the ceiling.');
    expect(inTheirWords('The passage of time matters.')).toBe('The passage of time matters.');
  });

  it('says beside the question that a business in the student\'s notes is not theirs', () => {
    const note = { chunkId: 1, sourceId: 1, sourceTitle: 'Visit', lake: 'personal', text: 'One lid in fifteen leaked.', section: null, score: 1, scoredBy: 'm', tags: [] } as any;
    expect(askPrompt(QUESTION, [note], [], 'case').user).toContain('the maker in your note');
    expect(askPrompt(QUESTION, [{ ...note, lake: 'generic' }], [], 'case').user).not.toContain('the maker in your note');
  });

  it('offers no case when the writer names none, or declines', async () => {
    const none = (async () => ({ answer: 'Look at both sides [1].', citations: [], openCase: null })) as any;
    expect((await ask(db, 1, QUESTION, { ...embedded, chat: none })).explore).toBeNull();
    const declined = (async () => ({ answer: '', citations: [], openCase: 1 })) as any;
    const result = await ask(db, 1, QUESTION, { ...embedded, chat: declined });
    expect(result.explore).toBeNull();
    expect(result.answer).toContain("I don't have enough material");
  });

  describe('with the model on this machine', () => {
    // Scores texts by the food words they share, so a jam maker is near and a cinema is not.
    const WORDS = ['pickle', 'jam', 'profit', 'cinema', 'law'];
    const near = { pickle: 'jam' } as Record<string, string>;
    const backup = {
      model: 'near', live: true,
      embed: async (texts: string[]) => texts.map(t => {
        const low = t.toLowerCase();
        return [...WORDS.map(w => (low.includes(w) || Object.entries(near).some(([k, v]) => v === w && low.includes(k)) ? 1 : 0)), 0.01];
      }),
    };
    const writer = (lesson = '') => {
      const prompts: any[] = [];
      const chat = (async (input: any) => { prompts.push(input); return { thinking: 'Look at both sides [1].', lesson, checkFirst: 'Check cost.', citations: [], openCase: null }; }) as any;
      return { prompts, chat };
    };

    it('gives and offers the closest case, whatever the searches found and the writer says', async () => {
      const { prompts, chat } = writer();
      const lost = (async () => ({ kind: 'case', searches: ['pickle profit', 'pickle profit maker', 'zorp', 'blick'] })) as any;
      const result = await ask(db, 1, QUESTION, { ...embedded, backup, split: lost, chat });
      expect(result.explore?.sourceId).toBe(jam);
      expect(prompts[0].user).toMatch(/\[1\] \([^\n]*Jam Maker[^\n]*a case on/);
    });

    it('offers none when no case is close, and gives the writer none as close', async () => {
      const { prompts, chat } = writer('A jam maker with falling profit faced something close.');
      const law = (async () => ({ kind: 'case', searches: ['law firm', 'law', 'jam maker profit falling fruit wastage'] })) as any;
      const result = await ask(db, 1, 'How do I grow my law firm?', { ...embedded, backup, split: law, chat });
      expect(result.explore).toBeNull();
      expect(result.answer).not.toContain('jam maker');
      expect(result.answer).toMatch(/I don't have a case close to this in my library\.$/);
      expect(prompts[0].system).toContain('None of the passages is a case close');
      expect(prompts[0].user).not.toContain('a case on');
    });
  });

  it('is never wiped by a demo reset once it holds documents of its own', async () => {
    const before = db.prepare('SELECT COUNT(*) FROM sources').pluck().get();
    await expect(resetToDemo(db, { embedder: localEmbedder, cachePath: null })).rejects.toThrow('not reset');
    expect(db.prepare('SELECT COUNT(*) FROM sources').pluck().get()).toBe(before);
  });

  it('opens the case without the interviewer notes, with the solution marked', () => {
    const view = caseView(db, jam)!;
    expect(view.sections.map(s => [s.name, s.solution])).toEqual([
      ['The case', false], ['The facts', false], ['What the case turned on', true], ['The numbers', true], ['A good answer', true], ['What to take away', true]]);
    expect(JSON.stringify(view)).not.toMatch(/UNLOCKS|HIDDEN|TRAPS|SCRIPT|structuring|candidate|\[scope\]|\[trap\]/);
    expect(view.sections[1].text).toBe('• Sales are flat.\n• It sells in two cities.\n• A rival cut its price.');
    expect(view.sections[2].text).toBe('• Fruit wastage has doubled.\n  from 10 to 20 percent');
    expect(view.sections.at(-1)!.text).not.toContain('`');
    const primer = db.prepare(`SELECT id FROM sources WHERE type = 'primer'`).pluck().get() as number;
    expect(caseView(db, primer)).toBeNull();
  });
});

describe('an answer with no source', () => {
  it('is asked for again, then declined rather than replaced by loose quotes', async () => {
    const db = openDb(':memory:');
    await seedAll(db, { embedder: localEmbedder, cachePath: null, admin: false });
    let calls = 0;
    const own = (async () => { calls++; return { answer: 'By the rule of 72, about three years.', citations: [] }; }) as any;
    const result = await ask(db, 1, 'What does price elasticity tell me?', { embedder: localEmbedder, backup: null, chat: own, split: null, newTopic: true });
    expect(calls).toBe(config.ask.writerAttempts);
    expect(result.answeredBy).toBe('none');
    expect(result.citations).toEqual([]);
  });

  it('names no case when none was found', () => {
    expect(askPrompt('Q', [], [], 'case').system).toContain('None of the passages is a case');
  });
});

describe('an answer that brings in something no passage states', () => {
  const QUESTION = 'How many years does a market growing 28 percent a year take to double?';
  let db: DB;
  beforeAll(async () => {
    db = openDb(':memory:');
    await seedAll(db, { embedder: localEmbedder, cachePath: null, admin: false });
  });
  // Writes from the rule of 72 until told not to; the check says whether it did.
  const run = (second: string) => {
    const users: string[] = [];
    const chat = (async ({ system, user }: any) => {
      if (system.startsWith('You check where')) return { items: /72/.test(user.split('Answer: ')[1].split('\n')[0]) ? [{ item: 'the rule of 72', quote: '' }] : [] };
      users.push(user);
      return { answer: users.length === 1 ? 'Divide 72 by the growth rate: about 2.6 years [1].' : second, citations: [] };
    }) as any;
    return ask(db, 1, QUESTION, { embedder: localEmbedder, backup: null, chat, split: null, newTopic: true }).then(result => ({ result, users }));
  };

  it('is written again without it, and declined when it cannot be', async () => {
    const stubborn = await run('By the rule of 72 it is 2.6 years [1].');
    expect(stubborn.users[1]).toContain('the rule of 72');
    expect(stubborn.result.answeredBy).toBe('none');
    expect(stubborn.result.citations).toEqual([]);
    const fixed = await run('Growth has four sources [1].');
    expect(fixed.result.answer).toContain('four sources');
  });

  it('checks only a figure or formula that is not in the passages or the question', () => {
    const hits = [{ text: 'A plan needs 1,300 of synergy.' }] as any;
    expect(needsCheck('It needs 1300 [12].', 'Q', hits)).toBe(false);
    expect(needsCheck('Growing 28 percent is fast [1].', QUESTION, hits)).toBe(false);
    expect(needsCheck('It takes 2.6 years by the rule of 72 [1].', QUESTION, hits)).toBe(true);
    expect(needsCheck('Use the growing perpetuity formula [1].', 'Q', hits)).toBe(true);
    // Every figure was given, but the sum has to come from somewhere too.
    expect(needsCheck('Pay the contribution divided by 28 percent [1].', QUESTION, hits)).toBe(true);
    expect(needsCheck('Pay 9 at most [1].', 'Q', hits)).toBe(true);
  });

  it('leaves alone a method or figure the writer was given', () => {
    const hits = [{ sourceTitle: 'CB-A16-015 Lift Maker', text: 'Profit is revenue minus cost. Sales grew 40 times.' }] as any;
    expect(needsCheck('Profit is revenue minus cost, and sales grew 40 times [1].', 'Q', hits)).toBe(false);
    expect(needsCheck('CB-A16-015 is close to this [1].', 'Q', hits)).toBe(false);
    expect(needsCheck('Sales grew 50 times [1].', 'Q', hits)).toBe(true);
    expect(needsCheck('The fee was 240 [1].', 'Q', hits)).toBe(true);
    expect(needsCheck('The fee was 240 [1].', 'Q', hits, [{ id: 1, question: 'Why?', answer: 'It lost 240 [1].' }])).toBe(false);
  });

  it('knows a division by what it divides by, and a count in words as a figure', () => {
    const churn = [{ sourceTitle: 'Lifetime value', text: 'A simple version divides annual contribution per customer by annual churn.' }] as any;
    expect(needsCheck('Lifetime value is contribution divided by annual churn [1].', 'Q', churn)).toBe(false);
    expect(needsCheck('Pay the contribution divided by the required return [1].', 'Q', churn)).toBe(true);
    expect(needsCheck('Contribution divided by churn makes it worth five times that [1].', 'Q', churn)).toBe(true);
  });

  it('objects to a division by something else, even when the checker quotes a real one', async () => {
    const real = 'divides annual contribution per customer by annual churn';
    const chat = (async ({ system }: any) => system.startsWith('You check where')
      ? { items: [{ item: 'lifetime value', quote: real }] } : { answer: 'The value is 77 of contribution divided by the zorp return [1].', citations: [] }) as any;
    const result = await ask(db, 1, QUESTION, { embedder: localEmbedder, backup: null, chat, split: null, newTopic: true });
    expect(result.answeredBy).toBe('none');
  });

  it('judges a case by the kind of business, not the problem', () => {
    expect(businessOf('food sauce company profitability falling despite revenue growth')).toBe('food sauce company profitability');
    expect(businessOf('food business profitability, restaurant or packaged food maker')).toContain('restaurant');
  });

  it('cuts a clause that gives the student a fact from the case', () => {
    const said = 'How can I increase profit?';
    expect(withoutAssumed('Look around. Since your sales are steady, look at cost [1].', said)).toBe('Look around. Look at cost [1].');
    expect(withoutAssumed('Look around [1].\n\nBecause fuel prices are flat, check routes.', said)).toBe('Look around [1].\n\nCheck routes.');
    const kept = 'Since sales in that case were steady, cost was the cause.';
    expect(withoutAssumed(kept, said)).toBe(kept);
    expect(withoutAssumed('Since your sales are steady, look at cost.', 'My sales are flat. Why is profit down?')).toContain('Since your sales');
    expect(withoutAssumed('Since costs matter, check them.', said)).toBe('Since costs matter, check them.');
  });

  it('tells the writer when the student only asked how to do better', () => {
    expect(onlyWantsMore('How can I increase the profit of my jam company?')).toBe(true);
    expect(onlyWantsMore('Profit fell 20 percent. How can I improve it?')).toBe(false);
    expect(onlyWantsMore('We are losing money. How do we grow?')).toBe(false);
    expect(onlyWantsMore('Why is profit down?')).toBe(false);
    expect(onlyWantsMore('My profit is stuck. How do I increase it?')).toBe(false);
    const hit = { lake: 'generic', sourceTitle: 'Tree', text: 'Profit is revenue minus cost.' } as any;
    const told = (q: string, earlier: any[] = [], kind: any = 'case') => askPrompt(q, [hit], earlier, kind).user.includes('has not said that anything fell');
    expect(told('How can I increase the profit of my jam company?')).toBe(true);
    expect(told('How can I increase it?', [{ id: 1, question: 'Why did my profit fall?', answer: 'A' }])).toBe(false);
    expect(told('How can I increase profit?', [], 'how-to')).toBe(false);
  });

  it('reports why people in charge did something, and still coaches on results', async () => {
    const asCase = (async () => ({ kind: 'case', searches: ['a', 'b', 'c', 'd'] })) as any;
    const why = "Why didn't the bank's board stop the fraud?";
    expect(await searchesFor(why, asCase)).toMatchObject({ kind: 'explain', searches: [why] });
    for (const q of ['Otis charges more than Mitsubishi. Why does it make less money?', 'Why did the airline lose money?', 'Why did the board let profit fall?', 'Why do my managers keep leaving?', 'What should the board do about the fraud?']) {
      expect(asksWhatHappened(q), q).toBe(false);
      expect((await searchesFor(q, asCase)).kind).toBe('case');
    }
  });

  it('puts the recommendation first when the student asks for one', () => {
    expect(asksAdvice('What would you recommend to the jam maker?')).toBe(true);
    expect(asksAdvice('How can I increase the profit of my jam company?')).toBe(false);
    expect(asksAdvice('Otis charges more than Mitsubishi. Why does it make less money?')).toBe(false);
    const hit = { lake: 'generic', sourceTitle: 'Tree', text: 'Profit is revenue minus cost.' } as any;
    const system = (q: string, kind: any) => askPrompt(q, [hit], [], kind).system;
    expect(system('What would you recommend to the jam maker?', 'case')).toContain('{ "answer": string, "thinking": string, "lesson": string, "citations"');
    expect(system('How can I increase profit?', 'case')).toContain('{ "thinking": string');
    expect(system('What would you recommend reading?', 'explain')).not.toContain('asks for a recommendation');
  });

  it('does not tell a student to undo what only the case\'s company did', () => {
    const q = 'What would you recommend to raise my profit?';
    expect(withoutUndoing('If waste is high, switch back to a stronger jar.', q)).toBe('If waste is high, switch to a stronger jar.');
    expect(withoutUndoing('Return to a stronger jar, or try moving back to glass.', q)).toBe('Use a stronger jar, or try moving to glass.');
    expect(withoutUndoing('Switch back to the old jar.', 'We changed jars and profit fell. What would you recommend?')).toBe('Switch back to the old jar.');
    for (const kept of ['Work out the return to investors.', 'Raise the return to the owner.', 'Compare the return to a safer investment.', 'Compare the return to a better investment.']) expect(withoutUndoing(kept, q)).toBe(kept);
  });

  it('sorts the question again after a failure, and keeps a case\'s facts apart even unsorted', async () => {
    let calls = 0;
    const flaky = (async () => { if (++calls === 1) throw new Error('timed out'); return { kind: 'case', searches: ['jam profit'] }; }) as any;
    expect((await searchesFor('Why is my jam profit down?', flaky)).kind).toBe('case');
    expect(calls).toBe(2);
    const failed = await searchesFor('Q', (async () => { throw new Error('timed out'); }) as any);
    expect(failed).toMatchObject({ kind: null, searches: ['Q'], failed: 'timed out' });
    const down = (async () => { throw new Error('timed out'); }) as any;
    expect(await searchesFor("My jam company's profit is falling. What should I do?", down)).toMatchObject({ kind: 'case', failed: 'timed out', searches: ["My jam company's profit is falling. What should I do?", expect.stringContaining('revenue side and cost side')] });
    expect(aboutBusiness('What did my notes say about profit?')).toBe(false);
    expect(aboutBusiness('What is a profitability tree?')).toBe(false);
    const hit = (sourceTitle: string) => ({ lake: 'generic', sourceTitle, text: 'Sales are flat.' }) as any;
    expect(askPrompt('Q', [hit(TITLE)]).system).toContain("A case's facts are not the student's");
    expect(askPrompt('Q', [hit('Pricing')]).system).not.toContain("A case's facts are not the student's");
  });

  it('does not take the checker at its word when the passages state the method', () => {
    const texts = ['Q', 'Profit is revenue minus cost.\nVolume grew 28 percent.'];
    expect(statedIn('profit = revenue minus cost', texts)).toBe(true);
    expect(statedIn('revenue minus cost', texts)).toBe(true);
    expect(statedIn('cost minus revenue as profit', texts)).toBe(true);
    expect(statedIn('the rule of 72', texts)).toBe(false);
    expect(statedIn('growing perpetuity formula', texts)).toBe(false);
    expect(statedIn('volume divided by 28 percent', texts)).toBe(false);
    expect(statedIn('', texts)).toBe(false);
  });

  it('throws an answer away only for a borrowed method, and drops a sentence with a figure from nowhere', async () => {
    const sizing = [{ sourceTitle: 'Sizing', text: 'Count salons, chairs and hours open.' }] as any;
    const steps = 'Multiply salons by chairs by hours open [1].';
    expect(withoutBorrowed(steps, 'Q', sizing)).toBe(steps);
    expect(withoutBorrowed('Use the growing perpetuity formula [1].', 'Q', sizing)).toBe('');
    const fund = 'A fund wants 20 percent a year from a company growing 10 percent. What is the most it should pay?';
    expect(withoutBorrowed('Pay five times the contribution: divide the annual contribution by the difference between the return and the growth rate (20% minus 10%) [1].', fund, sizing)).toBe('');
    const breakEven = [{ sourceTitle: 'Break-even', text: 'Break-even volume equals fixed cost divided by contribution per unit. With 6 million and 30 per unit it is 200,000 units.' }] as any;
    const rule = 'Break-even volume doubles, because it equals fixed cost divided by contribution per unit [1].';
    expect(withoutBorrowed(`${rule} If fixed cost doubles to 12 million, it becomes 400,000 units [1].\n\nCheck demand first [1].`, 'What if fixed cost doubles?', breakEven)).toBe(`${rule}\n\nCheck demand first [1].`);
    expect(withoutBorrowed('It becomes 400,000 units [1].', 'Q', breakEven)).toBe('');
    // The writer can list its sources without marking them in the text.
    const bare = (text: string) => text.replace(/ \[1\]/g, '');
    expect(withoutBorrowed(bare(`${rule} It becomes 400,000 units [1].`), 'Q', breakEven)).toBe(bare(rule));
    expect(withoutBorrowed(bare('It becomes 400,000 units [1].'), 'Q', breakEven)).toBe('');
    expect(withoutBorrowed(`${rule} It becomes 400,000 units [1].`, 'Q', breakEven, [], 'example')).toBe('');
    const chat = (async ({ system }: any) => system.startsWith('You check where')
      ? { items: [{ item: 'multiply by an unheard-of factor', quote: '' }] } : { answer: 'Multiply the zorp by the blick [1].', citations: [] }) as any;
    const result = await ask(db, 1, QUESTION, { embedder: localEmbedder, backup: null, chat, split: null, newTopic: true });
    expect(result.answer).toContain('zorp');
  });

  it('keeps an answer whose method the checker missed', async () => {
    let writes = 0;
    const chat = (async ({ system, user }: any) => {
      if (system.startsWith('You check where')) return { items: [{ item: /\[1\] (.{40})/.exec(user)![1], quote: '' }] };
      writes++;
      return { answer: 'It takes 99 years [1].', citations: [] };
    }) as any;
    const result = await ask(db, 1, QUESTION, { embedder: localEmbedder, backup: null, chat, split: null, newTopic: true });
    expect(writes).toBe(1);
    expect(result.answer).toContain('99');
  });

  it('is kept when the check itself fails', async () => {
    const chat = (async ({ system }: any) => {
      if (system.startsWith('You check where')) throw new Error('timed out');
      return { answer: 'It takes 99 years [1].', citations: [] };
    }) as any;
    expect((await ask(db, 1, QUESTION, { embedder: localEmbedder, backup: null, chat, split: null, newTopic: true })).answer).toContain('99');
  });
});

describe('general ideas', () => {
  let db: DB;
  beforeAll(async () => {
    db = openDb(':memory:');
    await seedAll(db, { embedder: localEmbedder, cachePath: null, admin: false });
  });
  const LIBRARY = { answer: 'Growth has four sources [1].', citations: [] };
  const run = (ideas: boolean, reply: any, library: any = LIBRARY) => {
    const prompts: string[] = [];
    const chat = (async ({ system, user }: any) => {
      prompts.push(`${system}\n${user}`);
      if (!system.includes('ideas from general thinking')) return library;
      if (reply instanceof Error) throw reply;
      return reply;
    }) as any;
    return ask(db, 1, 'How does a company grow?', { embedder: localEmbedder, backup: null, chat, split: null, newTopic: true, ideas }).then(result => ({ result, prompts }));
  };

  it('come only when asked for, and leave the answer as it is', async () => {
    const off = await run(false, { ideas: ['Consider who your buyers will be.'] });
    const on = await run(true, { ideas: ['Consider who your buyers will be [1].'] });
    expect(off.result.ideas).toBeNull();
    expect(off.prompts).toHaveLength(1);
    expect(on.prompts[0]).toBe(off.prompts[0]);
    expect([on.result.answer, on.result.citations]).toEqual([off.result.answer, off.result.citations]);
    expect(on.result.ideas).toEqual(['Consider who your buyers will be.']);
    expect(askHistory(db, 1)[0].ideas).toEqual(on.result.ideas);
    expect(askHistory(db, 1)[1].ideas).toBeNull();
  });

  it('drop figures and formulas, and stop at the limit', async () => {
    const many = Array.from('abcdef', c => `Consider option ${c}.`);
    const { result } = await run(true, { ideas: ['Margins are usually 20 percent.', 'Use the perpetuity formula.', 'It may cost more than the study material suggests.', 7, '', ...many] });
    expect(result.ideas).toEqual(many.slice(0, config.ask.maxIdeas));
  });

  it('keep a figure the student gave, and are not asked for on a definition', async () => {
    const calls: string[] = [];
    const chat = (async ({ system }: any) => { calls.push(system); return system.includes('ideas from general thinking') ? { ideas: ['Consider whether 30 percent is credible.', 'Consider 40 percent.'] } : LIBRARY; }) as any;
    const go = (kind: string) => ask(db, 1, 'Can we win 30 percent of the market?', { embedder: localEmbedder, backup: null, chat, split: (async () => ({ searches: ['market share'], kind })) as any, newTopic: true, ideas: true });
    expect((await go('judgement')).ideas).toEqual(['Consider whether 30 percent is credible.']);
    calls.length = 0;
    expect((await go('explain')).ideas).toEqual([]);
    expect(calls).toHaveLength(1);
  });

  it('never stand in for an answer the material does not give', async () => {
    const { result, prompts } = await run(true, { ideas: ['Consider it.'] }, { answer: '', citations: [] });
    expect(result.answeredBy).toBe('none');
    expect(result.ideas).toBeNull();
    expect(prompts).toHaveLength(1);
  });

  it('do not cost the student the answer when they fail', async () => {
    const { result } = await run(true, new Error('timed out'));
    expect(result.answer).toContain('four sources');
    expect(result.ideas).toEqual([]);
  });
});
