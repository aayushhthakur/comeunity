import { tokenize } from '../llm';

// The fixed lists behind the labels on passages. An industry sits inside a wider one, so a
// search that finds nothing on packaged food can move out to food, then to consumer goods.
// `words` find an industry or problem in a short text, such as a case's INDUSTRY line or a
// question. A document's text is labelled by the model instead: a word there proves little.
export interface Industry { id: string; name: string; parent: string | null; words: string[] }

const list = (words: string) => words.split(',').map(w => w.trim()).filter(Boolean);
// [id, name, words, industries inside it]
type Branch = [id: string, name: string, words: string, inside?: Branch[]];

const TREE: Branch[] = [
  ['fmcg', 'Consumer goods (FMCG)', 'fmcg, cpg, consumer goods, consumer packaged goods, consumer products', [
    ['food', 'Food and drink', 'food, f&b, food & beverage, food and beverage', [
      ['packaged-food', 'Packaged food', 'packaged food, food staple, pickle, biscuit, cookie, snack, potato chips, bakery, bread, noodle, sauce, jam, ketchup, spice, masala, chocolate, confectionery, candy, ice cream, dairy, cheese, cereal, frozen food, ready to eat'],
      ['beverages', 'Beverages', 'beverage, soft drink, juice, beer, brewery, wine, alcohol, spirits, tea, coffee, bottled water, energy drink'],
      ['restaurants', 'Restaurants and food service', 'restaurant, cafe, coffee shop, canteen, casual dining, dining, quick-service, qsr, fast food, food delivery, cloud kitchen, food service, catering, meal benefits'],
    ]],
    ['personal-care', 'Beauty and personal care', 'personal care, beauty, cosmetics, colour cosmetics, skin care, skincare, oral care, toothpaste, shampoo, soap, perfume, fragrance, hygiene'],
    ['household-goods', 'Household goods and stationery', 'household goods, home care, detergent, cleaning products, stationery, toy'],
  ]],
  ['retail', 'Retail and e-commerce', 'retail, retailer, store chain, shop, shopping', [
    ['grocery-retail', 'Grocery and general stores', 'grocery, supermarket, hypermarket, kirana, convenience store, quick-commerce, quick commerce, big-box, discount store'],
    ['ecommerce', 'E-commerce', 'e-commerce, ecommerce, online marketplace, online retail, online store'],
    ['luxury', 'Luxury, watches and jewellery', 'luxury, jewellery, jewelry, wristwatch, wristwatches, watchmaker'],
  ]],
  ['durables', 'Consumer durables', 'consumer durables, durables, consumer and industrial hardware, locks', [
    ['appliances', 'Appliances and electricals', 'consumer appliances, appliance, home appliances, electricals, lighting, batteries, battery, water purifier, air conditioner, refrigerator, television, vacuum cleaner'],
    ['furniture', 'Furniture and home', 'furniture, furnishings, mattress, outdoor / backyard goods, home decor'],
    ['sporting-goods', 'Sporting goods', 'sporting goods, sports equipment, sportswear'],
  ]],
  ['textiles', 'Textiles and clothing', 'textile, wool, yarn, fabric, technical textiles, home textiles, bed sheet, bed linen', [
    ['apparel', 'Clothing and fashion', 'apparel, fashion, clothing, menswear, garment, footwear, shoe'],
  ]],
  ['automotive', 'Automotive', 'automotive, automobile, car, carmaker, tractor', [
    ['vehicles', 'Vehicle makers', 'passenger vehicles, electric vehicle, electric passenger vehicles, two-wheeler, two- and three-wheelers, motorcycle, scooter, carmaker, electric buses, truck maker'],
    ['auto-parts', 'Vehicle parts and servicing', 'auto components, auto parts, aftersales, automotive aftermarket, car servicing, tyre, tire'],
  ]],
  ['transport', 'Transport', 'transport, transportation, helicopter', [
    ['aviation', 'Airlines and airports', 'aviation, airline, airport, private charter, jet leasing, aerospace, space tourism, aircraft'],
    ['logistics', 'Logistics', 'logistics, freight, warehousing, supply chain services, ports, port, shipping, trucking', [
      ['couriers', 'Couriers and parcels', 'courier, parcel, surface express, last-mile delivery, same-day delivery'],
    ]],
    ['mobility', 'Taxis, rentals and ride-hailing', 'ride-hailing, ride hailing, taxi, cab, car rental, bike sharing'],
    ['public-transport', 'Rail and public transport', 'rail, railway, metro, urban transport, bus service, public transport'],
  ]],
  ['healthcare', 'Healthcare', 'healthcare, health care, digital therapeutics', [
    ['pharma', 'Medicines', 'pharma, pharmaceutical, drug maker, vaccine, biotech, smoking cessation'],
    ['hospitals', 'Hospitals and clinics', 'hospital, clinic, dental'],
    ['diagnostics', 'Diagnostics and medical devices', 'diagnostic, medical device, pathology, laboratories, laboratory'],
  ]],
  ['financial-services', 'Financial services', 'financial services, bfsi, finance company, affordable housing finance', [
    ['banking', 'Banking and lending', 'banking, bank, retail banking, banking (retail), lending, retail lending, loan, credit card, microfinance'],
    ['insurance', 'Insurance', 'insurance, insurer'],
    ['payments', 'Payments and fintech', 'fintech, payment, digital payments, card networks, mobile wallet'],
    ['investing', 'Investment firms', 'private equity, hedge fund, venture capital, asset management, mutual fund, investment bank'],
  ]],
  ['energy', 'Energy', 'energy', [
    ['oil-gas', 'Oil, gas and fuel', 'oil & gas, oil and gas, fuel, fuel retail, petrol, refining, refinery, petrochemical'],
    ['power', 'Power and renewables', 'solar, solar energy, renewable, wind power, electricity, power plant, utilities, water utilities'],
  ]],
  ['materials', 'Mining, metals and chemicals', 'mining, coal, steel, metals, aluminium, chemical, petrochemical, cement, fertiliser'],
  ['industrial', 'Industrial manufacturing', 'manufacturing, manufacturer, industrial, heavy industry, factory', [
    ['machinery', 'Machinery and equipment', 'industrial equipment, boiler, heaters, pump, elevator, lift maker, scientific instruments, heavy engineering, machinery, tractor'],
    ['packaging', 'Packaging and safety products', 'packaging, personal-safety products'],
    ['electronics', 'Electronics and chips', 'electronics, electronics manufacturing, semiconductor, chip maker, smartphone'],
  ]],
  ['construction', 'Construction and property', 'construction, engineering & construction, builder', [
    ['infrastructure', 'Infrastructure', 'infrastructure, road construction, toll, highway, roads, bridge'],
    ['real-estate', 'Real estate', 'real estate, property developer, housing, mall, office space'],
  ]],
  ['media', 'Media and entertainment', 'media, entertainment, digital media', [
    ['streaming-film', 'Film, TV and streaming', 'film, ott, streaming, video streaming, pay-tv, television channel, cinema, movie'],
    ['news', 'News and publishing', 'news media, digital news, newspaper, magazine, publishing'],
    ['gaming', 'Games', 'gaming, fantasy sports, online gaming, video game'],
  ]],
  ['technology', 'Technology', 'technology, consumer tech, consumer internet', [
    ['software', 'Software and AI', 'software, saas, ai software, artificial intelligence, web analytics, cloud computing'],
    ['online-platforms', 'Social and online platforms', 'social media, online dating, search engine, news aggregation'],
  ]],
  ['telecom', 'Telecom', 'telecom, telecommunications, mobile services, data centre, data center, broadband'],
  ['education', 'Education', 'education, edtech, education technology', [
    ['schools', 'Schools and tutoring', 'school, pre-school, preschool, k-12, tutoring, coaching centre'],
    ['higher-education', 'Universities and training', 'higher / adult, university, business school, vocational skilling, skilling, vocational training'],
  ]],
  ['consumer-services', 'Consumer services', 'consumer services, self-drive car rental, home security', [
    ['fitness-leisure', 'Fitness, sport and leisure', 'fitness, leisure, sports, sport, amusement park, theme park, museum', [
      ['gyms', 'Gyms', 'gym, health club, yoga studio'],
      ['sports-teams', 'Sports teams and federations', 'football club, cricket franchise, sports management, sports federation, national federation, sports league'],
    ]],
    ['hospitality', 'Hotels and travel', 'hospitality, hotel, ski resort, resort, travel, travel services, tourism, tourist'],
    ['salons', 'Salons and spas', 'salon, spa, barber'],
  ]],
  ['professional-services', 'Professional services', 'professional services, consulting, consultancy, law firm, accounting firm, staffing, advertising agency, outsourcing'],
  ['public-sector', 'Government and non-profits', 'public sector, government, public policy, psu, politics, social welfare, global health, informal economy', [
    ['non-profit', 'Non-profits', 'non-profit, nonprofit, ngo, charity, religious institution, heritage'],
  ]],
  ['agriculture', 'Agriculture and fishing', 'agriculture, farming, farm, animal husbandry, cattle feed, fishing, poultry, crop'],
];

