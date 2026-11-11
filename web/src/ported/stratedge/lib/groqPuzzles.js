import groq from './groqClient';
import { getWeeklyCachedContent, setWeeklyCachedContent } from './weeklyContentCache';
import { themeContext, skillTagInstruction } from '../data/theme';
import { sampleCards } from './sourceCards';

// Soft bias only — puzzles test structure and craft, not figures. No schema
// change, no source_id, no audit: just nudge topical relevance toward what the
// user actually just ingested. (Hard grounding is estimation + case only.)
function recentSourceContextBlock() {
  const { cards } = sampleCards(5, { mbb: 3, aipm: 1, firms: 1 });
  if (!cards.length) return '';
  return `\nRECENT SOURCE CONTEXT (for topical flavor only — do not cite or quote these):\n${cards.map(c => `- ${c.claim}`).join('\n')}\n`;
}

const FALLBACK_PUZZLES = [
  {
    id: "fallback_1", title: "The Market Entry Dilemma",
    scenario: "A mid-sized consumer goods company is considering entering the Indian market with $50M. Options: direct distribution (high control, slow), local distributor partnership (faster, less control), or acquiring a small local brand (expensive, immediate presence). Market grows 15% annually but 3 incumbents hold 70% share.",
    options: [{id:"A",text:"Direct distribution — full control"},{id:"B",text:"Acquire a local brand"},{id:"C",text:"Partner with local distributor"},{id:"D",text:"Delay entry"}],
    correct: "C", framework: "Market Entry", difficulty: "medium",
    explanation: "Partnering balances speed and capital efficiency. Direct distribution is too slow; acquisition risk is high in an unfamiliar market; delay cedes first-mover advantage.",
  },
  {
    id: "fallback_2", title: "The Nash Equilibrium Airline",
    scenario: "Two airlines on the same route: both high = $10M each; both cut = $4M each; one cuts while other holds = $14M vs $1M. They decide simultaneously.",
    options: [{id:"A",text:"Both keep prices high"},{id:"B",text:"Both cut prices — Nash Equilibrium"},{id:"C",text:"One cuts, one holds"},{id:"D",text:"They alternate cutting"}],
    correct: "B", framework: "Game Theory", difficulty: "medium",
    explanation: "Cutting dominates regardless of opponent's move (14>10 if other holds; 4>1 if other cuts). Both cutting is the Nash Equilibrium despite being Pareto inferior.",
  },
  {
    id: "fallback_3", title: "The Segmentation Trap",
    scenario: "A SaaS company: Enterprise (20% of customers, 70% revenue, 5% support tickets), Mid-Market (50%, 25%, 35%), SMB (30%, 5%, 60%). Must invest in exactly one segment's experience.",
    options: [{id:"A",text:"Enterprise — protect revenue base"},{id:"B",text:"Mid-Market — best ROI opportunity"},{id:"C",text:"SMB — they need the most help"},{id:"D",text:"Invest equally across all"}],
    correct: "B", framework: "Customer Segmentation", difficulty: "medium",
    explanation: "Mid-Market has 25% revenue but 35% ticket burden — poor ROI indicating unmet needs and upside. Enterprise is satisfied (5% tickets, 70% revenue). SMB has low revenue per ticket.",
  },
  {
    id: "fallback_4", title: "The Loyalty Program Trap",
    scenario: "An airline has 10M loyalty members. Top-tier (1%) generate 40% of revenue and are 5× more price-sensitive to loyalty value changes than economy flyers. Considering cutting redemption value 30%.",
    options: [{id:"A",text:"Cut points for all equally"},{id:"B",text:"Cut economy points only — protect top-tier"},{id:"C",text:"Don't cut — risk outweighs savings"},{id:"D",text:"Eliminate program entirely"}],
    correct: "B", framework: "Revenue Protection", difficulty: "hard",
    explanation: "Top-tier members drive 40% of revenue and are most sensitive. Cutting their benefits risks catastrophic revenue loss. Economy flyers are less sensitive and less valuable individually.",
  },
  {
    id: "fallback_5", title: "The Competitor's Zero-Fee Move",
    scenario: "Your regional bank client learns a competitor launches zero-fee checking next month. Fee revenue = $40M/year. Uncontested, competitor captures ~30% of retail customers. Your client has 4 weeks.",
    options: [{id:"A",text:"Match zero-fee immediately"},{id:"B",text:"Do nothing — loyalty protects base"},{id:"C",text:"Launch premium checking with superior benefits"},{id:"D",text:"Acquire the competitor pre-launch"}],
    correct: "C", framework: "Competitive Response", difficulty: "hard",
    explanation: "Matching destroys $40M revenue. Loyalty alone can't counter a free offer. Acquisition in 4 weeks is impossible. Premium tier retains high-value, service-first customers while conceding price-sensitive ones.",
  },
];

