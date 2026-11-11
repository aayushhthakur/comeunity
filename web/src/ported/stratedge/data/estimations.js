export const estimations = [
  {
    id: 1,
    difficulty: 'Easy',
    category: 'Consumer',
    question: "How many cups of coffee are consumed per day in Mumbai?",
    hint: "Think about Mumbai's population, demographic breakdown, and coffee penetration vs. tea culture.",
    methodology: [
      "Mumbai population: ~20 million",
      "Adults (18+): ~70% = 14 million",
      "Coffee drinkers (cafés + homes): ~25% of adults = 3.5 million",
      "Average cups per coffee drinker per day: 1.5",
      "Cups/day = 3.5M × 1.5 = 5.25 million"
    ],
    benchmarkAnswer: "4–6 million cups/day",
    benchmarkValue: 5000000,
    unit: "cups/day",
    explanation: "Mumbai has high tea dominance but growing café culture. Key insight: segment by home brewing (Nescafé) vs. café vs. office coffee machines. Corporate consumption in BKC/Nariman Point drives significant volume."
  },
  {
    id: 2,
    difficulty: 'Easy',
    category: 'Retail',
    question: "What is the annual revenue of the organized grocery retail market in India?",
    hint: "Consider India's total household grocery spend and the penetration of organized retail vs. kirana stores.",
    methodology: [
      "India's total grocery market: ~$500B (₹40L Cr)",
      "Organized grocery market share: ~15–18%",
      "Organized grocery revenue = $500B × 16% = ~$80B"
    ],
    benchmarkAnswer: "$70–90 billion (~₹6–7.5L Cr)",
    benchmarkValue: 80000000000,
    unit: "USD",
    explanation: "India's grocery market is still 82–85% unorganized (kirana stores, wet markets). D-Mart, Big Basket, Blinkit, Reliance Smart together represent the organized slice. This number is growing rapidly due to quick commerce."
  },
  {
    id: 3,
    difficulty: 'Medium',
    category: 'Transportation',
    question: "How many auto-rickshaws operate in Bangalore?",
    hint: "Think about Bangalore's population, daily transport needs, and mode share.",
    methodology: [
      "Bangalore population: ~13 million",
      "Working population making daily trips: ~60% = 7.8 million",
      "Share using autos: ~15% = 1.17 million trips/day",
      "Trips per auto per day: ~15–20 trips",
      "Autos required = 1.17M ÷ 17.5 = ~67,000"
    ],
    benchmarkAnswer: "60,000–80,000 autos",
    benchmarkValue: 70000,
    unit: "auto-rickshaws",
    explanation: "RTO data suggests ~1.2 lakh registered autos in Bangalore, but active autos are significantly fewer (~60–70K). Ola/Uber auto integration has changed the active utilization pattern."
  },
  {
    id: 4,
    difficulty: 'Medium',
    category: 'Entertainment',
    question: "What is the annual revenue of the Indian wedding industry?",
    hint: "Estimate number of weddings × average spend per wedding across income segments.",
    methodology: [
      "India's annual marriages: ~10 million",
      "Average spend breakdown:",
      "  Top 10% (1M weddings) × ₹30 lakh avg = ₹30,000 Cr",
      "  Middle 30% (3M weddings) × ₹5 lakh avg = ₹15,000 Cr",
      "  Bottom 60% (6M weddings) × ₹75K avg = ₹4,500 Cr",
      "Total = ~₹50,000 Cr (~$6B)"
    ],
    benchmarkAnswer: "$40–70 billion (₹3–6L Cr)",
    benchmarkValue: 50000000000,
    unit: "USD",
    explanation: "Wedding industry estimates vary wildly. KPMG pegs it at $50B+. Key drivers: venue, catering, jewelry (significant!), apparel, photography, music. Jewelry alone (gifting + bridal) is 30–40% of total spend."
  },
  {
    id: 5,
    difficulty: 'Hard',
    category: 'Infrastructure',
    question: "How many EV charging stations will India need by 2030?",
    hint: "Model from EV fleet size → charging needs → stations required, accounting for different use cases.",
    methodology: [
      "Projected EV vehicles on India roads by 2030: ~30 million (2W: 22M, 4W: 5M, commercial: 3M)",
      "2W mostly charge at home — assume 80% home charging",
      "4W: 60% home, 40% need public/workplace",
      "Commercial vehicles: 100% need public charging",
      "Public charging needs: 4W = 2M vehicles × 1 charge/2 days = 1M charges/day",
      "Commercial = 3M × 1 charge/day = 3M charges/day",
      "Total public charges/day = ~4M",
      "Each charger: ~8 charges/day (DC fast) or 3 charges/day (AC slow)",
      "Chargers needed: ~500K–800K"
    ],
    benchmarkAnswer: "400,000 – 1,000,000 charging points",
    benchmarkValue: 700000,
    unit: "charging stations",
    explanation: "Government target is 1M public charging stations by 2030. Key insight: ratio of slow vs fast chargers matters. Commercial vehicles (e-buses, trucks) need high-power DC charging. Residential colony charging and highway corridors are different infrastructure needs."
  },
  {
    id: 6,
    difficulty: 'Easy',
    category: 'Food & Beverage',
    question: "How many pizzas are sold per day in Delhi NCR?",
    hint: "Consider organized (Domino's, Pizza Hut) and unorganized pizza sellers.",
    methodology: [
      "Delhi NCR population: ~30 million",
      "Pizza-eating demographics (urban, SEC A/B): ~30% = 9 million",
      "Frequency: once every 2 weeks on average = 0.07 pizzas/person/day for this segment",
      "Total pizzas = 9M × 0.07 = 630,000/day",
      "Plus unorganized: add ~20% = 750,000/day"
    ],
    benchmarkAnswer: "500,000 – 800,000 pizzas/day",
    benchmarkValue: 650000,
    unit: "pizzas/day",
    explanation: "Domino's India sells ~5 lakh pizzas/day nationally. Delhi NCR represents ~12–15% of their volume. Add Pizza Hut, local chains, and cloud kitchens. Weekend demand is 3x weekdays — this estimate is an average."
  },
  {
    id: 7,
    difficulty: 'Medium',
    category: 'Healthcare',
    question: "What is the annual market size of the private healthcare diagnostics industry in India?",
    hint: "Model from number of diagnostic tests done per year across different types (pathology, radiology, etc.).",
    methodology: [
      "India population: 1.4 billion",
      "Annual doctor visits leading to diagnostic tests: ~2B (1.4 per person)",
      "Tests per visit requiring diagnostics: ~30% = 600M diagnostic episodes",
      "Revenue per diagnostic episode:",
      "  Basic blood work: ₹500 avg",
      "  Radiology (X-ray, MRI, CT): ₹2,000 avg",
      "  Mix: ~60% pathology × ₹400 + 40% radiology × ₹1,500 = ₹840 avg",
      "Total = 600M × ₹840 = ₹50,000 Cr = ~$6B"
    ],
    benchmarkAnswer: "$5–8 billion (₹40,000–65,000 Cr)",
    benchmarkValue: 6000000000,
    unit: "USD",
    explanation: "KPMG estimates organized diagnostics at ₹75,000 Cr (including hospitals). Standalone diagnostic labs (SRL, Metropolis, Dr. Lal Path Labs) represent $6–8B. Growing at 12–15% CAGR driven by health awareness and insurance."
  },
  {
    id: 8,
    difficulty: 'Easy',
    category: 'Technology',
    question: "How many smartphones are sold in India per month?",
    hint: "Work from total annual smartphone market and convert to monthly. Cross-check with replacement cycle.",
    methodology: [
      "India smartphone users: ~750 million",
      "Average replacement cycle: 2.5 years = 30 months",
      "Monthly replacements = 750M ÷ 30 = 25 million/month",
      "Plus first-time buyers: ~2–3 million/month",
      "Total: ~27–28 million/month"
    ],
    benchmarkAnswer: "15–25 million smartphones/month",
    benchmarkValue: 20000000,
    unit: "smartphones/month",
    explanation: "IDC reports ~150–160 million smartphone shipments per year in India (~13M/month). Our estimate of 25–28M is slightly high due to replacement cycle assumptions. Key correction: many users hold phones longer in budget segments."
  },
  {
    id: 9,
    difficulty: 'Hard',
    category: 'Finance',
    question: "What is the total outstanding student loan balance in India?",
    hint: "Approach from number of students who have taken education loans × average loan size.",
    methodology: [
      "Students in higher education: ~38 million (2023 data)",
      "% with education loans: ~5% = 1.9 million",
      "Average education loan (engineering/MBA/medicine): ₹7 lakh",
      "Loans in repayment + outstanding: account for 4-year disbursement × 5-year repayment",
      "Total outstanding = 1.9M loans × ₹7L = ₹13,300 Cr",
      "Adjust for NBFC + private lenders (add 40%): ~₹18,000 Cr"
    ],
    benchmarkAnswer: "₹1.5–2 lakh Crore (~$18–24 billion)",
    benchmarkValue: 2000000000000,
    unit: "INR",
    explanation: "RBI data shows bank education loan outstanding at ~₹1 lakh Cr. Including NBFCs, private lenders, and government schemes (ECLGS, NSTFDC), total is closer to ₹1.5–2L Cr. This is much smaller than the US ($1.7T) as a % of GDP."
  },
  {
    id: 10,
    difficulty: 'Medium',
    category: 'Real Estate',
    question: "What is the annual value of commercial real estate leasing in Mumbai's BKC (Bandra Kurla Complex)?",
    hint: "Estimate total office space × occupancy × average rent per sq ft per month.",
    methodology: [
      "Total Grade A office space in BKC: ~25 million sq ft",
      "Occupancy rate: ~87%",
      "Occupied space = 25M × 87% = 21.75 million sq ft",
      "Average rent: ₹250/sq ft/month (BKC premium)",
      "Annual leasing value = 21.75M × ₹250 × 12 = ₹65,250 Cr (for all occupied space)",
      "New leasing transactions per year: ~10–15% of total space churns",
      "New leasing value = 21.75M × 12.5% × ₹250 × 12 = ₹8,156 Cr"
    ],
    benchmarkAnswer: "₹6,000–10,000 Cr in annual new lease transactions",
    benchmarkValue: 80000000000,
    unit: "INR/year",
    explanation: "JLL/Knight Frank data: BKC sees 4–5 million sq ft of new leasing activity annually. At ₹200–280/sqft/month, that's ₹7,000–10,000 Cr. Major tenants: banks (HDFC, Kotak), tech firms (TCS, Cognizant), pharma and professional services."
  },
  {
    id: 11,
    difficulty: 'Hard',
    category: 'Consumer',
    question: "How much money do Indians spend on online gaming per year?",
    hint: "Segment by real-money gaming (RMG) vs casual games vs esports.",
    methodology: [
      "India online gamers: ~500 million (casual + real-money)",
      "Real-money gaming (RMG) players: ~15% = 75 million",
      "Average RMG spend/player/year: ₹5,000 (heavy skewed — most spend <₹1K, few spend lakh+)",
      "RMG market = 75M × ₹5,000 = ₹37,500 Cr",
      "In-app purchases (casual): 100M paying users × ₹500/year = ₹5,000 Cr",
      "Total: ~₹42,000–45,000 Cr"
    ],
    benchmarkAnswer: "₹25,000–50,000 Cr ($3–6 billion)",
    benchmarkValue: 400000000000,
    unit: "INR/year",
    explanation: "KPMG/Google estimates Indian gaming revenue at ~$3.1B in 2023, growing to $6B by 2027. RMG (Dream11, MPL, Rummy) is 80% of revenue. Casual gaming (in-app purchases) is growing but smaller. India has the world's largest mobile gaming user base by count."
  },
  {
    id: 12,
    difficulty: 'Medium',
    category: 'Logistics',
    question: "How many packages does India's e-commerce ecosystem deliver per day?",
    hint: "Work from India's e-commerce GMV and average order value.",
    methodology: [
      "India e-commerce GMV: ~$70B/year = ₹5.8L Cr/year",
      "Average order value: ₹600",
      "Total orders/year = ₹5.8L Cr ÷ ₹600 = ~9.7 billion orders",
      "Wait — this seems too high. Adjust: GMV includes B2B; B2C e-commerce = ~$35B",
      "B2C orders = ₹2.9L Cr ÷ ₹600 = ~4.8 billion/year",
      "Daily deliveries = 4.8B ÷ 365 = ~13 million/day"
    ],
    benchmarkAnswer: "12–18 million packages/day",
    benchmarkValue: 15000000,
    unit: "packages/day",
    explanation: "During peak season (Diwali sales), Flipkart and Amazon each claim 1M+ deliveries/day. Combined with Meesho, Myntra, quick commerce (Blinkit, Zepto, Swiggy Instamart), the ecosystem delivers 15–20M packages on peak days, averaging ~13–15M/day."
  },
  {
    id: 13,
    difficulty: 'Hard',
    category: 'Infrastructure',
    question: "What is the annual revenue opportunity of providing mid-day meals through India's PM Poshan scheme?",
    hint: "Think: number of eligible students × meal frequency × cost per meal × number of operational days.",
    methodology: [
      "PM Poshan coverage: ~120 million students (Classes 1-8 in government schools)",
      "School days per year: ~220",
      "Central + state government cost per meal:",
      "  Primary (Class 1-5): ₹5.97/meal",
      "  Upper primary (Class 6-8): ₹8.97/meal",
      "  Split: 70% primary, 30% upper primary",
      "  Avg cost = 0.7 × 5.97 + 0.3 × 8.97 = ₹6.87/meal",
      "Annual spend = 120M × 220 × ₹6.87 = ₹18,136 Cr"
    ],
    benchmarkAnswer: "₹12,000–20,000 Cr annually",
    benchmarkValue: 180000000000,
    unit: "INR/year",
    explanation: "Government data: PM Poshan budget is ~₹12,500–14,000 Cr centrally, with additional state contributions. Total scheme value is ~₹18,000–20,000 Cr. Large private operators (AKSHAYA PATRA, Naandi) handle ~30% through public-private partnerships."
  },
  {
    id: 14,
    difficulty: 'Easy',
    category: 'Retail',
    question: "How many pairs of sneakers are sold in India per year?",
    hint: "Think about the population, target demographics, and replacement frequency.",
    methodology: [
      "India urban population: ~550 million",
      "Target demographic (youth 15-35 in urban areas, SEC A/B): ~150 million",
      "Sneaker purchase frequency: once every 1.5 years",
      "Sneakers bought/year = 150M ÷ 1.5 = 100 million",
      "Plus semi-urban: add 20% = ~120 million"
    ],
    benchmarkAnswer: "100–150 million pairs/year",
    benchmarkValue: 120000000,
    unit: "pairs/year",
    explanation: "India's athletic footwear market is ~$2.5B growing at 15% CAGR. At ₹1,500 average price (mix of Nike/Adidas vs local brands), 100–130M pairs fits the math. Market is dominated by Indian brands (Bata, Campus, Liberty) plus sports brands."
  },
  {
    id: 15,
    difficulty: 'Medium',
    category: 'Healthcare',
    question: "What is the annual revenue of online pharmacy delivery in India?",
    hint: "Model from: pharmacy market size × % online penetration OR from user count × spend per user.",
    methodology: [
      "India's total pharmaceutical retail market: ₹1.8L Cr/year",
      "Online pharmacy penetration: ~8% (growing rapidly)",
      "Online pharmacy revenue = ₹1.8L Cr × 8% = ₹14,400 Cr",
      "Cross-check: India urban online pharmacy users ~20M",
      "Average annual spend per user: ₹6,000",
      "Revenue = 20M × ₹6,000 = ₹12,000 Cr ✓"
    ],
    benchmarkAnswer: "₹10,000–18,000 Cr ($1.2–2.2 billion)",
    benchmarkValue: 140000000000,
    unit: "INR/year",
    explanation: "PharmEasy, Tata 1mg, Apollo Pharmacy Online together report ~₹8,000–10,000 Cr in revenue. Total market including smaller players reaches ₹12,000–15,000 Cr. Growing at 25–30% CAGR driven by chronic disease management and convenience."
  },
  {
    id: 16,
    difficulty: 'Hard',
    category: 'Technology',
    question: "What is the economic value of data generated by Indian internet users per year?",
    hint: "This is a meta-level estimation. Think about how platforms monetize user data through advertising.",
    methodology: [
      "India internet users: 850 million",
      "Active digital users (daily) generating monetizable data: ~500 million",
      "Revenue per user from digital advertising (proxy for data value):",
      "  Google India: ~$2B revenue / 500M users = $4/user",
      "  Meta India: ~$1.5B / 500M = $3/user",
      "  Other platforms: ~$2/user",
      "  Total digital ad spend: ~$9/user/year",
      "Total data-driven advertising value = 500M × $9 = $4.5B",
      "Broader data value (credit scoring, insurance, telecom): multiply 2x = ~$9B"
    ],
    benchmarkAnswer: "$5–15 billion in directly monetized value",
    benchmarkValue: 9000000000,
    unit: "USD/year",
    explanation: "This is deliberately fuzzy. India's digital ad market is ~$5–6B/year (primary proxy). But the value of data goes far beyond ads — credit bureau scores, insurance pricing, government services, AI training. The 'true' economic value is likely 3–5x the ad proxy."
  },
  {
    id: 17,
    difficulty: 'Easy',
    category: 'Consumer',
    question: "How many gym memberships are sold in Mumbai per year?",
    hint: "Think about Mumbai's adult population, fitness awareness penetration, and membership churn.",
    methodology: [
      "Mumbai adult population (18-60): ~12 million",
      "Gym membership penetration: ~5% (India avg is 2%, Mumbai higher)",
      "Active gym members at any point = 600,000",
      "Annual churn: ~50% (members quit and rejoin or try new gyms)",
      "New memberships sold/year = 600,000 + (600,000 × 50% churned) = ~900,000"
    ],
    benchmarkAnswer: "700,000 – 1.2 million memberships/year",
    benchmarkValue: 900000,
    unit: "memberships/year",
    explanation: "India's fitness industry is underpenetrated vs. developed markets (1–2% vs 15–20% in USA). Mumbai is India's most fitness-aware city. The proliferation of boutique studios, Cult.fit, and local gyms has increased total gym touchpoints significantly post-COVID."
  },
  {
    id: 18,
    difficulty: 'Medium',
    category: 'Agriculture',
    question: "What is the total value of India's annual mango production?",
    hint: "India is the world's largest mango producer. Use production volume × average farm gate price.",
    methodology: [
      "India mango production: ~22 million tonnes/year (world's largest producer)",
      "Mix: 70% consumed domestically, 15% exported, 15% waste/processing",
      "Average farm gate price: ₹20–30/kg (varies hugely by variety: Alphonso ₹200/kg vs Totapuri ₹8/kg)",
      "Use blended price: ₹22/kg",
      "Total value = 22M tonnes × 1000 kg/tonne × ₹22 = ₹48,400 Cr",
      "Retail value (2–3x farm gate): ₹1–1.5L Cr"
    ],
    benchmarkAnswer: "₹40,000–60,000 Cr at farm gate",
    benchmarkValue: 500000000000,
    unit: "INR/year",
    explanation: "NHB data shows India produces 20–25 MT of mangoes. At ₹20/kg average farm gate price, that's ₹40,000–50,000 Cr. Alphonso alone commands ₹200–400/kg but represents small volume. The mango value chain (processing, exports, retail) adds another 2–3x."
  },
  {
    id: 19,
    difficulty: 'Hard',
    category: 'Transportation',
    question: "How many hours are lost to traffic congestion in Bangalore per year?",
    hint: "Calculate commuters × average extra time per day vs uncongested travel.",
    methodology: [
      "Bangalore working population: ~5 million daily commuters",
      "Average commute distance: 15 km",
      "Time in congestion vs free-flow: TomTom ranks Bangalore #1 globally",
      "Extra time due to congestion: 90–150 min/day extra vs free-flow (avg: 2 hours extra)",
      "Working days: 250/year",
      "Hours lost = 5M commuters × 2 hrs/day × 250 days = 2.5 billion hours/year",
      "Economic cost: at ₹200/hr (avg wage) = ₹50,000 Cr/year"
    ],
    benchmarkAnswer: "2–4 billion hours/year lost to congestion",
    benchmarkValue: 3000000000,
    unit: "hours/year",
    explanation: "TomTom Traffic Index: Bangalore commuters lose 243 hours/year to congestion — India's worst. For 5M commuters, that's 1.2 billion hours. Including non-work trips and multiplier effects, 2–3 billion hours is reasonable. Economic cost is estimated at ₹20,000–50,000 Cr/year."
  },
  {
    id: 20,
    difficulty: 'Medium',
    category: 'Education',
    question: "What is the total annual spend on private tuition and coaching in India?",
    hint: "Think about: students in grades 1–12 + competitive exam students × % taking coaching × average spend.",
    methodology: [
      "Students in organized education (Grades 1-12): ~250 million",
      "% taking paid tuition/coaching: ~40% = 100 million",
      "Avg annual spend: ₹15,000 (mix of premium coaching ₹2L for JEE to local tutor ₹5K)",
      "Private K-12 tuition market = 100M × ₹15,000 = ₹1.5L Cr",
      "Competitive exam coaching (JEE, NEET, UPSC, CAT): additional 5M students × ₹80,000 avg = ₹40,000 Cr",
      "Total = ₹1.5L Cr + ₹40,000 Cr = ₹1.9L Cr"
    ],
    benchmarkAnswer: "₹1.5–2.5 lakh Crore ($18–30 billion)",
    benchmarkValue: 2000000000000,
    unit: "INR/year",
    explanation: "IBEF estimates Indian education market at $117B, of which tutoring/coaching is the largest segment. EY-FICCI reports coaching market at ₹58,000 Cr just for competitive exams. Including all K-12 private tuition, total could be ₹1.5–2L Cr. Byju's rise (and fall) was built on this market."
  },
];