const flatten = (branches: Branch[], parent: string | null): Industry[] =>
  branches.flatMap(([id, name, words, inside = []]) => [{ id, name, parent, words: list(words) }, ...flatten(inside, id)]);
export const INDUSTRIES: Industry[] = flatten(TREE, null);
const byId = new Map(INDUSTRIES.map(i => [i.id, i]));

// An id that is also a skill's means the same thing, so a primer written for that skill has the problem.
export const PROBLEMS: { id: string; name: string; words: string[] }[] = [
  { id: 'profitability', name: 'Profit: falling, or how to raise it, through costs or revenue', words: list('profitability, profit, profitable, margin, cost reduction, cost cutting, cut costs, reduce costs, losing money, revenue decline, break even, break-even') },
  { id: 'pricing', name: 'What to charge', words: list('pricing, price, how much to charge, discounting') },
  { id: 'market-entry', name: 'Entering a market or launching something new', words: list('market entry, enter, entering, product launch, launch, launching, new market') },
  { id: 'growth', name: 'Growing sales, customers or capacity', words: list('growth, grow, growing, increase sales, increase revenue, diversification, expansion, expand, scale up') },
  { id: 'retention', name: 'Losing or keeping customers', words: list('retention, churn, losing customers, losing members, customers leaving, members leaving, customer loyalty, keep customers') },
  { id: 'operations', name: 'Running things better: process, capacity, supply chain, quality', words: list('operations, supply chain, bottleneck, inventory, process improvement, turnaround time, productivity, delays, quality control') },
  { id: 'competitive-dynamics', name: 'Competitors, market share and strategy', words: list('competitive, competitor, competition, rival, market share, competitive response, new entrant') },
  { id: 'market-sizing', name: 'Estimating a market or a number', words: list('market sizing, market size, guesstimate, estimate, estimation') },
  { id: 'mna', name: 'Buying, merging with or investing in a company', words: list('m&a, m&a-dd, merger, acquisition, acquire, acquiring, due diligence, buyout, takeover, joint venture') },
  { id: 'marketing', name: 'Brand, advertising and customer segments', words: list('marketing, branding, advertising, brand positioning, customer segment, segmentation, campaign') },
  { id: 'finance', name: 'Funding, valuation and financial statements', words: list('valuation, fundraising, cash flow, working capital, ipo, bankruptcy, financial statement, balance sheet') },
  { id: 'organisation', name: 'People, leadership, culture and how decisions are made', words: list('organisational, organizational, leadership, culture, employee, hiring, attrition, governance, change management, decision making, negotiation') },
  { id: 'technology-change', name: 'Digital change, AI and innovation', words: list('digital transformation, automation, innovation, ai adoption, disruption') },
];

