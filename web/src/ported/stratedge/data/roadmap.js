export const roadmapData = {
  phases: [
    {
      id: 1,
      name: 'Foundation Sprint',
      theme: 'Build the Base',
      days: '1–30',
      color: 'teal',
      weeks: [
        {
          id: 'w1',
          label: 'Week 1–2',
          theme: 'Structured Problem Solving',
          tasks: [
            { id: 'w1t1', text: 'Learn MECE framework — practice decomposing 1 business problem/day into issue trees' },
            { id: 'w1t2', text: 'Study Profitability framework: Revenue & Cost tree, key metrics, common scenarios' },
            { id: 'w1t3', text: 'Study Market Entry framework: attractiveness, competitive landscape, entry mode, execution' },
            { id: 'w1t4', text: 'Study M&A framework: strategic rationale, synergies, valuation, integration risks' },
            { id: 'w1t5', text: 'Study Pricing framework: customer WTP, competitive pricing, price architecture, elasticity' },
            { id: 'w1t6', text: 'Read Case in Point — Chapters 1–5 (framework fundamentals)' },
            { id: 'w1t7', text: 'Daily drill: Pick one business headline, decompose into an issue tree in 5 minutes' },
          ]
        },
        {
          id: 'w2',
          label: 'Week 3–4',
          theme: 'AI Product & Data Literacy',
          tasks: [
            { id: 'w2t1', text: "Complete Andrew Ng's 'AI for Everyone' — all 4 modules (Coursera, free audit)" },
            { id: 'w2t2', text: 'AI PM fundamentals: study the product lifecycle for an AI feature (problem → data → eval → ship)' },
            { id: 'w2t3', text: 'Learn core product metrics: North Star, AARRR, activation vs retention; map one to an AI product' },
            { id: 'w2t4', text: 'Learn prompt engineering basics: role-setting, chain-of-thought, specificity' },
            { id: 'w2t5', text: 'Daily drill: use Claude/ChatGPT to analyze one dataset or business problem' },
            { id: 'w2t6', text: 'Read 3 McKinsey Quarterly + 1 AI product essay (Lenny / a16z) — summarize each' },
          ]
        }
      ],
      ongoing: [
        { id: 'p1o1', text: '2 estimation/market-sizing problems per week (use StratEdge Estimation Arena)' },
        { id: 'p1o2', text: 'Read 3 McKinsey Quarterly articles per week — track in strategy journal' },
        { id: 'p1o3', text: 'Start Strategy Journal: 200-word analysis of one business decision daily' },
        { id: 'p1o4', text: 'Complete 5 Case Framework Blitz sessions per week in StratEdge' },
      ]
    },
    {
      id: 2,
      name: 'Sharpening the Sword',
      theme: 'Depth + Speed',
      days: '31–60',
      color: 'amber',
      weeks: [
        {
          id: 'w3',
          label: 'Week 5–6',
          theme: 'Advanced Case Practice',
          tasks: [
            { id: 'w3t1', text: 'Practice 3 full cases per week using CraftingCases.com free case library' },
            { id: 'w3t2', text: 'Mental math drills daily: target ±5% accuracy in 30 seconds for market sizing math' },
            { id: 'w3t3', text: 'Learn the 60-second recommendation pitch: top-down, BLUF (Bottom Line Up Front) structure' },
            { id: 'w3t4', text: 'Find a case partner — practice 2 live peer cases per week (PrepLounge or MBA network)' },
            { id: 'w3t5', text: 'Watch 5 CaseCoach video walkthroughs — annotate what you would have done differently' },
            { id: 'w3t6', text: 'Read "Good Strategy, Bad Strategy" — Chapters 1–8 (the kernel of strategy)' },
          ]
        },
        {
          id: 'w4',
          label: 'Week 7–8',
          theme: 'AI Product Strategy & Prompt Mastery',
          tasks: [
            { id: 'w4t1', text: "Complete 'Generative AI for Consultants' course (Coursera/Fractal Analytics)" },
            { id: 'w4t2', text: 'Write a 1-page PRD for a GenAI feature: problem, users, success metric, eval plan, risks' },
            { id: 'w4t3', text: 'Study 5 real AI implementation case studies from McKinsey/BCG published cases' },
            { id: 'w4t4', text: 'Do a GenAI use-case selection exercise: score 5 ideas on value × feasibility' },
            { id: 'w4t5', text: 'Draft an AI product go-to-market: ICP, pricing/packaging, launch metric' },
            { id: 'w4t6', text: 'Read Stratechery + Lenny\'s Newsletter for 4 weeks — synthesize AI-product themes' },
          ]
        }
      ],
      ongoing: [
        { id: 'p2o1', text: '3 estimation problems per week (increase to Medium/Hard difficulty)' },
        { id: 'p2o2', text: 'Read "Playing to Win" by Lafley & Martin — 1 chapter per week' },
        { id: 'p2o3', text: 'Follow Stratechery weekly + 2 MGI reports per week' },
        { id: 'p2o4', text: 'Complete 3 Strategic Logic Puzzles per week in StratEdge' },
        { id: 'p2o5', text: '1 Prompt Engineering Challenge per day in StratEdge' },
      ]
    },
    {
      id: 3,
      name: 'Differentiation & Portfolio',
      theme: 'Stand Out',
      days: '61–90',
      color: 'green',
      weeks: [
        {
          id: 'w5',
          label: 'Week 9–10',
          theme: 'Sector Deep Dive',
          tasks: [
            { id: 'w5t1', text: 'Pick ONE industry: read 10 industry reports (MGI, BCG Henderson Institute, Bain Insights)' },
            { id: 'w5t2', text: 'Map the competitive landscape of 3 major players in your chosen sector' },
            { id: 'w5t3', text: "Write a 2-page strategy memo on one company's AI opportunity in your sector" },
            { id: 'w5t4', text: 'Present your sector analysis to 1 person — practice concise executive communication' },
            { id: 'w5t5', text: 'Complete Harvard CS50 AI Introduction modules (first 3 weeks)' },
          ]
        },
        {
          id: 'w6',
          label: 'Week 11–12',
          theme: 'Portfolio & Interview Prep',
          tasks: [
            { id: 'w6t1', text: 'Compile Strategy Portfolio: 3 mini-deliverables (issue tree, strategy memo, data analysis)' },
            { id: 'w6t2', text: 'Prepare McKinsey PEI stories: 1 Leadership, 1 Personal Impact, 1 Entrepreneurship story' },
            { id: 'w6t3', text: 'Do 2 mock full-loop interviews per week (case + PEI with peers)' },
            { id: 'w6t4', text: 'Refine "Why Consulting?" / "Why AI PM?" narrative — specific, genuine, compelling' },
            { id: 'w6t5', text: 'Write firm-specific "Why here?" for MBB + 2 backups (Strategy&, Oliver Wyman, or an AI-PM role)' },
            { id: 'w6t6', text: 'Record yourself doing a case recommendation — watch back, critique, repeat' },
          ]
        }
      ],
      ongoing: [
        { id: 'p3o1', text: 'Daily estimation drill at Hard difficulty — compete with your own best time' },
        { id: 'p3o2', text: 'Continue strategy journal — increase depth (aim for 400 words/day)' },
        { id: 'p3o3', text: 'Network: reach out to 2 consultants per week on LinkedIn for coffee chats' },
        { id: 'p3o4', text: 'Full Daily 4 challenge on StratEdge — all 4 games every day' },
        { id: 'p3o5', text: "Apply to McKinsey/BCG/Bain summer programs if eligible — don't wait for full-time" },
      ]
    }
  ]
};
