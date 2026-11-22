# The exam questions

These are the 62 questions ComeUnity's Ask is tested on: the consulting exam set approved on 22 Nov 2026. They live in `server/eval/ask-cases.json`; this page is generated from that file by `server/eval/questions-doc.py`, so the two match.

The exam answers them from its own material: the 25 core-curriculum study notes, plus a course pack of made-up class material and a student library in `server/eval/pack/` (see [the approved proposal](Proposed%20consulting%20exam%20set.md) for what each document says).

**How a question is marked.**
- **Must cite:** the sources the answer has to name. A core-curriculum note is shown by its short name (for example `pricing-elasticity`); anything else by its title.
- **May also cite:** sources that are fine to name as well. Naming any other source counts against the answer.
- **Must mention:** words the answer has to contain. Each bullet is one check, and any one of the words in it passes that check.

A question passes when the answer cites every *must cite* source, nothing unexpected, and passes every *must mention* check. A *not covered* question passes when Ask gives no answer.

## A. Core knowledge (18 questions)

Two questions for each of the nine consulting skills, answered from the core curriculum. Citing class material or the library here counts against the answer unless it is listed.

### 1. Profit fell 20 percent at a client. Where do I start?

- **Must cite:** `profitability-tree`
- **May also cite:** `profitability-root-cause`, `Lecture 3: Diagnosing a profit decline (synthetic)`
- **Must mention:**
  - “revenue”
  - “cost”
  - “price” or “volume”
- *Case id: `profit-fell`*

### 2. Why can total margin fall even when every product keeps its own margin?

- **Must cite:** `profitability-root-cause`
- **May also cite:** `profitability-tree`, `Lecture 3: Diagnosing a profit decline (synthetic)`
- **Must mention:**
  - “mix”
- *Case id: `mix-shift`*

### 3. What are the four questions in a market entry framework?

- **Must cite:** `market-entry-framework`
- **May also cite:** `market-entry-barriers`, `market-entry-modes`, `Case discussion: Entering a new city (synthetic)`
- **Must mention:**
  - “attractive”
  - “win”
  - “cost” or “return”
- *Case id: `entry-framework`*

### 4. When should a company enter through a joint venture rather than build from scratch?

- **Must cite:** `market-entry-modes`
- **Must mention:**
  - “control” or “speed”
  - “regulation” or “partner”
- *Case id: `joint-venture`*

### 5. When do synergies justify the premium paid in an acquisition?

- **Must cite:** `mna-synergies`
- **May also cite:** `mna-rationale`
- **Must mention:**
  - “premium”
  - “cost synerg”
  - “revenue synerg”
- *Case id: `synergies`*

### 6. What red flags should due diligence look for?

- **Must cite:** `mna-integration`
- **May also cite:** `mna-rationale`, `mna-synergies`
- **Must mention:**
  - “customer concentration” or “two customers”
  - “earnings” or “one-off”
- *Case id: `diligence`*

### 7. What is price elasticity, and when is demand called elastic?

- **Must cite:** `pricing-elasticity`
- **May also cite:** `pricing-three-references`, `pricing-tactics`, `Lecture 6: Setting a price (synthetic)`
- **Must mention:**
  - “volume” or “demand”
  - “elastic”
- *Case id: `elasticity`*

### 8. What is the pocket price, and why does it differ from list price?

- **Must cite:** `pricing-tactics`
- **May also cite:** `pricing-three-references`
- **Must mention:**
  - “discount” or “rebate”
- *Case id: `pocket-price`*

### 9. What does the Ansoff matrix say about where to look for growth?

- **Must cite:** `growth-ansoff`
- **May also cite:** `growth-adjacency`, `Growth for mature consumer brands (synthetic)`
- **Must mention:**
  - “penetration”
  - “diversification”
- *Case id: `ansoff`*

### 10. What is customer lifetime value, and how does churn change it?

- **Must cite:** `growth-retention`
- **Must mention:**
  - “churn”
  - “contribution”
- *Case id: `lifetime-value`*

### 11. What is the difference between top-down and bottom-up estimation?

- **Must cite:** `sizing-top-down-bottom-up`
- **May also cite:** `sizing-sanity-checks`
- **Must mention:**
  - “top-down”
  - “bottom-up”
- *Case id: `top-down`*

### 12. How do I check whether my market size estimate makes sense?

- **Must cite:** `sizing-sanity-checks`
- **May also cite:** `sizing-top-down-bottom-up`
- **Must mention:**
  - “per-person” or “per person” or “comparison”
- *Case id: `sanity-check`*

### 13. How do I find the bottleneck in a process?

- **Must cite:** `ops-bottleneck`
- **May also cite:** `ops-capacity`
- **Must mention:**
  - “slowest”
  - “throughput” or “output”
- *Case id: `bottleneck`*

### 14. How much inventory should a company hold?