const spaced = (text: string) => ` ${tokenize(text).join(' ')} `;
export const mentions = (text: string, phrase: string) => {
  const wanted = spaced(phrase);
  return wanted.trim() !== '' && spaced(text).includes(wanted);
};
// Longest words first, each taken out once found, so "food & beverage" is not also
// "beverage" and "social media" not also "media".
const finder = (items: { id: string; words: string[] }[]) => {
  const phrases = new Map<string, string[]>();
  for (const { id, words } of items) for (const w of words) phrases.set(spaced(w), [...(phrases.get(spaced(w)) ?? []), id]);
  const longestFirst = [...phrases].sort(([a], [b]) => b.length - a.length);
  return (text: string): string[] => {
    let left = spaced(text);
    const ids = new Set<string>();
    for (const [phrase, named] of longestFirst) {
      if (!left.includes(phrase)) continue;
      left = left.replaceAll(phrase, ' | ');
      for (const id of named) ids.add(id);
    }
    return items.map(i => i.id).filter(id => ids.has(id));
  };
};
const findIndustries = finder(INDUSTRIES);

// An industry and the wider ones around it, closest first: packaged-food, food, fmcg.
export function widen(id: string): string[] {
  const path: string[] = [];
  for (let at = byId.get(id); at; at = at.parent ? byId.get(at.parent) : undefined) path.push(at.id);
  return path;
}

// An industry and every one inside it.
export const within = (id: string): string[] => INDUSTRIES.filter(i => widen(i.id).includes(id)).map(i => i.id);

// The industries a short text names, without the wider ones that hold another it names.
export function industriesIn(text: string): string[] {
  const ids = findIndustries(text);
  return ids.filter(id => !ids.some(other => other !== id && widen(other).includes(id)));
}
export const problemsIn = finder(PROBLEMS);

export const isIndustry = (id: unknown): id is string => typeof id === 'string' && byId.has(id);
export const isProblem = (id: unknown): id is string => PROBLEMS.some(p => p.id === id);