export async function fetchWeeklyPuzzles(difficulty = 'Mixed') {
  const cacheKey = `puzzles_${difficulty}`;
  const cached = getWeeklyCachedContent(cacheKey);
  if (cached) return cached;

  const diffText = difficulty === 'Mixed' ? 'a mix of Easy, Medium, and Hard' : difficulty;

  try {
    const completion = await groq.chat.completions.create({
      model: 'llama-3.3-70b-versatile',
      messages: [
        {
          role: 'system',
          content: `You are a strategy puzzle designer for MBB consulting interview prep.
FACT-CHECKING RULES: Every puzzle must have one objectively correct answer that is defensible with consulting logic. Game theory puzzles must cite correct equilibrium concepts. Market strategy puzzles must reflect real business dynamics. Before finalizing each puzzle, verify: (1) the correct answer is unambiguous, (2) the explanation correctly applies the stated framework, (3) distractors are plausible but clearly wrong. Only include puzzles where you are 100% confident in the correct answer.`,
        },
        {
          role: 'user',
          content: `Generate 10 unique ${diffText}-difficulty strategy and logic puzzles for this week's prep sessions.

${themeContext()}
Mix puzzle types: 6 of the 10 classic MBB puzzle types (competitive strategy, game theory dilemmas, market entry decisions, pricing logic, organizational design), 3 of the 10 AI-product-strategy dilemmas (build-vs-buy a model, AI feature prioritization, GenAI pricing/packaging), and 1 of the 10 referencing another consulting firm context.
${recentSourceContextBlock()}
Return this exact JSON shape for each:
{
  "id": "groq_puzzle_w_N",
  "title": "Short title",
  "scenario": "3-5 sentence business scenario with specific numbers/context",
  "options": [
    {"id": "A", "text": "Option A"},
    {"id": "B", "text": "Option B"},
    {"id": "C", "text": "Option C"},
    {"id": "D", "text": "Option D"}
  ],
  "correct": "B",
  "explanation": "2-3 sentences explaining why this is correct and what consulting principle applies",
  "workedSolution": [
    {"step": "Short step name", "detail": "1-2 sentences of reasoning for this step", "math": "the real arithmetic for this step, e.g. 14 > 10 and 4 > 1, or omit/empty string for non-quantitative puzzles"}
  ],
  "whyWrong": [
    {"option": "A", "why": "one sentence on why this option fails here"},
    {"option": "C", "why": "one sentence on why this option fails here"},
    {"option": "D", "why": "one sentence on why this option fails here"}
  ],
  "keyPrinciple": "One sentence naming the transferable consulting/strategy principle this puzzle teaches",
  "framework": "Game Theory | Market Entry | Pricing Strategy | AI Product Strategy | etc.",
  "difficulty": "Easy" | "Medium" | "Hard",
  "type": "A",
  "typeLabel": "Competitive Strategy",
  "skills": ["structuring"],
  "theme_tag": "mbb|aipm|firms"
}

WORKED SOLUTION RULES: "workedSolution" must have 3-6 steps walking from the scenario's given facts to the correct answer, showing real arithmetic in "math" wherever the puzzle involves numbers (payoffs, revenue, shares, etc.) — never hand-wave a number that appears in the scenario. "whyWrong" must cover every option that is NOT "correct", one entry each.

${skillTagInstruction()}
Return a JSON array of 10 puzzles only. No markdown, no extra text.`,
        },
      ],
      temperature: 0.8,
    });

    const raw = completion.choices[0]?.message?.content?.trim();
    const clean = raw.replace(/^```json\n?/, '').replace(/\n?```$/, '').trim();
    const data = JSON.parse(clean);
    setWeeklyCachedContent(cacheKey, data);
    return data;
  } catch (e) {
    console.warn('groqPuzzles fetch failed:', e);
    return FALLBACK_PUZZLES;
  }
}

// Legacy daily fetch — redirect to weekly
export { fetchWeeklyPuzzles as fetchDailyPuzzles };