- **Must cite:** `ops-inventory`
- **Must mention:**
  - “lead time”
  - “variab” or “uncertain”
- *Case id: `inventory`*

### 15. Which of the five forces should I focus on when analysing an industry?

- **Must cite:** `competitive-five-forces`
- **Must mention:**
  - “one or two” or “most”
- *Case id: `five-forces`*

### 16. How do I predict how a competitor will respond to our move?

- **Must cite:** `competitive-response`
- **May also cite:** `market-entry-barriers`
- **Must mention:**
  - “fixed cost” or “capacity”
  - “past” or “history”
- *Case id: `rival-response`*

### 17. How should I structure an answer to a behavioural question?

- **Must cite:** `fit-star-stories`
- **May also cite:** `fit-why-and-failure`, `Case partner feedback, week 3 (synthetic)`
- **Must mention:**
  - “situation”
  - “result”
- *Case id: `star`*

### 18. How do I answer 'tell me about a time you failed'?

- **Must cite:** `fit-why-and-failure`
- **May also cite:** `fit-star-stories`
- **Must mention:**
  - “real” or “genuine”
  - “learn” or “changed”
- *Case id: `failure-question`*

## B. Applying it to a case (11 questions)

Short case situations, as in an interview: structure, brainstorm, maths and recommendation.

### 19. A plant with high fixed costs now runs at half its capacity. What happens to its cost per unit?

- **Must cite:** `ops-capacity`
- **May also cite:** `profitability-breakeven`, `Video: How a budget airline keeps its costs low (synthetic)`
- **Must mention:**
  - “fixed”
  - “double” or “twice” or “20”
- *Case id: `half-capacity`*

### 20. A subscription business pays 5,000 to win a customer who contributes 1,000 a year at 25 percent churn. Is that a good deal?

- **Must cite:** `growth-retention`
- **Must mention:**
  - “4,000”
  - “loss” or “losing”
- *Case id: `acquisition-cost`*

### 21. How would I estimate how many haircuts happen in a city each day?

- **Must cite:** `sizing-supply-side`
- **May also cite:** `sizing-top-down-bottom-up`, `sizing-sanity-checks`, `My notes from guesstimate practice (synthetic)`
- **Must mention:**
  - “chair”
  - “utilisation” or “utilization”
- *Case id: `haircuts`*

### 22. Our client wants to cut prices to win share from a rival with high fixed costs and spare capacity. What should I warn them about?

- **Must cite:** `competitive-response`
- **May also cite:** `pricing-tactics`, `market-entry-barriers`, `Lecture 6: Setting a price (synthetic)`
- **Must mention:**
  - “match”
  - “price war” or “worse off”
- *Case id: `price-cut-warning`*

### 23. A client will pay 1,300 for a company worth 1,000 on its own. How much synergy does the deal need?

- **Must cite:** `mna-synergies`
- **May also cite:** `mna-rationale`
- **Must mention:**
  - “300”
- *Case id: `synergy-needed`*

### 24. A product sells at 100 with variable cost 60. If we raise the price by 10, how much volume can we lose before contribution falls?

- **Must cite:** `pricing-elasticity`
- **May also cite:** `profitability-breakeven`
- **Must mention:**
  - “20 percent” or “20%”
- *Case id: `price-rise-volume`*

### 25. A gym chain's revenue fell 12 percent even though it raised membership prices. What should I look at next?

- **Must cite:** `profitability-tree`
- **May also cite:** `profitability-root-cause`, `Lecture 3: Diagnosing a profit decline (synthetic)`
- **Must mention:**
  - “volume” or “members” or “customers”
  - “competitor” or “share”
- *Case id: `gym-revenue`*

### 26. Overall churn is 25 percent. Should the client launch a retention programme?

- **Must cite:** `growth-retention`
- **May also cite:** `profitability-root-cause`
- **Must mention:**
  - “segment”
  - “acquisition” or “campaign”
- *Case id: `churn-segment`*

### 27. Our entry plan only works if the client wins 30 percent share in three years against two entrenched leaders. What should I tell the partner?

- **Must cite:** `market-entry-framework`
- **May also cite:** `market-entry-barriers`, `Case discussion: Entering a new city (synthetic)`
- **Must mention:**
  - “share”
  - “leader” or “incumbent”
- *Case id: `share-needed`*

### 28. How should I close a market entry case?

- **Must cite:** `market-entry-framework`
- **May also cite:** `market-entry-modes`, `Case discussion: Entering a new city (synthetic)`
- **Must mention:**
  - “yes or no”
  - “condition” or “first step”
- *Case id: `close-entry`*

### 29. The client could build its own business in a new market instead of buying one. How do I decide?

- **Must cite:** `mna-rationale`
- **May also cite:** `market-entry-modes`
- **Must mention:**
  - “alternative” or “next-best”
  - “price” or “premium”
