export const puzzles = [
  // Type A: Competitive Strategy
  {
    id: 1,
    type: 'A',
    typeLabel: 'Competitive Strategy',
    difficulty: 'Easy',
    title: "Market Entry Decision",
    scenario: "GlobalTech wants to enter the Indian cloud infrastructure market. They have three options:\n\n**Option A:** Launch with full-stack IaaS (compute, storage, networking) at 20% below AWS pricing.\n**Option B:** Partner with Reliance Jio to offer a co-branded solution targeting SMBs only.\n**Option C:** Focus exclusively on the government/defense sector with data-sovereign infrastructure.\n\nGiven constraints: budget of $200M, 3-year target to break even, team of 80 engineers.",
    options: [
      { id: 'A', text: 'Full-stack IaaS at 20% discount' },
      { id: 'B', text: 'JV with Reliance Jio for SMB market' },
      { id: 'C', text: 'Government-only sovereign cloud' }
    ],
    correctAnswer: 'C',
    explanation: "Option C is optimal. Here's the reasoning:\n\n**Against A:** Competing directly with AWS/Azure on price requires massive scale advantage they don't have. $200M can't build competing IaaS infrastructure. AWS India revenue is $2B+ — they cannot be price-competed into submission by a $200M entrant.\n\n**Against B:** JV structures are complex and slow. Reliance Jio has misaligned incentives (they'd be happy to extract technology and build their own). SMB cloud market in India has low ARPU.\n\n**For C:** Government cloud is a $5B+ opportunity (India's entire government digital infrastructure). It requires data sovereignty, which foreign hyperscalers struggle to credibly claim. 80 engineers can build focused, compliant infrastructure. Government contracts are long-term and sticky — breaking even in 3 years is plausible with 2–3 major ministry contracts.\n\n**Key insight:** When you can't win on scale, find an asymmetric niche where your constraints are actually advantages."
  },
  {
    id: 2,
    type: 'A',
    typeLabel: 'Competitive Strategy',
    difficulty: 'Medium',
    title: "Response to Disruptive Entrant",
    scenario: "You're advising the CEO of a traditional taxi company with 50,000 drivers in Delhi. Ola and Uber now have 60% market share. Your company has:\n- Brand recognition (25 years in business)\n- A fleet of 8,000 owned vehicles\n- Corporate contracts worth ₹200 Cr/year\n- An aging app (3.2 rating)\n\nWhich response strategy maximizes long-term enterprise value?\n\n**Option A:** Price war — drop fares 25% below Ola/Uber to win back market share.\n**Option B:** Double down on B2B: convert entirely to corporate contracts + airport transfers.\n**Option C:** Build a premium segment (fixed-fare, Mercedes/BMW cars) targeting SEC A customers.\n**Option D:** License the brand and owned fleet to a tech company for a rev-share deal.",
    options: [
      { id: 'A', text: 'Price war at -25% vs. Ola/Uber' },
      { id: 'B', text: 'Double down on B2B corporate' },
      { id: 'C', text: 'Build a premium segment (luxury fleet)' },
      { id: 'D', text: 'License brand + fleet to tech company' }
    ],
    correctAnswer: 'B',
    explanation: "Option B is optimal, with elements of C worth considering.\n\n**Against A:** Price wars are suicidal for a smaller player against VC-funded competitors. Ola/Uber can absorb losses longer. A price war destroys margins and doesn't fix the core competitiveness gap (technology, driver economics).\n\n**Against C:** Premium is viable but risky. The owned Mercedes/BMW fleet is expensive capex. You're now competing with Meru Cabs, premium rentals, and eventually Ola Lux. Small addressable market.\n\n**Against D:** Licensing away your brand and fleet is essentially capitulation — you lose strategic control and become dependent on a tech partner.\n\n**For B:** ₹200 Cr in corporate contracts is a genuine moat. Corporates value reliability, accountability, and invoicing — areas where gig economy players struggle. You have owned vehicles (no driver churn risk for contracts), known brand, and 25-year relationships. Double down: hire enterprise sales, build dedicated corporate app, offer SLAs.\n\n**Key principle:** Identify where your current advantages are genuinely differentiated and protect that territory rather than fighting on the competitor's terms."
  },
  {
    id: 3,
    type: 'A',
    typeLabel: 'Competitive Strategy',
    difficulty: 'Hard',
    title: "Portfolio Rebalancing Under Disruption",
    scenario: "You're a board member at IndiaCement, a cement conglomerate with:\n- Cement business: ₹8,000 Cr revenue, 18% EBITDA, mature/declining\n- Ready-mix concrete: ₹2,000 Cr, 22% EBITDA, growing\n- Building materials retail: ₹1,000 Cr, 8% EBITDA, losing share to e-commerce\n\nNew threat: Ultra-tech (competitor) is launching a digital-first 'home building platform' that packages materials + design + labor. Your board must decide on capital allocation for the next 3 years (total ₹3,000 Cr available).\n\nWhich allocation maximizes long-term value?\n**A:** 80% to cement expansion (new plant), 20% to readymix\n**B:** 50% to cement efficiency, 30% to readymix growth, 20% to digitize the retail chain\n**C:** 20% to cement (maintenance capex), 50% to readymix, 30% to building a 'home platform' competing with Ultra-tech\n**D:** Sell cement business, invest all in readymix + digital platform",
    options: [
      { id: 'A', text: 'Cement expansion 80%, readymix 20%' },
      { id: 'B', text: 'Balanced: cement 50%, readymix 30%, retail digital 20%' },
      { id: 'C', text: 'Maintenance capex cement 20%, readymix 50%, platform 30%' },
      { id: 'D', text: 'Sell cement, go all-in readymix + digital' }
    ],
    correctAnswer: 'C',
    explanation: "Option C is the best balanced strategic choice.\n\n**Against A:** Investing 80% in a mature, declining business is capital misallocation. Cement overcapacity in India is already 25–30%. Adding new capacity in a commoditizing market destroys ROIC.\n\n**Against B:** Spreading 20% on retail digitization is insufficient to build a real digital capability — it's the worst of both worlds. Retail transformation requires committed investment.\n\n**Against D:** Divesting cement before building alternative cash flow is risky. Cement funds the transformation. A portfolio with readymix + digital and no cash flow engine is dangerous.\n\n**For C:** Cement gets maintenance capex only — harvest the cash flow. Readymix gets growth capex (it's the best-performing segment). 30% (₹900 Cr) for a home platform is enough to build MVP and test the model before committing fully. This keeps strategic optionality.\n\n**Framework applied:** BCG Growth-Share Matrix. Cement = cash cow (harvest). Readymix = star (invest). Platform = question mark (test, then decide). Building materials retail = dog (rationalize)."
  },

  // Type B: Logic Grids
  {
    id: 4,
    type: 'B',
    typeLabel: 'Logic Grid',
    difficulty: 'Easy',
    title: "Consulting Staffing Puzzle",
    scenario: "Four McKinsey consultants — Alice, Ben, Carlos, and Diana — are assigned to four projects this month: Retail, Healthcare, Energy, and Fintech. Each works in a different city: Mumbai, Delhi, Bangalore, Hyderabad.\n\nClues:\n1. Alice is not in Mumbai or Delhi.\n2. The consultant on the Retail project is in Delhi.\n3. Ben is working on the Energy project.\n4. Carlos is in Mumbai.\n5. Diana is not working on Healthcare or Fintech.\n6. The Healthcare consultant is in Mumbai.\n7. Ben is not in Bangalore.\n\nWho is working on which project in which city?",
    type_specific: 'grid',
    entities: ['Alice', 'Ben', 'Carlos', 'Diana'],
    attributes: {
      projects: ['Retail', 'Healthcare', 'Energy', 'Fintech'],
      cities: ['Mumbai', 'Delhi', 'Bangalore', 'Hyderabad']
    },
    solution: {
      Alice: { project: 'Fintech', city: 'Bangalore' },
      Ben: { project: 'Energy', city: 'Hyderabad' },
      Carlos: { project: 'Healthcare', city: 'Mumbai' },
      Diana: { project: 'Retail', city: 'Delhi' }
    },
    explanation: "Step-by-step deduction:\n\n1. **Ben → Energy** (Clue 3); **Carlos → Mumbai** (Clue 4).\n2. Diana is not on Healthcare or Fintech (Clue 5), and Energy is Ben's → **Diana → Retail**, which puts her **in Delhi** (Clue 2).\n3. The Healthcare consultant is in Mumbai (Clue 6), and Carlos is the only one there → **Carlos → Healthcare**. The last project, Fintech, goes to **Alice**.\n4. Alice is not in Mumbai or Delhi (Clue 1) → Bangalore or Hyderabad. Ben is not in Bangalore (Clue 7) → **Ben → Hyderabad**, **Alice → Bangalore**.\n\n**Key skill:** anchor the direct assignments first (Ben, Carlos), then use elimination on the most-constrained person (Diana)."
  },
  {
    id: 5,
    type: 'B',
    typeLabel: 'Logic Grid',
    difficulty: 'Medium',
    title: "BCG Office Assignment",
    scenario: "Five BCG partners — Raj, Priya, Sam, Meera, and Arjun — are being assigned to five new client offices in different cities: Singapore, London, Dubai, São Paulo, and Sydney. Each partner has a specialty: Digital, Operations, M&A, Strategy, and Sustainability.\n\nClues:\n1. Raj is going to either Singapore or Dubai.\n2. The Sustainability partner is going to São Paulo.\n3. Priya's specialty is M&A.\n4. Meera is going to London.\n5. The Digital partner is not going to Dubai or Sydney.\n6. Sam's specialty is Sustainability.\n7. Arjun is not going to Singapore or Dubai.\n8. The Strategy partner is going to London.\n\nMatch each partner to their city and specialty.",
    type_specific: 'grid',
    entities: ['Raj', 'Priya', 'Sam', 'Meera', 'Arjun'],
    attributes: {
      specialties: ['Digital', 'Operations', 'M&A', 'Strategy', 'Sustainability'],
      cities: ['Singapore', 'London', 'Dubai', 'São Paulo', 'Sydney']
    },
    solution: {
      Raj: { specialty: 'Digital', city: 'Singapore' },
      Priya: { specialty: 'M&A', city: 'Dubai' },
      Sam: { specialty: 'Sustainability', city: 'São Paulo' },
      Meera: { specialty: 'Strategy', city: 'London' },
      Arjun: { specialty: 'Operations', city: 'Sydney' }
    },
    explanation: "Solving step by step:\n\n1. **Priya → M&A** (Clue 3), **Sam → Sustainability** (Clue 6) → **São Paulo** (Clue 2), **Meera → London** (Clue 4).\n2. The Strategy partner is in London (Clue 8) → **Meera → Strategy**.\n3. Raj and Arjun split Digital and Operations. Digital can't be in Dubai or Sydney (Clue 5), but Arjun can ONLY be in Dubai or Sydney (Clue 7) → **Arjun → Operations**, **Raj → Digital**.\n4. Raj is in Singapore or Dubai (Clue 1); Digital can't be in Dubai (Clue 5) → **Raj → Singapore**. Arjun avoids Dubai (Clue 7) → **Arjun → Sydney**, leaving **Priya → Dubai**.\n\n**Key skill:** cross-constraint elimination — Arjun's city restriction combined with Digital's city restriction forces both specialties at once."
  },

  // Type C: Game Theory
  {
    id: 6,
    type: 'C',
    typeLabel: 'Game Theory',
    difficulty: 'Medium',
    title: "Pricing War Nash Equilibrium",
    scenario: "Two competing airlines — IndiGo and SpiceJet — are setting prices for the Mumbai-Delhi route. Each can choose High Price (₹6,000) or Low Price (₹3,500).\n\nThe payoff matrix (monthly profit in Cr) is:\n\n|  | SpiceJet: High | SpiceJet: Low |\n|--|--|--|\n| **IndiGo: High** | IndiGo: 40, SpiceJet: 35 | IndiGo: 10, SpiceJet: 55 |\n| **IndiGo: Low** | IndiGo: 50, SpiceJet: 12 | IndiGo: 25, SpiceJet: 22 |\n\nQuestions:\n1. What is IndiGo's dominant strategy (if any)?\n2. What is SpiceJet's dominant strategy (if any)?\n3. What is the Nash Equilibrium?\n4. Is this outcome Pareto optimal?",
    options: [
      { id: 'A', text: 'Nash Equilibrium: Both High Price (40, 35)' },
      { id: 'B', text: 'Nash Equilibrium: Both Low Price (25, 22)' },
      { id: 'C', text: 'Nash Equilibrium: IndiGo Low, SpiceJet High (50, 12)' },
      { id: 'D', text: 'No Nash Equilibrium exists' }
    ],
    correctAnswer: 'B',
    explanation: "**Analysis:**\n\n**IndiGo's dominant strategy:**\n- If SpiceJet plays High: IndiGo gets 40 (High) or 50 (Low) → Low is better\n- If SpiceJet plays Low: IndiGo gets 10 (High) or 25 (Low) → Low is better\n- **IndiGo's dominant strategy: Low Price** (always better regardless of SpiceJet)\n\n**SpiceJet's dominant strategy:**\n- If IndiGo plays High: SpiceJet gets 35 (High) or 55 (Low) → Low is better\n- If IndiGo plays Low: SpiceJet gets 12 (High) or 22 (Low) → Low is better\n- **SpiceJet's dominant strategy: Low Price** (always better regardless of IndiGo)\n\n**Nash Equilibrium:** Both play Low Price → (25, 22). Neither can unilaterally deviate to improve their payoff.\n\n**Is this Pareto Optimal?** NO. Both playing High Price (40, 35) makes BOTH airlines better off than (25, 22). This is the classic Prisoner's Dilemma — rational individual decisions lead to a collectively suboptimal outcome.\n\n**Real-world insight:** This is exactly why airlines engage in price-fixing cartels or capacity discipline. The Nash Equilibrium of a fare war destroys value for the entire industry. Airlines use public capacity announcements and pricing transparency (through GDS systems) as coordination mechanisms."
  },
  {
    id: 7,
    type: 'C',
    typeLabel: 'Game Theory',
    difficulty: 'Hard',
    title: "Strategic Entry Deterrence",
    scenario: "Walmart India is deciding whether to enter a regional grocery market currently dominated by DMart. DMart must decide whether to accommodate Walmart or fight aggressively.\n\nPayoffs (annual profit in ₹Cr):\n- If Walmart Stays Out: DMart = 400, Walmart = 0\n- If Walmart Enters and DMart Accommodates: DMart = 200, Walmart = 150\n- If Walmart Enters and DMart Fights (price war): DMart = 50, Walmart = -80\n\nDMart claims it will 'fight to the death' if Walmart enters. Should Walmart believe this threat?\n\nNow suppose DMart can invest ₹500 Cr in capacity expansion before Walmart decides. After expansion:\n- If Walmart Enters and DMart Fights: DMart = 120 (losses reduced), Walmart = -100\n\nDoes the capacity investment change the credibility of the threat?",
    options: [
      { id: 'A', text: "Yes, DMart's threat is credible both before and after investment" },
      { id: 'B', text: "DMart's initial threat is not credible; after investment it becomes credible" },
      { id: 'C', text: "DMart's threat is never credible regardless of investment" },
      { id: 'D', text: "Walmart should enter regardless because first-mover advantage matters" }
    ],
    correctAnswer: 'B',
    explanation: "**Without investment — threat is NOT credible:**\n\nDMart says 'I'll fight if you enter.' But if Walmart enters:\n- DMart fighting: 50\n- DMart accommodating: 200\n\nDMart prefers accommodating (200 > 50). The fight threat is therefore non-credible — it's a bluff. Walmart should enter and expect accommodation.\n\n**With ₹500 Cr capacity investment:**\n\nNow DMart has sunk ₹500 Cr (irreversible commitment). This changes the calculus:\n- After investment, fighting only gets 120 (losses), but NOT fighting means DMart has wasted ₹500 Cr and still gets accommodating payoff\n- The capacity investment signals low marginal cost of fighting (higher utilization can sustain a price war)\n- More importantly: the investment changes Walmart's math. Entering now faces a committed fighter.\n\nWalmart's expected value from entering = -100 (fight). Since -100 < 0, Walmart stays out.\n\n**Key insight:** DMart uses a commitment device (irreversible investment) to make its threat credible. This is classic Schelling strategy — restricting your own future options can STRENGTHEN your strategic position.\n\n**Real examples:** Amazon's warehouse buildout (pre-committing to logistics dominance), Walmart's rapid store rollout in a new market, airline hub expansion to crowd out competitors."
  },

  // Type D: Pattern Recognition
  {
    id: 8,
    type: 'D',
    typeLabel: 'Pattern Recognition',
    difficulty: 'Easy',
    title: "Anomaly in SaaS Metrics",
    scenario: "A SaaS company's quarterly dashboard shows these metrics:\n\n| Quarter | MRR (₹Cr) | Churn Rate | New Customers | NPS |\n|---------|-----------|------------|---------------|-----|\n| Q1 | 12.4 | 2.1% | 145 | 62 |\n| Q2 | 14.1 | 2.3% | 167 | 58 |\n| Q3 | 16.8 | 2.0% | 189 | 71 |\n| Q4 | 17.2 | 4.8% | 201 | 69 |\n\nWhat is the anomaly, and what is the most likely explanation?",
    options: [
      { id: 'A', text: 'The MRR growth slowing in Q4 — competition is increasing' },
      { id: 'B', text: 'Churn spike in Q4 (4.8% vs ~2% trend) — major product or service issue' },
      { id: 'C', text: 'NPS dropped in Q2 but recovered — seasonal effect' },
      { id: 'D', text: 'New customers growing each quarter — no anomaly, all looks healthy' }
    ],
    correctAnswer: 'B',
    explanation: "The Q4 churn spike from ~2% to 4.8% is the critical anomaly — it's more than DOUBLE the established baseline and represents the single largest deviation from trend.\n\n**Why it's serious:**\n- A 4.8% monthly churn = 56% annual churn → the company would lose more than half its customer base in a year if this continues\n- MRR growth slowed despite record new customer acquisition (201 new customers)\n- NPS stayed relatively stable (69 vs 71 in Q3) — suggesting the issue may be sudden, not a gradual experience decline\n\n**Likely explanations:**\n1. **A large customer (whale) churned** — one ₹2Cr/month customer leaving creates a 4.8% churn spike\n2. **Pricing change** — a new pricing tier triggered contract non-renewals\n3. **Competitor offer** — a rival launched a free migration offer or aggressive pricing\n4. **Product issue** — a Q4 release introduced bugs that broke enterprise workflows\n\n**Diagnostic next steps:** Decompose churn by customer size (was it 1 whale or 50 SMBs?), look at common churn reasons from exit surveys, check if churn concentrated in one segment or product line.\n\n**Key skill:** In messy data, find the metric that breaks from its own trend — that's where the story lives."
  },
  {
    id: 9,
    type: 'D',
    typeLabel: 'Pattern Recognition',
    difficulty: 'Medium',
    title: "Predict the Next Quarter",
    scenario: "An Indian retail chain reports these same-store sales growth figures:\n\nQ1 2022: +18%\nQ2 2022: +22%\nQ3 2022: +15%\nQ4 2022: +8%\nQ1 2023: +11%\nQ2 2023: +14%\nQ3 2023: +9%\nQ4 2023: +3%\nQ1 2024: +5%\nQ2 2024: +8%\nQ3 2024: +??%\n\nWhat pattern do you see and what is your best estimate for Q3 2024?",
    options: [
      { id: 'A', text: 'No clear pattern; estimate ~10% based on Q2 recovery' },
      { id: 'B', text: 'Seasonal pattern — Q3 underperforms Q2 each year; estimate +2 to +4%' },
      { id: 'C', text: 'Long-term deceleration — estimate negative growth (-1% to -3%)' },
      { id: 'D', text: 'Mean reversion — estimate return to +15% as base effects normalize' }
    ],
    correctAnswer: 'B',
    explanation: "**Pattern identified: Seasonal oscillation overlaid on structural deceleration.**\n\n**Seasonal pattern:**\n- Q3 consistently underperforms Q2 in the same year:\n  - 2022: Q2=22%, Q3=15% → Q3 is 7pp below Q2\n  - 2023: Q2=14%, Q3=9% → Q3 is 5pp below Q2\n  - 2024: Q2=8%, so Q3 estimated ~3–5pp below = **+3% to +5%**\n\n**Structural deceleration:**\n- Each year's peak is lower: 2022 peak=22%, 2023 peak=14%, 2024 peak so far=8%\n- This suggests competitive pressure or base effect normalization post-COVID bounce\n\n**Best estimate for Q3 2024: ~+2% to +4%**\n\n**Why the other options are wrong:**\n- A: Ignores the clear seasonal pattern\n- C: The deceleration is real but not yet negative — positive base effects still support some growth\n- D: Mean reversion at 15% ignores the structural factors driving the slowdown\n\n**Consulting skill applied:** Always look for seasonality AND underlying trend separately. A Q3 miss vs. Q2 isn't necessarily alarming if the year-over-year comparison holds — always decompose into structural vs. cyclical."
  },
  {
    id: 10,
    type: 'D',
    typeLabel: 'Pattern Recognition',
    difficulty: 'Hard',
    title: "The Hidden Bottleneck",
    scenario: "A manufacturing plant has this production data across its 5 production stations (units processed per hour):\n\n| Station | Mon | Tue | Wed | Thu | Fri |\n|---------|-----|-----|-----|-----|-----|\n| A (Input) | 120 | 118 | 121 | 119 | 120 |\n| B (Mach.) | 115 | 114 | 116 | 113 | 115 |\n| C (Assem.)| 85 | 86 | 84 | 87 | 85 |\n| D (QC) | 85 | 86 | 84 | 87 | 85 |\n| E (Output)| 82 | 81 | 83 | 80 | 82 |\n\nTotal capacity: 120 units/hour. Actual output: ~82 units/hour (68% utilization). Where is the bottleneck and what is causing the output loss?",
    options: [
      { id: 'A', text: 'Station B is the bottleneck — it loses 5 units vs. Station A' },
      { id: 'B', text: 'Station C is the bottleneck — throughput drops sharply from B to C' },
      { id: 'C', text: 'Station E is the bottleneck — final output is lowest' },
      { id: 'D', text: 'Stations A and B are wasting capacity sending more than C can handle' }
    ],
    correctAnswer: 'B',
    explanation: "**Station C is the clear bottleneck.**\n\n**Analysis:**\n- A→B drop: 120→115 = -5 units/hr loss (small loss, possibly buffer/transition)\n- B→C drop: 115→85 = **-30 units/hr loss** (massive constraint — 26% throughput loss!)\n- C→D: 85→85 (identical — D mirrors C, meaning D is constrained by C's output)\n- D→E: 85→82 (small final loss, possibly inspection failures or packaging)\n\n**Key insight:** Stations C and D have identical output every single day. This is suspicious — it means D is pacing exactly to C's output (constraint-constrained), not to its own capacity.\n\n**Root cause hypothesis:** Station C (Assembly) has:\n- A capacity-constrained machine (can only handle 85 units/hr)\n- A labor constraint (only enough operators for 85/hr)\n- A design constraint (assembly step takes fixed time of 42 seconds per unit)\n\n**Theory of Constraints application:** The ENTIRE plant's output is limited by Station C. Stations A and B are operating above the system's capacity — they're just building WIP inventory in front of C, wasting energy and creating clutter.\n\n**Recommendation:** Focus 100% of improvement resources on Station C. Adding capacity anywhere else has ZERO impact on output until C is fixed."
  },
  {
    id: 11,
    type: 'A',
    typeLabel: 'Competitive Strategy',
    difficulty: 'Easy',
    title: "First-Mover vs. Fast-Follower",
    scenario: "A mid-size Indian pharma company is evaluating two strategic options:\n\n**Option A (First-Mover):** Be the first Indian company to launch a biosimilar version of a blockbuster cancer drug. Requires ₹800 Cr investment over 3 years, high regulatory risk, but potential for premium pricing (30% above generic) and market leadership.\n\n**Option B (Fast-Follower):** Wait 18 months for a competitor to establish market acceptance, then enter with a superior manufacturing process that cuts production cost by 22%. Requires ₹400 Cr, lower regulatory risk, but will face price competition from the pioneer.\n\nGiven the company has ₹1,200 Cr available and is B2B (sells to hospitals, not patients directly), which strategy maximizes shareholder value?",
    options: [
      { id: 'A', text: 'First-Mover (Option A) — premium positioning and market leadership' },
      { id: 'B', text: 'Fast-Follower (Option B) — lower risk and cost advantage' },
      { id: 'C', text: 'Both simultaneously with ₹1,200 Cr total budget' },
      { id: 'D', text: 'Neither — biosimilars are too risky for a mid-size company' }
    ],
    correctAnswer: 'B',
    explanation: "**Fast-Follower (Option B) is the superior strategy in this specific context.**\n\n**Key contextual factors that matter:**\n1. **B2B dynamics:** Hospitals buy on formulary committees that evaluate price/clinical equivalence. Being first doesn't create consumer brand loyalty — it just establishes clinical evidence that fast-followers can reference.\n\n2. **Cost advantage is durable:** A 22% manufacturing cost advantage in pharma (where cost + margin structure drives hospital procurement) is a sustainable competitive moat.\n\n3. **Regulatory risk asymmetry:** The first-mover bears all clinical trial and regulatory pathway costs. The fast-follower can reference the pioneer's clinical data in many jurisdictions.\n\n4. **Capital efficiency:** ₹400 Cr vs ₹800 Cr leaves ₹800 Cr for additional pipeline development. Two products built with ₹1,200 Cr beats one flagship.\n\n**When to be a First-Mover (not applicable here):** Consumer markets with brand loyalty (FMCG, tech), winner-take-all network effects, or regulatory exclusivity periods (like orphan drug status).\n\n**Real examples:** Samsung vs. Apple — Apple invents categories, Samsung fast-follows at lower cost and captures volume. Cipla's biosimilar strategy has historically been fast-follower with manufacturing excellence."
  },
  {
    id: 12,
    type: 'C',
    typeLabel: 'Game Theory',
    difficulty: 'Easy',
    title: "Auction Strategy — Dominant Bidding",
    scenario: "Three consulting firms are bidding on a government contract worth ₹100 Cr to the winner. The sealed-bid auction awards to the highest bidder, who receives contract value minus their bid (net profit).\n\nEach firm has a private cost estimate:\n- Firm A: ₹60 Cr (they need ₹60 Cr to deliver)\n- Firm B: ₹55 Cr\n- Firm C: ₹70 Cr\n\nFirm B's strategist asks: 'What should we bid?'\n\nAssume: No collusion, no information about competitors' costs, and each firm bids to maximize expected profit.",
    options: [
      { id: 'A', text: 'Bid ₹55 Cr (their true cost) to ensure they win' },
      { id: 'B', text: 'Bid ₹99 Cr to maximize profit if they win' },
      { id: 'C', text: "Bid between ₹55 Cr and ₹99 Cr based on their belief about competitors' costs" },
      { id: 'D', text: 'Bid ₹54 Cr (below cost) to definitely win and recover through scope creep' }
    ],
    correctAnswer: 'C',
    explanation: "**Option C is correct — optimal bidding is between cost and maximum.**\n\n**Logic:**\n- Bidding below cost (D): Guaranteed loss. Irrational unless scope creep is certain — too risky.\n- Bidding at cost (A): Wins the contract but earns zero profit. Pointless.\n- Bidding max (B): Wins only if competitors somehow bid even higher. Very unlikely.\n\n**Optimal bid for Firm B:**\nFirm B wants to maximize: P(win) × (Bid - ₹55 Cr)\n\nAs Firm B raises its bid:\n- Profit-per-win increases\n- Probability of winning decreases\n\nOptimal bid depends on beliefs about A and C's costs. Since Firm B knows their own cost is ₹55 Cr (lower than likely competitors), they have a cost advantage. They should bid:\n- Above ₹55 Cr (capture profit)\n- Below ₹70 Cr (Firm C's cost — Firm C can't profitably bid above this)\n- Estimate: If A and C are roughly symmetric, Firm B should bid ~₹62–68 Cr\n\n**Revenue equivalence theorem:** In symmetric IPV auctions, the optimal strategy is to bid your true value minus expected gains — in practice, bid based on competitors' probable costs + a margin that wins.\n\n**Real consulting insight:** This is why consulting RFPs have price + technical scores. Pure price auctions create incentives to bid below cost and recover through change orders."
  },
  {
    id: 13,
    type: 'B',
    typeLabel: 'Logic Grid',
    difficulty: 'Hard',
    title: "Strategy Project Allocation",
    scenario: "Six McKinsey senior managers — Aisha, Blake, Chen, Divya, Erik, and Fatima — must be assigned to six simultaneous projects: Retail, Healthcare, Energy, Fintech, Manufacturing, and Education. Each is in a different time zone for global coverage: IST, EST, PST, CET, AEST, JST.\n\nClues:\n1. Aisha is NOT on the Retail or Manufacturing project.\n2. The Fintech project lead must be in EST or CET time zone.\n3. Blake is in AEST.\n4. Chen is working on the Energy project.\n5. The Healthcare project lead is in IST.\n6. Divya is in CET.\n7. Chen is in JST.\n8. The Education project lead is NOT Aisha or Divya.\n9. Fatima is on the Retail project.\n10. The Manufacturing project lead is in PST.\n\nMatch each person to their project and time zone.",
    type_specific: 'grid',
    entities: ['Aisha', 'Blake', 'Chen', 'Divya', 'Erik', 'Fatima'],
    attributes: {
      projects: ['Retail', 'Healthcare', 'Energy', 'Fintech', 'Manufacturing', 'Education'],
      timezones: ['IST', 'EST', 'PST', 'CET', 'AEST', 'JST']
    },
    solution: {
      Aisha: { project: 'Healthcare', timezone: 'IST' },
      Blake: { project: 'Education', timezone: 'AEST' },
      Chen: { project: 'Energy', timezone: 'JST' },
      Divya: { project: 'Fintech', timezone: 'CET' },
      Erik: { project: 'Manufacturing', timezone: 'PST' },
      Fatima: { project: 'Retail', timezone: 'EST' }
    },
    explanation: "**Step-by-step:**\n1. **Fatima → Retail** (Clue 9); **Chen → Energy** (Clue 4) **in JST** (Clue 7); **Blake → AEST** (Clue 3); **Divya → CET** (Clue 6).\n2. Blake (AEST) can't lead Fintech (needs EST/CET, Clue 2), Healthcare (IST, Clue 5) or Manufacturing (PST, Clue 10) → **Blake → Education** (consistent with Clue 8).\n3. Divya (CET) can't lead Healthcare (IST) or Manufacturing (PST) → **Divya → Fintech** (CET satisfies Clue 2).\n4. Aisha can't do Manufacturing (Clue 1) → **Aisha → Healthcare → IST** (Clue 5). **Erik → Manufacturing → PST** (Clue 10).\n5. The last time zone, **EST, goes to Fatima**.\n\n**Key skill:** time-zone constraints eliminate projects person-by-person — start with the most-constrained (Blake)."
  },
  {
    id: 14,
    type: 'D',
    typeLabel: 'Pattern Recognition',
    difficulty: 'Medium',
    title: "Market Share Dynamics",
    scenario: "Four telecom operators' quarterly market share (%) over 2 years:\n\n| Quarter | Jio | Airtel | Vi | BSNL |\n|---------|-----|--------|----|-----------|\n| Q1'22 | 35.2 | 28.1 | 25.4 | 11.3 |\n| Q2'22 | 36.8 | 28.9 | 23.8 | 10.5 |\n| Q3'22 | 38.4 | 29.7 | 22.1 | 9.8 |\n| Q4'22 | 39.9 | 30.6 | 20.4 | 9.1 |\n| Q1'23 | 41.2 | 31.4 | 18.9 | 8.5 |\n| Q2'23 | 42.6 | 32.3 | 17.2 | 7.9 |\n| Q3'23 | 43.8 | 33.1 | 15.8 | 7.3 |\n| Q4'23 | 44.9 | 33.8 | 14.6 | 6.7 |\n\nWhat are the key strategic insights from this data?",
    options: [
      { id: 'A', text: 'Jio is winning; everyone else should exit the market' },
      { id: 'B', text: 'Jio and Airtel are both growing; Vi and BSNL are losing to both — a structural market consolidation' },
      { id: 'C', text: 'The market is zero-sum, so Jio gains = Airtel + Vi + BSNL losses' },
      { id: 'D', text: 'Vi and BSNL should merge to compete with Jio and Airtel' }
    ],
    correctAnswer: 'B',
    explanation: "**Option B captures the most complete strategic insight.**\n\n**Pattern analysis:**\n\n**Jio:** Growing consistently +1.2–1.6 pp/quarter — aggressive market capture\n**Airtel:** Growing +0.7–0.9 pp/quarter — methodically gaining share from weaker players\n**Vi:** Declining -1.2–1.6 pp/quarter — bleeding subscribers at an accelerating rate\n**BSNL:** Declining -0.6–0.8 pp/quarter — slow but consistent erosion\n\n**Key insights:**\n1. **Duopoly formation:** Jio + Airtel control 78.7% of market by Q4'23. In 18 months, they've added ~9.3 percentage points combined. This is textbook market consolidation.\n\n2. **Vi's trajectory is terminal:** At current pace, Vi drops below 10% by Q2'24. Without capital infusion (they've been seeking ₹20,000 Cr), they face spectrum non-renewal risk. Their customer losses are likely mid-to-high ARPU segments (churning to Airtel) — devastating for revenue.\n\n3. **Prediction:** At Q4'24 rate: Jio ~47%, Airtel ~36%, Vi ~10%, BSNL ~5% → effective duopoly.\n\n4. **Why C is incomplete:** Yes, market is zero-sum in subscribers, but not in revenue (if Airtel captures Vi's high-ARPU customers, the revenue pool shifts disproportionately).\n\n5. **Why D is wrong:** A Vi-BSNL merger creates a zombie entity — combined share of ~18% declining. Merging two weak positions doesn't create a strong one without massive capital injection and operational overhaul."
  },
  {
    id: 15,
    type: 'A',
    typeLabel: 'Competitive Strategy',
    difficulty: 'Hard',
    title: "Platform vs. Pipeline Business Decision",
    scenario: "A ₹3,000 Cr Indian logistics company operates a 'pipeline' model: owns 800 trucks, 12 warehouses, employs 5,000 drivers directly. Margins: 8% EBITDA.\n\nA startup competitor operates a platform model: zero owned assets, 50,000 drivers as gig workers, 200 warehouse partners. They've grown 300% in 2 years.\n\nThe logistics company's board is debating:\n\n**Option A:** Become a platform (sell trucks, terminate employment contracts, build tech to aggregate gig drivers). Risk: existing drivers will sue, brand trust will erode.\n\n**Option B:** Build a 'hybrid' model — keep owned fleet for premium B2B, add a platform layer for surplus capacity.\n\n**Option C:** Acquire the startup (currently valued at ₹1,500 Cr) and let it operate independently.\n\n**Option D:** Ignore the platform model — emphasize quality, reliability, and enterprise SLAs as differentiators.",
    options: [
      { id: 'A', text: 'Full platform transformation (sell assets, go asset-light)' },
      { id: 'B', text: 'Hybrid model — premium owned fleet + platform layer' },
      { id: 'C', text: 'Acquire the startup at ₹1,500 Cr valuation' },
      { id: 'D', text: 'Ignore platform trend; double down on quality/reliability' }
    ],
    correctAnswer: 'B',
    explanation: "**Option B (Hybrid) is the optimal strategy given the constraints and context.**\n\n**Against A (Full platform):** Transforming from a pipeline to platform requires:\n1. Firing 5,000 employees → massive legal and reputational cost in India\n2. Liquidating ₹1,500–2,000 Cr in fixed assets in a distressed sale\n3. Building tech from scratch against a funded startup with a 2-year head start\nThis is a burning the boats strategy that destroys near-term value and has high execution risk.\n\n**Against C (Acquire startup):** ₹1,500 Cr is 50% of the parent company's revenue — a massive bet. Startups in logistics with 300% growth are often burning cash. Post-acquisition integration (culture, tech stack, compensation) is extremely hard. The startup's gig driver network may not survive acquisition uncertainty.\n\n**Against D (Ignore):** The Innovator's Dilemma tells us this strategy leads to disruption. Platform economics (marginal cost → 0 as scale grows) will eventually undercut pipeline models on price in non-differentiated segments.\n\n**For B (Hybrid):** \n- Owned fleet serves high-reliability enterprise contracts (the moat)\n- Platform layer captures overflow demand and geographic expansion without capex\n- Keeps current drivers employed (no legal risk)\n- Builds tech capabilities gradually\n- Revenue diversification with lower capex intensity\n\n**This is exactly how Maersk, FedEx, and UPS have responded to platform competitors — maintain premium branded fleet, add platform/marketplace for commoditized segments.**"
  }
];
