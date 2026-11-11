import groq from './groqClient';
import { getWeeklyCachedContent, setWeeklyCachedContent } from './weeklyContentCache';
import { themeContext } from '../data/theme';
import { sampleCards } from './sourceCards';

// Soft bias only — prompt challenges test craft, not figures. No schema change
// beyond theme_tag, no source_id, no audit. (Hard grounding is estimation + case only.)
function recentSourceContextBlock() {
  const { cards } = sampleCards(5, { mbb: 3, aipm: 1, firms: 1 });
  if (!cards.length) return '';
  return `\nRECENT SOURCE CONTEXT (for topical flavor only — do not cite or quote these):\n${cards.map(c => `- ${c.claim}`).join('\n')}\n`;
}

export async function fetchWeeklyPromptChallenges(difficulty = 'Mixed') {
  const cacheKey = `prompt_${difficulty}`;
  const cached = getWeeklyCachedContent(cacheKey);
  if (cached) return cached;

  const diffText = difficulty === 'Mixed' ? 'a mix of Easy, Medium, and Hard' : difficulty;

  try {
    const completion = await groq.chat.completions.create({
      model: 'llama-3.3-70b-versatile',
      messages: [
        {
          role: 'system',
          content: `You are an AI prompt engineering coach for MBB consulting professionals.
FACT-CHECKING RULES: All model answers must demonstrate genuinely superior prompt engineering. Rubric criteria must be concrete and objectively scorable. Expert tips must reflect real, well-documented prompt engineering practices (chain-of-thought, role-setting, CRISPE framework, etc.). Only include challenges where the model answer is clearly, verifiably better than a naive prompt.`,
        },
        {
          role: 'user',
          content: `Generate 10 unique ${diffText}-difficulty prompt engineering challenges this week.

${themeContext()}
6 of the 10 challenges should be classic MBB consulting work (market research, slide drafting, data analysis, client communication, hypothesis generation), 3 of the 10 should be AI-product-management work (writing a PRD for an AI feature, defining GenAI eval criteria, drafting an AI product GTM), and 1 of the 10 should reference another consulting firm context.
${recentSourceContextBlock()}
Return this exact JSON shape for each:
{
  "id": "groq_prompt_w_N",
  "title": "Short challenge title",
  "category": "Research" | "Analysis" | "Communication" | "Creative" | "Strategy",
  "difficulty": "Easy" | "Medium" | "Hard",
  "task": "A 2-3 sentence description of what the user needs to write a prompt for",
  "rubric": {
    "specificity": { "description": "one clause on what a strong prompt does here", "max": 5 },
    "structure": { "description": "one clause on what a strong prompt does here", "max": 5 },
    "actionability": { "description": "one clause on what a strong prompt does here", "max": 5 }
  },
  "modelPrompt": "The ideal prompt (3-6 sentences demonstrating role-setting, specific instructions, format requirements, and constraints)",
  "commonMistakes": ["Mistake 1", "Mistake 2", "Mistake 3"],
  "theme_tag": "mbb|aipm|firms"
}

Return a JSON array of 10 challenges only. No markdown, no extra text.`,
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
    console.warn('groqPromptChallenges fetch failed:', e);
    return null;
  }
}