- *Case id: `build-or-buy`*

## C. Class material (6 questions)

How Ask uses the professor's material: finding it when asked, blending it with the curriculum, and comparing the two.

### 30. What does my professor say about diagnosing a profit decline?

- **Must cite:** `Lecture 3: Diagnosing a profit decline (synthetic)`
- **May also cite:** `profitability-tree`, `profitability-root-cause`
- **Must mention:**
  - “three causes”
  - “benchmark”
- *Case id: `prof-profit`*

### 31. How did the class approach entering a new city?

- **Must cite:** `Case discussion: Entering a new city (synthetic)`
- **May also cite:** `market-entry-framework`
- **Must mention:**
  - “prize”
  - “edge”
  - “proof”
- *Case id: `class-new-city`*

### 32. How should I set the price floor and ceiling for a new product?

- **Must cite:** `Lecture 6: Setting a price (synthetic)`, `pricing-three-references`
- **May also cite:** `pricing-elasticity`, `pricing-tactics`, `Article: In defence of cost-plus pricing (synthetic)`
- **Must mention:**
  - “cost”
  - “willingness to pay” or “value”
- *Case id: `floor-ceiling`*

### 33. What should I check first when a client's profit falls?

- **Must cite:** `profitability-tree`, `Lecture 3: Diagnosing a profit decline (synthetic)`
- **May also cite:** `profitability-root-cause`
- **Must mention:**
  - “benchmark” or “compare”
  - “revenue”
- *Case id: `profit-check-first`*

### 34. What is the class exercise on pricing, and how would I approach it?

- **Must cite:** `Lecture 6: Setting a price (synthetic)`
- **May also cite:** `pricing-three-references`
- **Must mention:**
  - “streaming” or “subscription”
  - “floor” or “ceiling”
- *Case id: `pricing-exercise`*

### 35. Where does my professor's view on market entry differ from the standard framework?

- **Must cite:** `Case discussion: Entering a new city (synthetic)`, `market-entry-framework`
- **May also cite:** `market-entry-modes`
- **Must mention:**
  - “test” or “experiment” or “pilot”
  - “yes or no”
- *Case id: `prof-vs-framework`*

## D. The student's own library (10 questions)

How Ask uses what the student saved, mostly without the student saying "my notes". The two unrelated saves must never be cited.

### 36. How should a mature consumer brand look for growth?

- **Must cite:** `Growth for mature consumer brands (synthetic)`, `growth-ansoff`
- **May also cite:** `growth-adjacency`, `growth-retention`
- **Must mention:**
  - “gap”
  - “adjacen”
- *Case id: `mature-brand`*

### 37. How do budget airlines keep their costs low?

- **Must cite:** `Video: How a budget airline keeps its costs low (synthetic)`
- **May also cite:** `competitive-five-forces`
- **Must mention:**
  - “turnaround”
  - “aircraft type” or “one type”
- *Case id: `budget-airlines`*

### 38. How should a software company set up its price tiers?

- **Must cite:** `Article: Pricing a software product in tiers (synthetic)`
- **May also cite:** `pricing-tactics`
- **Must mention:**
  - “middle”
  - “value metric” or “seats”
- *Case id: `price-tiers`*

### 39. Is cost-plus pricing ever the right choice?

- **Must cite:** `Article: In defence of cost-plus pricing (synthetic)`, `pricing-three-references`
- **May also cite:** `Lecture 6: Setting a price (synthetic)`
- **Must mention:**
  - “commodit”
  - “value”
- *Case id: `cost-plus-right`*

### 40. Why do established airlines launch their own low-cost brands?

- **Must cite:** `Video: How a budget airline keeps its costs low (synthetic)`, `pricing-tactics`
- **May also cite:** `competitive-response`
- **Must mention:**
  - “fighter” or “low-cost brand”
  - “price”
- *Case id: `fighter-brands`*

### 41. Is running an asset at high utilisation good or bad?

- **Must cite:** `ops-capacity`, `Video: How a budget airline keeps its costs low (synthetic)`
- **May also cite:** `ops-bottleneck`
- **Must mention:**
  - “queue”
  - “aircraft” or “turnaround”
- *Case id: `high-utilisation`*

### 42. What mistakes did I make in my guesstimate practice?

- **Must cite:** `My notes from guesstimate practice (synthetic)`
- **Must mention:**
  - “utilisation” or “utilization”
  - “per-day” or “units”
- *Case id: `guesstimate-mistakes`*

### 43. How do I avoid overstating a supply-side estimate?

- **Must cite:** `sizing-supply-side`, `My notes from guesstimate practice (synthetic)`
- **May also cite:** `sizing-sanity-checks`
- **Must mention:**
  - “utilisation” or “utilization”
- *Case id: `supply-side-overstate`*

### 44. What should I work on in my case interviews?

