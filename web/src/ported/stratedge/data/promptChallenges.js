export const promptChallenges = [
  {
    id: 1,
    difficulty: 'Easy',
    category: 'Research',
    title: "Competitive Analysis Request",
    task: "You need a competitive analysis of the Indian electric vehicle market for a client considering entry. The analysis should cover market size, key players, competitive dynamics, and entry barriers.",
    rubric: {
      specificity: { description: "Defines scope (India EV market), time horizon, output format, and specific dimensions required", max: 5 },
      structure: { description: "Uses role-setting, specifies format (table/sections), defines what to include and exclude", max: 5 },
      actionability: { description: "Output would be directly usable in a consulting deliverable without further editing", max: 5 }
    },
    modelPrompt: `You are a senior strategy analyst at a top-3 management consulting firm.

Conduct a comprehensive competitive analysis of the Indian electric vehicle (EV) market as of 2024, structured for use in a client strategy presentation.

Please provide:
1. **Market Overview** — Current market size (₹Cr and units), 5-year CAGR, and segment breakdown (2W, 3W, 4W, commercial)
2. **Competitive Landscape** — For each of the top 5 players (Tata Motors, Ola Electric, Ather, MG Motor, Mahindra), provide: market share, key product lines, pricing range, and distinctive strategy
3. **Competitive Dynamics** — Identify the 3 key competitive battlegrounds (e.g., battery technology, charging infrastructure, software/OTA)
4. **Entry Barriers** — Rate and explain 4-5 structural barriers (capital intensity, regulation, technology, distribution) on a High/Medium/Low scale
5. **Strategic Implications** — 2-3 bullet points on what a new entrant must do to win

Format: Use headers, bullet points, and tables where appropriate. Target length: 600-800 words. Assume the reader is an MBA-level strategy professional.`,
    commonMistakes: [
      "Generic request without specifying India or EV segment",
      "No format specification — leads to unstructured wall of text",
      "Missing role-setting — misses consulting context and tone",
      "No length or audience guidance",
      "Doesn't specify what dimensions to cover"
    ]
  },
  {
    id: 2,
    difficulty: 'Easy',
    category: 'Analysis',
    title: "Data Interpretation for Client",
    task: "A client's sales data shows a 23% drop in Q3 vs Q2. You need to analyze this and provide structured hypotheses about what could have caused the decline.",
    rubric: {
      specificity: { description: "Provides context about what industry/business and specifies the type of analysis needed", max: 5 },
      structure: { description: "Uses a structured thinking framework (MECE, issue tree) in the prompt request", max: 5 },
      actionability: { description: "Results in hypotheses that can be directly tested with data", max: 5 }
    },
    modelPrompt: `You are a McKinsey engagement manager known for structured problem-solving.

A mid-size Indian FMCG company (₹500 Cr annual revenue, primarily sells packaged food in urban markets) has experienced a 23% QoQ decline in sales from Q2 to Q3 2024.

Using a MECE framework, generate a structured set of hypotheses for what caused this decline.

Structure your response as an issue tree with:
**Level 1:** Revenue decline is due to (a) Volume decline OR (b) Price/mix decline OR (c) Both
**Level 2:** For each Level 1 branch, list 3-4 specific, testable sub-hypotheses
**Level 3:** For each hypothesis, specify: (i) the data you would need to test it, (ii) where to get that data, and (iii) the expected directional impact if confirmed

Constraints:
- All hypotheses must be mutually exclusive and collectively exhaustive
- Prioritize hypotheses by likelihood (High/Medium/Low probability) with brief reasoning
- Include both internal (company-driven) and external (market-driven) hypotheses
- Do NOT include generic filler hypotheses — every hypothesis must be specific and falsifiable

Output format: Structured outline with clear hierarchy. Target: 15-20 total hypotheses across all levels.`,
    commonMistakes: [
      "No industry or business context provided",
      "Asking for 'analysis' without specifying the analytical framework",
      "No specification of what 'testable' means",
      "Missing MECE requirement — leads to overlapping hypotheses",
      "No prioritization instruction"
    ]
  },
  {
    id: 3,
    difficulty: 'Medium',
    category: 'Communication',
    title: "Executive Recommendation Memo",
    task: "You've completed a 6-week strategy study for a client. The CEO needs a 1-page executive memo recommending whether to enter the Indonesian market. Structure the prompt to generate a board-ready document.",
    rubric: {
      specificity: { description: "Specifies the client situation, decision, format constraints (1-page, board-ready), and what evidence to reference", max: 5 },
      structure: { description: "Uses a consulting memo structure (situation, complication, recommendation, evidence, risks)", max: 5 },
      actionability: { description: "Output requires minimal editing before sending to a CEO", max: 5 }
    },
    modelPrompt: `You are a BCG partner preparing a CEO-level recommendation memo.

Context: You have completed a 6-week market entry study for a large Indian pharmaceutical company (₹8,000 Cr revenue, strong position in branded generics). The key findings are:
- Indonesia's pharmaceutical market: $8.2B, growing at 9% CAGR
- Current market leaders: Kimia Farma (local), Kalbe Farma (local), Novartis, Pfizer
- Recommended entry mode: Partnership with a local distributor, followed by brownfield acquisition in Year 3
- Investment required: $120M over 3 years
- Expected IRR: 18-22% over 7-year horizon
- Key risks: Regulatory approval timeline (18-24 months), currency risk, local partner reliability

Write a 1-page executive recommendation memo to the CEO with this structure:
1. **Situation** (2 sentences): Current state of the company's international strategy
2. **Complication** (2-3 sentences): Why this decision is needed now and what's at stake
3. **Recommendation** (1 bold sentence): Clear "we recommend" statement
4. **Supporting Evidence** (3 bullet points, each ≤25 words): The three most compelling data points
5. **Key Risks & Mitigations** (2 risks, each with a mitigation)
6. **Immediate Next Steps** (3 actions with owners and timelines)

Tone: Executive, direct, confident. No hedging language. Avoid jargon. Assume CEO has 3 minutes to read this.`,
    commonMistakes: [
      "Not specifying the memo format (SCQA, situation-complication-recommendation)",
      "No word/length constraints",
      "Not providing context data to work with",
      "Missing tone/audience specification",
      "No instruction on what 'board-ready' means"
    ]
  },
  {
    id: 4,
    difficulty: 'Medium',
    category: 'Research',
    title: "Industry Deep Dive",
    task: "You need to quickly understand the Indian quick-commerce (10-minute delivery) industry for a new engagement. Design a prompt that gives you a comprehensive but concise industry primer.",
    rubric: {
      specificity: { description: "Specifies which dimensions of the industry to cover and what level of depth", max: 5 },
      structure: { description: "Uses a clear sectional structure and specifies the analytical lenses to apply", max: 5 },
      actionability: { description: "Output is usable as a first briefing document for a consulting team", max: 5 }
    },
    modelPrompt: `Act as a senior research analyst at a strategy consulting firm.

Prepare a 90-minute rapid industry primer on India's quick-commerce (q-commerce) industry — defined as grocery and essentials delivery in under 15 minutes via dark stores.

Structure the primer using these five analytical lenses:

1. **Market Mechanics** (What): Market size (₹Cr, 2024E), unit economics (avg order value, contribution margin, dark store economics), and penetration vs. traditional grocery

2. **Competitive Map** (Who):
   - Create a 2x2 matrix: X-axis = geographic reach, Y-axis = product breadth
   - Place Blinkit, Zepto, Swiggy Instamart, BigBasket Now on this matrix
   - For each: parent company, funding raised, estimated GMV, key differentiator

3. **Value Chain** (How): Map the q-commerce value chain from sourcing → dark store → last-mile → customer. Identify where most value is created and destroyed.

4. **Unit Economics Deep Dive** (Math): Model a representative dark store:
   - Revenue assumptions: orders/day, AOV
   - Cost structure: rent, dark store staff, rider costs, packaging, platform fees
   - Show path to dark store profitability

5. **Strategic Outlook** (So what):
   - 3 ways the competitive landscape could evolve by 2027
   - 2 potential new entrants (who and why)
   - 1 existential threat to the entire model

Output constraints: Use tables and bullet points. No prose paragraphs. Target: 700 words. Use Indian market data (₹, Indian companies).`,
    commonMistakes: [
      "Asking for 'quick commerce overview' without specifying India",
      "No analytical framework specified",
      "No output format guidance",
      "Missing specific companies to analyze",
      "No depth calibration (how detailed should it be)"
    ]
  },
  {
    id: 5,
    difficulty: 'Hard',
    category: 'Analysis',
    title: "Financial Model Assumptions",
    task: "You need AI to help build the key assumptions for a 5-year financial model for a SaaS company. The assumptions must be consultant-grade, cited, and defensible.",
    rubric: {
      specificity: { description: "Specifies the exact model structure, time horizon, and which assumptions are needed", max: 5 },
      structure: { description: "Requests assumptions by category with clear format and citation requirements", max: 5 },
      actionability: { description: "Output can be plugged directly into an Excel financial model", max: 5 }
    },
    modelPrompt: `You are a CFO-level financial modeler.

Generate consultant-grade model assumptions for a 5-year financial model (FY2025–FY2029) for an Indian B2B SaaS company with these current characteristics:
- Product: Project management software for construction companies
- Current ARR: ₹12 Cr
- Customers: 84 (all SMBs in India)
- Average Contract Value: ₹14.3 lakh/year
- Net Revenue Retention: 112%
- CAC Payback: 18 months
- Sales team: 6 AEs, 2 SDRs

For each assumption category below, provide:
- **Base Case** (most likely scenario)
- **Bear Case** (-20% from base)
- **Bull Case** (+20% from base)
- **Rationale** (1 sentence explaining the assumption driver)
- **Benchmark Source** (what comparable company or industry data supports this)

Assumption Categories:
1. ARR Growth Rate (annual)
2. Net Revenue Retention Rate
3. Average Contract Value growth (annual)
4. New Logo Growth Rate (annual)
5. Gross Margin
6. Sales & Marketing as % of Revenue
7. R&D as % of Revenue
8. G&A as % of Revenue
9. CAC Payback Period (months)
10. Churn Rate (monthly)

Format: Provide as a table. All monetary figures in ₹ Crore. Include a 3-sentence executive summary of the growth story implied by the base case assumptions.`,
    commonMistakes: [
      "Asking for 'financial model assumptions' without specifying the company type or current metrics",
      "No scenario structure (base/bear/bull) requested",
      "Missing benchmark/citation requirement",
      "No specific assumption categories listed",
      "No format specification (table vs prose)"
    ]
  },
  {
    id: 6,
    difficulty: 'Easy',
    category: 'Creative',
    title: "Interview Preparation Stories",
    task: "You need help preparing McKinsey PEI (Personal Experience Interview) stories. Generate a prompt that creates compelling, structured behavioral interview stories.",
    rubric: {
      specificity: { description: "Specifies the exact PEI dimensions, format (STAR/SOAR), and level of detail required", max: 5 },
      structure: { description: "Uses the McKinsey PEI framework explicitly and requests specific story elements", max: 5 },
      actionability: { description: "Stories can be told directly in an interview with minimal memorization overhead", max: 5 }
    },
    modelPrompt: `You are a former McKinsey interviewer who has conducted 200+ PEI (Personal Experience Interview) assessments.

I need help developing a strong PEI story for the "Personal Impact" dimension. My raw experience is:

"During my summer internship at a manufacturing company, I noticed that the quality control team was manually recording defect data in Excel spreadsheets. I created a simple dashboard in Google Sheets that automated the reporting and reduced their weekly reporting time from 6 hours to 45 minutes. The operations manager presented this to the VP of Manufacturing."

Using this experience as the base, write a PEI story that:

1. **Follows SOAR structure** — Situation (30 sec), Obstacle (20 sec), Action (60 sec), Result (20 sec)

2. **Hits these McKinsey PEI criteria for Personal Impact**:
   - Clear evidence of influencing without authority
   - Demonstration of initiative beyond the role scope
   - Measurable, specific outcome
   - Learning or reflection component

3. **Language requirements**:
   - First-person, conversational but professional
   - No consulting jargon
   - Each sentence ≤20 words (for easy memorization)
   - Total length: 250-300 words (2-minute telling)

4. **Include**:
   - 2 follow-up questions an interviewer would ask + ideal 1-sentence answers
   - 1 "what would you do differently" reflection

Output: Full story in SOAR format, then follow-up Q&A.`,
    commonMistakes: [
      "Not providing any base experience — the AI will hallucinate a story",
      "No PEI dimension specified (Leadership, Impact, Entrepreneurship all differ)",
      "Missing the STAR/SOAR format requirement",
      "No length guidance — interview stories need precise timing",
      "No follow-up questions requested"
    ]
  },
  {
    id: 7,
    difficulty: 'Medium',
    category: 'Analysis',
    title: "Market Sizing Methodology",
    task: "You need to market-size the pet care industry in India. Design a prompt that generates a rigorous, bottoms-up market sizing with clear methodology.",
    rubric: {
      specificity: { description: "Specifies the market to size, methodology type (top-down vs bottom-up), and granularity required", max: 5 },
      structure: { description: "Requests the chain of logic explicitly with assumptions made visible", max: 5 },
      actionability: { description: "Output includes numbers that can be cited in a client presentation", max: 5 }
    },
    modelPrompt: `You are a strategy consultant who specializes in consumer market sizing.

Conduct a rigorous bottom-up market sizing of India's pet care industry (all segments: food, accessories, veterinary services, grooming, pet insurance, boarding). Data year: 2024.

Use a bottom-up approach with this structure:

**STEP 1: PET POPULATION ESTIMATE**
- Start from India's urban household count (use census-based estimate)
- Apply pet ownership penetration rate by city tier (Tier 1/2/3 separately)
- Estimate pet type mix (dogs, cats, birds, fish, others)
- Show: Total pets by type in India

**STEP 2: SPEND PER PET BY SEGMENT**
For each pet type and each care segment, estimate annual spend:
- Present as a table: Rows = Pet Type (Dog, Cat, Other), Columns = Spend Category
- Include: Food, Vet, Grooming, Accessories, Boarding, Insurance
- Provide Low/Mid/High spending tiers

**STEP 3: MARKET SIZE CALCULATION**
- Multiply: Pets (by type) × Annual spend (weighted by tier)
- Segment totals and TOTAL addressable market

**STEP 4: SANITY CHECKS**
- Top-down cross-check: Use India's total retail market × pet category share
- Comparable market benchmarks: Pet care as % of GDP in US, China, Southeast Asia

**FORMAT REQUIREMENTS:**
- Show every calculation clearly (not just final numbers)
- All numbers in ₹ Crore
- Explicitly state all assumptions and their sources/rationale
- Flag the 3 highest-uncertainty assumptions
- Conclude with: TAM, SAM (urban, organized), SOM (for a new D2C pet food brand)`,
    commonMistakes: [
      "Not specifying top-down vs bottom-up methodology",
      "No format specification (the chain of calculations will be hidden)",
      "Not requesting assumption transparency",
      "Missing sanity check instruction",
      "Not defining TAM/SAM/SOM distinction"
    ]
  },
  {
    id: 8,
    difficulty: 'Hard',
    category: 'Research',
    title: "Due Diligence Checklist",
    task: "A PE firm needs a commercial due diligence checklist for evaluating a SaaS company. Design a prompt that generates a comprehensive, prioritized CDD framework.",
    rubric: {
      specificity: { description: "Specifies the deal type, company stage, and what dimensions the CDD must cover", max: 5 },
      structure: { description: "Requests a prioritized, hierarchical checklist with clear categories", max: 5 },
      actionability: { description: "Output can be used directly as a workplan for a CDD engagement", max: 5 }
    },
    modelPrompt: `You are a managing partner at a Big 4 commercial due diligence practice.

Generate a comprehensive commercial due diligence (CDD) framework for a private equity firm evaluating a potential growth equity investment ($50M) in an Indian B2B SaaS company with these characteristics:
- Sector: HR-Tech (payroll + compliance SaaS)
- ARR: ₹40 Cr, growing 55% YoY
- Customers: 320 SMBs (avg contract: ₹12.5L/year)
- Geography: India-only for now
- Business model: Annual subscription, 3-year contracts, ~70% renewal rate

Structure the CDD framework across these 8 workstreams. For each workstream:
1. **Objective** (what we're trying to prove or disprove)
2. **Key Questions** (4-6 specific, investigative questions)
3. **Data Sources** (where to get the evidence — management, third parties, databases)
4. **Red Flags** (specific signals that would kill the deal or reduce valuation)
5. **Priority** (Critical/Important/Nice-to-Have)

**Workstreams:**
1. Market Size & Growth
2. Competitive Position & Moat
3. Customer Quality & Cohort Analysis
4. Product & Technology Assessment
5. Go-to-Market Engine
6. Revenue Quality & Financial Validation
7. Management Team & Organizational Capability
8. Regulatory & Compliance Risk

Additional requirements:
- Include a summary "Investment Thesis Scorecard" at the end: 10 binary yes/no questions that determine whether to proceed to final LOI
- Highlight the 3 questions that are most likely to be deal-breakers in this specific deal
- Format: Use headers, sub-bullets, and tables where useful. Target: 1,200-1,500 words.`,
    commonMistakes: [
      "Generic 'due diligence checklist' without specifying deal type",
      "No company context provided",
      "Missing the 'red flags' dimension — most critical for PE use",
      "No prioritization between workstreams",
      "Missing the investment thesis / go/no-go framing"
    ]
  },
  {
    id: 9,
    difficulty: 'Easy',
    category: 'Communication',
    title: "Slide Deck Narrative",
    task: "You need to create the narrative for a 10-slide strategy presentation recommending market exit from a declining segment.",
    rubric: {
      specificity: { description: "Specifies the audience, recommendation, number of slides, and narrative arc", max: 5 },
      structure: { description: "Uses the Pyramid Principle or a clear storyline framework", max: 5 },
      actionability: { description: "Slide titles and supporting messages can be directly used to create the deck", max: 5 }
    },
    modelPrompt: `You are a McKinsey partner who uses the Pyramid Principle and Barbara Minto's story framework to build consulting presentations.

Design the narrative architecture for a 10-slide strategy presentation to a Fortune 500 board of directors. The recommendation: Exit the company's legacy print media business (currently ₹800 Cr revenue, 4% EBITDA, declining 12% annually) to focus capital on the growing digital media segment (₹300 Cr, 22% EBITDA, growing 40% annually).

For each of the 10 slides, provide:
1. **Slide Title** (action-oriented, not descriptive — tells the story, not just the topic)
2. **Horizontal Message** (the 1-sentence key takeaway of this slide)
3. **Supporting Points** (3 bullets that prove the horizontal message)
4. **Evidence Type** (what type of data/exhibit belongs here: chart, table, photo, quote)
5. **Transition** (1 sentence connecting this slide to the next)

Narrative arc requirements:
- Slides 1-3: Situation and Complication (why we must act)
- Slides 4-6: Options Considered and Rejected (show we were thorough)
- Slides 7-8: The Recommendation and Why It Wins
- Slides 9-10: Implementation and Call to Action

Additional requirements:
- Every slide title must start with an active verb (e.g., "Digital growth demands," "Print losses accelerate")
- The story must flow so board members who only read slide titles can understand the recommendation
- Include 1 "so what" statement per slide in the horizontal message
- Audience: CFO, CEO, and non-executive board members with financial but not media expertise`,
    commonMistakes: [
      "Not specifying Pyramid Principle or slide narrative structure",
      "Generic 'presentation outline' request",
      "No audience specification",
      "Missing the transition requirement — slides become disconnected",
      "Not requiring action-oriented slide titles"
    ]
  },
  {
    id: 10,
    difficulty: 'Medium',
    category: 'Creative',
    title: "Strategic Framework Creation",
    task: "You need to create a proprietary 2x2 strategic framework for assessing AI readiness in traditional industries. Design a prompt that generates a novel, defensible framework.",
    rubric: {
      specificity: { description: "Specifies what the framework should capture, the axes, and how it will be used", max: 5 },
      structure: { description: "Requests the framework components, quadrant definitions, and application criteria", max: 5 },
      actionability: { description: "Framework can be presented to a client and used to assess their position", max: 5 }
    },
    modelPrompt: `You are a McKinsey Digital partner who builds proprietary analytical frameworks for C-suite strategy presentations.

Create a novel 2x2 strategic framework for assessing AI readiness and strategic urgency in traditional (non-tech) industries. The framework will be used by McKinsey consultants to quickly assess a client's starting position and recommended response.

Framework design requirements:

**AXES DESIGN:**
- X-axis: Define the dimension and what "Low" vs "High" means with concrete criteria (3 measurable indicators for each end)
- Y-axis: Define the dimension and what "Low" vs "High" means with concrete criteria (3 measurable indicators for each end)
- Axes must be: independent of each other, measurable, and actionable (i.e., a company can move along the axis)

**QUADRANT DEFINITIONS:** For each of the 4 quadrants:
- Memorable name (2-3 words, e.g., "AI Laggard", "Digital Sprinter")
- Strategic profile description (what type of company lands here)
- Urgency level (Critical/High/Medium/Low — time to act)
- Primary strategic recommendation (1-2 sentences)
- Representative example (a real company that fits this quadrant)

**FRAMEWORK VALIDATION:**
- Place these 5 real companies on the framework and justify: Indian Railways, HDFC Bank, Hindustan Unilever, Tata Steel, Bajaj Auto
- Identify the 3 key variables that determine axis position
- Explain what a company in the "worst" quadrant should do in the first 90 days

**OUTPUT FORMAT:**
- Describe the visual 2x2 with labeled axes and quadrants
- Then provide all quadrant details in a structured table
- End with: "Axis scoring rubric" — a simple 5-point scale for each axis`,
    commonMistakes: [
      "Not specifying what the axes should measure (most critical)",
      "Not requiring concrete criteria for scoring",
      "No example companies to validate the framework",
      "Missing the application/action component",
      "Not specifying visual format — AI will write prose instead of 2x2"
    ]
  },
  {
    id: 11,
    difficulty: 'Hard',
    category: 'Analysis',
    title: "Scenario Planning Exercise",
    task: "Lead a scenario planning exercise for a global consulting firm's India strategy team. They need to understand how AI will reshape the Indian consulting market by 2030.",
    rubric: {
      specificity: { description: "Specifies the time horizon, uncertainty dimensions, scenario count, and deliverable format", max: 5 },
      structure: { description: "Uses a formal scenario planning methodology (2 critical uncertainties, 4 scenarios)", max: 5 },
      actionability: { description: "Scenarios are specific enough to derive implications and strategic options", max: 5 }
    },
    modelPrompt: `You are a Shell scenario planning veteran applying your methodology to strategy consulting.

Conduct a scenario planning exercise for a global management consulting firm's India leadership team. Time horizon: 2030. Question: "How will AI reshape the Indian management consulting market?"

**PHASE 1: UNCERTAINTY IDENTIFICATION**
Identify the 2 most critical and uncertain macro forces that will determine the future landscape. For each:
- What is the uncertainty?
- What are the two extreme outcomes?
- Why is this uncertain (vs. trends we can predict)?

**PHASE 2: FOUR SCENARIOS**
Using the 2x2 of your 2 critical uncertainties, create 4 distinct scenarios:
For each scenario:
1. **Name** (evocative, memorable — e.g., "The Algorithm Era")
2. **Narrative** (200-word story set in 2030 describing what happened)
3. **Indian Consulting Market Size** (₹Cr estimate with rationale)
4. **Winners & Losers** (which firms/models thrive or die)
5. **Client Behavior** (how do clients procure and use consulting differently)
6. **Key Leading Indicators** (3 early signals this scenario is unfolding, detectable by 2026)

**PHASE 3: IMPLICATIONS**
For the consulting firm:
- Identify 3 strategic moves that are robust across ALL 4 scenarios ("no-regret moves")
- Identify 2 moves that are only attractive in specific scenarios ("big bets")
- Identify 1 move to avoid regardless of scenario ("traps")

**PHASE 4: EARLY WARNING SYSTEM**
Create a monitoring table:
- 10 leading indicators to track quarterly
- For each: what it measures, data source, threshold that signals a scenario shift

Format: Structured report with named sections. Use the 2x2 visual description, then detail each scenario separately. Total target: 1,500 words.`,
    commonMistakes: [
      "Not using the 2 critical uncertainties methodology",
      "Creating scenarios that aren't truly distinct",
      "No leading indicators — scenarios become academic",
      "Missing the 'robust strategies' synthesis",
      "No time horizon specified"
    ]
  },
  {
    id: 12,
    difficulty: 'Hard',
    category: 'Communication',
    title: "C-Suite Difficult Message",
    task: "You need to craft a message telling a CEO that their flagship product strategy is fundamentally flawed based on your firm's findings. Design the prompt to generate a diplomatically firm recommendation.",
    rubric: {
      specificity: { description: "Specifies the relationship context, evidence base, and communication objective", max: 5 },
      structure: { description: "Uses the 'situation-complication-resolution' or similar structure for difficult messages", max: 5 },
      actionability: { description: "Message is deliverable exactly as written without causing defensive shutdown", max: 5 }
    },
    modelPrompt: `You are a senior McKinsey partner who must deliver difficult findings to a strong-willed CEO who has personally championed the strategy you're about to critique.

Context:
- The CEO has been publicly committed to a "super-app" strategy for 2 years
- Your firm's 12-week analysis has found: the strategy is unlikely to succeed because the company lacks 3 critical capabilities (product development velocity, data infrastructure, third-party partnership capacity)
- The CEO's equity compensation is tied to the super-app's success
- The working relationship must continue — you have a 3-year engagement contract
- You need to deliver this in a 15-minute verbal debrief, followed by a 1-page written summary

Write:

**PART 1: VERBAL DEBRIEF SCRIPT (10 minutes)**
Draft the actual words you would say, structured as:
- Opening (acknowledge the strategy's ambition and intent: 1 min)
- Situation framing (what you set out to examine: 1 min)
- Finding 1 (the hardest truth, delivered first — the "burning platform": 3 min)
- Supporting findings 2 and 3 (evidence that corroborates: 3 min)
- Constructive pivot (reframe as "how to win, not whether to try": 2 min)

Requirements for the script:
- Never use the word "wrong" or "failure"
- Every critique must be paired with a path forward
- The CEO should leave feeling challenged but not attacked
- Include ONE moment of validation (something the CEO got right that you're building on)

**PART 2: WRITTEN SUMMARY (1 page)**
Follow the "Message House" structure:
- Top: One overarching message (the "so what")
- Middle: Three supporting pillars (key findings)
- Bottom: Evidence for each pillar (2 data points per pillar)

Tone: Senior partner level — direct, respectful, solutions-oriented.`,
    commonMistakes: [
      "Not providing the context (who is the relationship, what's at stake)",
      "No communication format specified (verbal vs written)",
      "Missing the emotional intelligence requirement (CEO is defensive)",
      "No structure framework requested",
      "Not specifying the tone balance (diplomatically firm, not aggressive)"
    ]
  },
  {
    id: 13,
    difficulty: 'Medium',
    category: 'Creative',
    title: "Consulting Deliverable Design",
    task: "You need to design a consulting 'leave-behind' document — a 2-page value proposition for your firm's AI advisory services targeting Indian CFOs.",
    rubric: {
      specificity: { description: "Specifies the target audience, format constraints, key messages, and use case", max: 5 },
      structure: { description: "Requests a specific document structure appropriate for CFO audience", max: 5 },
      actionability: { description: "Document is usable for client outreach without redesign", max: 5 }
    },
    modelPrompt: `You are a BCG partner creating a sales enablement document for the firm's GenAI advisory practice.

Design a 2-page "leave-behind" document for Indian CFOs exploring GenAI implementation in their finance function. This will be used by BCG partners in executive meetings.

**PAGE 1: THE CFO'S PROBLEM (left brain — facts and logic)**
Structure:
- Headline: A data-driven statement about the problem (e.g., "Finance functions spend X% of time on...")
- 3 pain points with supporting statistics (sourced from real surveys if possible)
- A visual: Describe a "before/after" process comparison (BCG would create this as a flow diagram)
- A provocation question: One question that makes a CFO think differently about their situation

**PAGE 2: BCG'S APPROACH + PROOF (right brain — aspiration and proof)**
Structure:
- Headline: The outcome BCG delivers (not the service — the client outcome)
- BCG's differentiated approach: 3 points that distinguish BCG from McKinsey/Accenture in this space
- Client proof points: 3 anonymized case examples with: (a) challenge, (b) BCG's intervention, (c) quantified outcome
- Clear CTA (Call to Action): What should the CFO do next?

**COPY GUIDELINES:**
- No consulting jargon (avoid: leverage, synergies, holistic, robust)
- Every statistic must be plausible and citable
- Reading time: Under 3 minutes
- Tone: Peer-to-peer (CFO talking to CFO), not sales-y
- Every sentence must earn its place — no filler

**OUTPUT:** Write the actual copy for both pages, labeling each section. Include suggestions for visual elements (described, not drawn).`,
    commonMistakes: [
      "Not specifying the target audience (CFO vs CEO vs board vs procurement)",
      "No page/format constraints",
      "Missing the tone specification (sales-y vs peer-to-peer)",
      "No visual element direction",
      "Not specifying what differentiates this from competitors"
    ]
  },
  {
    id: 14,
    difficulty: 'Easy',
    category: 'Research',
    title: "Quick Market Intelligence",
    task: "You have 20 minutes to brief a partner on the Indian logistics market before a client call. Design a prompt for maximum information density.",
    rubric: {
      specificity: { description: "Specifies the time constraint, audience level, and exact dimensions needed", max: 5 },
      structure: { description: "Requests information in the fastest-to-digest format for a time-pressured reader", max: 5 },
      actionability: { description: "Partner can walk into the call prepared without needing to do additional research", max: 5 }
    },
    modelPrompt: `Act as an expert research analyst. I have 20 minutes before a client call on the Indian logistics sector.

Generate a RAPID FIRE market brief — optimized for speed of consumption, not completeness.

FORMAT REQUIREMENTS (strictly follow):
- Use ONLY bullet points and short tables
- No sentences longer than 15 words
- No paragraph prose
- Bold the single most important fact in each section

CONTENT SECTIONS:

**⚡ 5 FAST FACTS** (the 5 stats a consultant MUST know before any logistics discussion)

**📊 MARKET SNAPSHOT**
| Metric | Value | Source/Year |
| Market size | | |
| Growth rate | | |
| Organized vs unorganized split | | |
| Top 3 players + market share | | |

**🔥 TOP 3 DISRUPTIONS RIGHT NOW** (what's happening in the last 12 months that matters)

**💰 MONEY FLOW** (where PE/VC is investing and why)

**⚠️ 3 THINGS TO WATCH** (risks or uncertainties that could change the narrative)

**🤝 CLIENT SAVVY** (1 question you can ask the client that shows deep sector knowledge)

Total length: Fit on ONE scrollable screen. Prioritize recency (2023-2024 data). Flag any statistic you're uncertain about.`,
    commonMistakes: [
      "Not specifying the time pressure and resulting format requirements",
      "Asking for 'logistics market overview' — too broad, wrong format",
      "Missing the 'speed of consumption' instruction",
      "No instruction to flag uncertain data",
      "Not asking for the 'client savvy question' — most valuable part for prep"
    ]
  },
  {
    id: 15,
    difficulty: 'Hard',
    category: 'Analysis',
    title: "Strategy Memo Under Constraints",
    task: "Simulate a McKinsey problem-solving test: write a strategy memo in 30 minutes with only secondary data. Design the prompt to generate the most realistic practice test scenario.",
    rubric: {
      specificity: { description: "Specifies the exact test constraints, available data, and evaluation criteria", max: 5 },
      structure: { description: "Creates a realistic, complete problem scenario with all relevant facts provided", max: 5 },
      actionability: { description: "Prompt generates a realistic practice test that mirrors actual consulting analytical tests", max: 5 }
    },
    modelPrompt: `You are designing a McKinsey Problem Solving Test (PST) practice scenario for an MBA candidate.

Create a complete, self-contained analytical challenge that simulates the McKinsey written case exercise.

**SCENARIO SETUP:**
Generate a realistic business situation for an Indian company with these parameters:
- Industry: Consumer goods or retail (familiar to most MBAs)
- Problem: A clear strategic decision that requires quantitative and qualitative analysis
- Time limit: 30 minutes
- Available data: Must include AT LEAST: 3 charts, 2 tables, and 5 relevant facts the candidate must use

**SCENARIO COMPONENTS TO GENERATE:**

1. **Context Brief** (100 words): Company background, current situation, and the specific question they must answer

2. **Data Exhibits** (describe 3 charts and 2 tables with realistic numbers):
   - Chart 1: Market trend data (line chart description with data points)
   - Chart 2: Competitive benchmarking (bar chart description)
   - Chart 3: Financial performance over 4 years (waterfall or bar chart)
   - Table 1: Customer segmentation data
   - Table 2: Operational metrics by region

3. **The Question** (1-2 sentences): The specific recommendation they must make with a word limit of 400 words

4. **Evaluation Rubric** (what a perfect answer includes):
   - Quantitative: 3 calculations that must appear
   - Structural: Framework that must be applied
   - Recommendation: Specificity and defensibility criteria

5. **MODEL ANSWER** (400-word response that would score 9/10):
   Written in structured memo format with clear recommendation supported by data

Include: One deliberate "red herring" in the data that an undisciplined candidate will chase but a strong candidate will recognize and set aside.`,
    commonMistakes: [
      "Not providing the data exhibits — candidate is left to make up data",
      "No model answer to learn from",
      "Question too vague — doesn't mirror McKinsey's specific question framing",
      "Missing the red herring (critical for teaching analytical discipline)",
      "No evaluation rubric — candidate doesn't know what good looks like"
    ]
  },
];