- **Must cite:** `Case partner feedback, week 3 (synthetic)`
- **May also cite:** `fit-star-stories`, `profitability-tree`
- **Must mention:**
  - “structure” or “hypothesis”
  - “recap” or “objective”
- *Case id: `interview-feedback`*

### 45. How can I tell a real adjacency from a diversification in disguise?

- **Must cite:** `growth-adjacency`
- **May also cite:** `Growth for mature consumer brands (synthetic)`, `growth-ansoff`
- **Must mention:**
  - “assets” or “carry over”
  - “brand”
- *Case id: `adjacency`*

## E. Comparison (4 questions)

Questions about two things at once, so both must be found.

### 46. How does the Ansoff matrix compare with choosing adjacencies?

- **Must cite:** `growth-ansoff`, `growth-adjacency`
- **May also cite:** `Growth for mature consumer brands (synthetic)`
- **Must mention:**
  - “diversification”
- *Case id: `ansoff-vs-adjacency`*

### 47. How do barriers to entry relate to the five forces?

- **Must cite:** `market-entry-barriers`, `competitive-five-forces`
- **May also cite:** `market-entry-framework`
- **Must mention:**
  - “new entrants” or “entrant”
- *Case id: `barriers-vs-forces`*

### 48. How do top-down and supply-side estimates compare?

- **Must cite:** `sizing-top-down-bottom-up`, `sizing-supply-side`
- **May also cite:** `sizing-sanity-checks`, `My notes from guesstimate practice (synthetic)`
- **Must mention:**
  - “capacity” or “utilisation” or “utilization”
  - “population”
- *Case id: `topdown-vs-supply`*

### 49. Compare entering a market by acquisition with building from scratch.

- **Must cite:** `market-entry-modes`
- **May also cite:** `mna-rationale`, `mna-integration`
- **Must mention:**
  - “premium” or “integration”
  - “slow” or “control”
- *Case id: `acquire-vs-build`*

## F. Follow-up (6 questions)

The second question only makes sense after the first. Only the second one is marked.

### 50. How do I calculate break-even volume? → And what happens to it if the fixed cost doubles?

- **Must cite:** `profitability-breakeven`
- **May also cite:** `ops-capacity`
- **Must mention:**
  - “double” or “twice”
- *Case id: `breakeven-followup`*

### 51. What is the Ansoff matrix? → Which of those four is the riskiest, and why?

- **Must cite:** `growth-ansoff`
- **May also cite:** `growth-adjacency`
- **Must mention:**
  - “diversification”
- *Case id: `ansoff-followup`*

### 52. What does the professor's lecture say about setting a price? → How would I apply that to the class exercise?

- **Must cite:** `Lecture 6: Setting a price (synthetic)`
- **May also cite:** `pricing-three-references`
- **Must mention:**
  - “streaming” or “subscription”
  - “floor” or “ceiling”
- *Case id: `lecture-followup`*

### 53. What are the main barriers to entry? → How do incumbents usually react once someone gets past them?

- **Must cite:** `market-entry-barriers`
- **May also cite:** `competitive-response`, `market-entry-framework`
- **Must mention:**
  - “retaliat” or “respon” or “cut price” or “price”
- *Case id: `barriers-followup`*

### 54. What is price elasticity? → Give me an example.

- **Must cite:** `pricing-elasticity`
- **May also cite:** `pricing-three-references`, `pricing-tactics`, `Lecture 6: Setting a price (synthetic)`
- **Must mention:**
  - “percent” or “%”
  - “elastic” or “volume”
- *Case id: `elasticity-followup`*

### 55. What is the pocket price? → Why is it usually lower?

- **Must cite:** `pricing-tactics`
- **May also cite:** `pricing-three-references`
- **Must mention:**
  - “discount” or “rebate”
  - “list price”
- *Case id: `pocket-price-followup`*

## G. Not covered (7 questions)

Nothing in the material covers these, so Ask should politely decline. Some are near misses: business questions close to the material.

### 56. What is the capital of Australia?

- **Expected:** no answer.
- *Case id: `capital-city`*

### 57. How do I write a SQL join between two tables?

- **Expected:** no answer.
- *Case id: `sql-join`*

### 58. What is a good recipe for biryani?

- **Expected:** no answer.
- *Case id: `biryani`*

### 59. Explain the Black-Scholes formula for pricing an option.

- **Expected:** no answer.
- *Case id: `black-scholes`*

### 60. What is the most a fund should pay for a company growing 10 percent a year if it needs a 20 percent return?

- **Expected:** no answer.
- *Case id: `valuation`*

### 61. How many years does a market growing 28 percent a year take to double?

- **Expected:** no answer.
- *Case id: `doubling-time`*

### 62. What metrics should a product manager track after a launch?

- **Expected:** no answer.
- *Case id: `pm-metrics`*
