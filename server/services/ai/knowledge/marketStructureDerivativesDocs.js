/**
 * Stock Market Mechanics, Futures Derivatives, FX & Commodities Mastery
 * =====================================================================
 * Sources:
 * - Zerodha Varsity Module 1: Introduction to Stock Markets (Ch 1–14)
 * - Zerodha Varsity Module 4: Futures Trading (Ch 1–12)
 * - Zerodha Varsity Module 8: Currency & Commodity Futures (Ch 1–17)
 */

const MARKET_STRUCTURE_DERIVATIVES_DOCS = [
  {
    id: 'equity_markets_corporate_actions_ipo_settlement',
    title: 'Stock Market Plumbing: SEBI/Depositories, Return Math (CAGR), IPO/OFS/FPO & Corporate Actions',
    category: 'market_structure',
    difficulty: 'Beginner',
    type: 'Market Foundation Doctrine',
    source: 'Zerodha Varsity Module 1 — Introduction to Stock Markets (Ch 1–14)',
    lastUpdated: '2026-12-05',
    summary: 'Market regulators & clearing (SEBI, NSDL/CDSL, NSCCL/ICCL), Absolute Return vs CAGR, Free-Float Market Cap indices, Book Building / OFS / FPO, Order types (SL/SL-M, CNC/MIS), T+2/BTST short-delivery risk, and 5 Corporate Actions.',
    content: `**Stock Market Architecture, Return Math, Capital Raising & Corporate Actions**:

• **1. Institutional Ecosystem & Account Architecture**:
  - **Regulator**: **SEBI** protects retail investors, mandates disclosures (DRHP/financials), and polices insider trading/manipulation across **NSE & BSE**.
  - **Depositories & Intermediaries**: **NSDL & CDSL** safeguard shares electronically in **DEMAT** accounts via Depository Participants (DPs/Brokers). You need a seamless triad: **Trading Account + DEMAT Account + Single Linked Bank Account**. Clearing Corporations (**NSCCL / ICCL**) act as central counterparty, guaranteeing trade settlement even if the opposite party defaults.

• **2. Return Math & Index Construction**:
  - **Absolute Return** (strictly for horizons <= 1 year): \`[(End Value / Start Value) - 1] × 100\`.
  - **CAGR (Compound Annual Growth Rate)** (> 1 year): \`[(End Value / Start Value)^(1 / n) - 1] × 100\`. Compare CAGR strictly against inflation (~6–8%) and FD (~7%) vs historical Indian Equities (~14–15% long-term CAGR) & Gold (~8%).
  - **Index Weighting (Nifty 50 / Sensex)**: Uses **Free-Float Market Capitalization** (\`Publicly Tradable Shares × CMP\`, excluding locked promoter holdings) for market barometer benchmarking, index derivatives, and portfolio beta hedging.

• **3. IPO, OFS & FPO Capital Markets Lifecycle**:
  - Startup progression: Seed/Angel -> VC (Series A/B) -> Private Equity (Series C+) -> **IPO** via Merchant Bankers (BRLM due diligence, Underwriting, **DRHP**) using **Book Building** (Price Band, Cut-off bid, oversubscription lottery, optional 15% Green Shoe price stabilization) or Fixed Price.
  - **OFS (Offer for Sale)**: Existing promoters/large holders divest stake in top ~200 mcap companies via exchange window within 1–2 days (**ZERO fresh equity dilution**; retail often gets ~5% floor discount).
  - **FPO (Follow-on Public Offer)**: Already-listed company issues **fresh diluted shares** via full DRHP/ASBA mechanics to raise new expansion capital.

• **4. Order Execution, Products & Settlement Mechanics**:
  - **Market Depth**: Displays Top 5 Buyers (Bid) and Sellers (Ask).
  - **Stop-Loss Orders**: **SL-Limit** specifies \`Trigger + Limit price\` (controls fill price, risks non-execution in fast gaps); **SL-M** specifies \`Trigger only\` -> fires Market Order immediately upon trigger (guarantees exit, absorbs slippage!).
  - **Product Codes**: **CNC** (Cash-n-Carry equity delivery, zero leverage), **MIS** (Intraday margin square-off before close), **NRML** (Positional F&O overnight).
  - **Settlement & BTST Warning**: Buying shares settles in DEMAT via **T+2 (moving toward T+1)**. Selling shares before DEMAT delivery (**BTST/ATST**) risks **Short Delivery Auction Penalties** if the original counterparty seller defaulted on delivery!

• **5. Five Corporate Actions & Ex-Date Math**:
  1. **Dividend**: Board declares -> **Record Date** determines eligible holders -> **Ex-Dividend Date** trades 1–2 business days prior. Stock price adjusts down mathematically by dividend amount on Ex-Date.
  2. **Bonus Issue**: Free extra shares capitalized from company reserves (e.g., \`1:1\` doubles share count, halves share price -> total portfolio value unchanged).
  3. **Stock Split**: Divides **Face Value (FV)** (e.g., \`FV 10 -> FV 2\` = 5 shares for 1, price divides by 5). Improves retail affordability/liquidity without creating intrinsic value.
  4. **Rights Issue**: Existing holders offered discounted new shares proportionally; compare Rights Price vs CMP + dilution impact.
  5. **Buyback**: Company buys shares from market/tender -> reduces float, increases **EPS & ROE**, signals management confidence.

• **6. Macro Catalysts & Independent POV**:
  - Monitor **RBI Monetary Policy (Repo Rate, Reverse Repo, CRR)**, **CPI vs WPI** inflation, **IIP**, **PMI (>50 expansion / <50 contraction)**, and Quarterly Earnings vs **Street Expectations** & Guidance. Never trade TV tips—build your own Point of View (POV) via FA/TA/QA.`,
    keywords: [
      'sebi',
      'nsdl',
      'cdsl',
      'nsccl',
      'iccl',
      'cagr',
      'absolute return',
      'free float market cap',
      'ipo',
      'drhp',
      'book building',
      'ofs',
      'offer for sale',
      'fpo',
      'corporate actions',
      'dividend ex date',
      'bonus issue',
      'stock split',
      'rights issue',
      'buyback',
      'cnc',
      'mis',
      'sl-m',
      'btst',
      'short delivery',
      'repo rate',
      'pmi'
    ],
    suggestedFollowups: [
      'How do Futures SPAN + Exposure Margins, M2M settlement, and Impact Cost work?',
      'What is the difference between Bonus Issue and Stock Split?'
    ]
  },
  {
    id: 'futures_margins_m2m_pricing_arbitrage',
    title: 'Futures Trading Mastery: Leverage, SPAN/M2M Settlement, Impact Cost, Cost-of-Carry & Arbitrage',
    category: 'market_structure',
    difficulty: 'Intermediate',
    type: 'Derivatives Doctrine',
    source: 'Zerodha Varsity Module 4 — Futures Trading (Ch 1–11)',
    lastUpdated: '2026-12-05',
    summary: 'Complete Futures math: Contract Value, Leverage wipeout threshold, SPAN vs Exposure Margin & Margin Call, daily M2M reset, CO/BO RMS margin, Impact Cost, Fair Value Pricing, Contango vs Backwardation, Cash & Carry Arbitrage, and Rollover.',
    content: `**Futures Contracts, Margin Mechanics, Fair Value Pricing & Arbitrage**:

• **1. Forwards vs Exchange-Traded Futures**:
  - Over-the-Counter (OTC) **Forwards** suffer Counterparty Default, Illiquidity, No Regulatory Oversight, and Rigid Terms. **Exchange Futures** fix all four via SEBI regulation, Clearing Corporation guarantee, standardized Lot Sizes & Expiries (Near, Mid, Far months), and linear symmetric payoff (**Zero-Sum Game**).

• **2. Contract Value & Leverage Wipeout Arithmetic**:
  - \`Contract Value (CV) = Lot Size × Futures Price\` | \`Leverage Ratio = CV ÷ Initial Margin\`
  - **Critical Survival Rule**: \`Account Wipeout Drop % = 1 ÷ Leverage\`. At \`10x\` leverage (10% margin), a \`10%\` adverse move wipes out **100% of margin**; at \`20x\`, just a \`5%\` move destroys capital! Keep effective portfolio leverage capped below **\`1:10 to 1:12\`** unless hedged.

• **3. SPAN Margin, Exposure Margin, Daily M2M & Margin Calls**:
  - \`Total Initial Margin = SPAN Margin (Minimum Maintenance) + Exposure Margin\`.
  - **Mark-to-Market (M2M)**: Daily at close, profits/losses settle strictly to **Daily Closing Settlement Price** and cash credits/debits occur every night—effectively resetting your trade basis daily!
  - **Margin Call Trigger**: If M2M losses drop cash balance below **SPAN Maintenance Margin**, RMS issues a **Margin Call**—infuse funds immediately or positions are auto-squared off.

• **4. Order Execution Modes (NRML, MIS, CO, BO), Shorting & Impact Cost**:
  - **Cover Order (CO)** & **Bracket Order (BO)**: Require mandatory Stop-Loss attached at entry (BO adds automated Target). Because RMS knows your exact bounded risk, CO/BO require **sharply reduced margin** (and BO ≈ CO margin since brokers price *risk*, not potential reward!).
  - **Multi-Day Shorting Advantage**: Spot Equity restricts short-selling strictly to Intraday (to prevent 20% **Short Delivery Auction penalties**), whereas **Futures enable multi-day Positional Shorts** across entire trends!
  - **Nifty Index Futures & Impact Cost**: Index futures diversify away unsystematic single-stock gaps and incur ultra-low **Impact Cost** (round-trip spread+depth slippage: ~\`0.0125%\` on Nifty futures vs \`0.30%+\` on illiquid single-stock futures!). Always **Roll Over** Near Month -> Mid Month before expiry week illiquidity.

• **5. Futures Fair Value Pricing, Contango/Backwardation & Cash-and-Carry**:
  - **Cost of Carry Formula**:
    \`Fair Futures Price (F) = S × [1 + rf × (Days / 365)] - Dividend\` (or \`S × e^(r×t)\`)
  - **Basis**: Difference between Futures & Spot. Normally \`F > S\` due to positive financing rates (**Contango / Premium**). Ahead of ex-dividends or heavy bearish hedging, \`F < S\` (**Backwardation / Discount**). On **Expiry Day** (\`Days = 0\`), Futures MUST converge forcefully onto Spot (\`F -> S\`).
  - **Cash & Carry Arbitrage**: When Market Futures trade significantly above \`Fair Value\` (more than interest + brokerage/STT), **Buy Spot Shares + Short Overpriced Futures** simultaneously to lock risk-free expiry convergence spread!

• **6. Fact vs Trading Hypothesis**:
  - **Established Fact**: Expiry convergence and Cash-and-Carry parity are enforced mechanically by arbitrageurs and exchange settlement.
  - **Conflicting Misconception**: Trading Futures in a rising market does NOT require holding until expiry—close anytime or roll over if trend remains intact.`,
    keywords: [
      'futures trading',
      'span margin',
      'exposure margin',
      'm2m',
      'mark to market',
      'margin call',
      'contract value',
      'impact cost',
      'bracket order',
      'cover order',
      'cost of carry',
      'contango',
      'backwardation',
      'cash and carry arbitrage',
      'rollover',
      'expiry convergence'
    ],
    suggestedFollowups: [
      'How do you interpret Open Interest + Price + Volume together, and avoid short squeezes?',
      'Walk me through Portfolio Beta Hedging with Index Futures step by step.'
    ]
  },
  {
    id: 'open_interest_volume_beta_hedging_mastery',
    title: 'Open Interest (OI) + Volume 4-Quadrant Matrix & Portfolio Beta Hedging',
    category: 'trading_statistics',
    difficulty: 'Advanced',
    type: 'Flow & Hedging Doctrine',
    source: 'Zerodha Varsity Module 4 — Futures Trading (Ch 10 & Ch 12)',
    lastUpdated: '2026-12-05',
    summary: 'Open Interest creation vs destruction rules, the 4-Quadrant Price/OI interpretation matrix (Long/Short Buildup, Long Unwinding, Short Covering), short-squeeze extremes, and exact Portfolio Beta Hedging math.',
    content: `**Open Interest Analytics & Portfolio Beta Hedging Blueprint**:

• **1. Open Interest (OI) Exact Accounting Rules**:
  - Every derivative transaction pairs 1 Long + 1 Short (= 1 Open Contract). Always: **\`Total Long Contracts === Total Short Contracts\`**!
  - How transactions alter OI:
    1. **Fresh Buyer + Fresh Seller** -> **OI Increases (+1)** (new money entering).
    2. **Fresh Buyer + Existing Long exiting** (transfer) -> **OI Unchanged (0)**.
    3. **Existing Long + Existing Short closing simultaneously** -> **OI Decreases (-1)** (money leaving / liquidation).
  - *OI vs Volume*: Volume rises cumulatively all day counting every turnover; OI expands or contracts reflecting live unclosed interest.

• **2. The 4-Quadrant Price + OI Interpretation Matrix (With Volume Confirmation)**:
  1. **Price UP + OI UP (on rising Volume)** -> **Long Buildup** -> Fresh institutional buyers initiating longs -> **Bullish Continuation**.
  2. **Price DOWN + OI UP (on rising Volume)** -> **Short Buildup** -> Aggressive fresh shorts driving breakdown -> **Bearish Continuation**.
  3. **Price DOWN + OI DOWN** -> **Long Unwinding** -> Profit-booking / capitulation by existing longs; less aggressive bearish conviction -> watch HTF demand bounce.
  4. **Price UP + OI DOWN** -> **Short Covering** -> Shorts rushing to cover losses into rally -> fast squeeze impulse, needs subsequent Long Buildup to sustain!
  - **Tail Risk Rule**: Extreme multi-month OI buildup paired with sudden opposing news triggers **violent Stop-Loss Panic / Short Squeezes**—tighten risk!

• **3. Stock & Portfolio Beta Hedging with Index Futures**:
  - **Step 1 — Individual Beta**: \`β_i = SLOPE(Stock Daily Returns, Index Daily Returns)\` (\`β > 1\` = aggressive high-beta stock; \`β < 1\` = defensive low-beta).
  - **Step 2 — Weighted Portfolio Beta**: \`β_portfolio = Σ (Weight_i × β_i)\`.
  - **Step 3 — Dollar/Rupee Hedge Formula**:
    \`Total Hedge Value = Portfolio Market Value × β_portfolio\`
    \`Index Futures Lots to Short = Hedge Value ÷ (Index Price × Index Lot Size)\`
  - *Worked Example*: Portfolio = \`₹1,000,000\`, \`β_portfolio = 1.25\`, Nifty Futures = \`20,000\`, Lot Size = \`50\` (\`1 Lot CV = ₹1,000,000\`).
    \`Hedge Value = 1,000,000 × 1.25 = ₹1,250,000\`.
    \`Lots = 1,250,000 ÷ 1,000,000 = 1.25 Lots\` -> Must choose **1 Lot (under-hedged by 25%)** or **2 Lots (over-hedged)** due to integer lot indivisibility!
  - **Small-Portfolio Limitation**: Because futures come in bulky indivisible lots, smaller portfolios suffer under/over-hedge slippage—use **ATM/OTM Index Put Options** for cleaner fractional crash protection.

• **4. Fact vs Trading Hypothesis**:
  - **Established Fact**: \`Short Covering\` mathematically lifts price via closing sellers, not new buyers, and integer futures lots prevent exact fractional hedges on small portfolios.
  - **Trading Hypothesis**: Assuming Short Buildup always wins ignores trapped crowds; if price breaks above short-buildup highs, reverse/tighten stops to dodge short-squeeze acceleration.`,
    keywords: [
      'open interest',
      'oi',
      'long buildup',
      'short buildup',
      'long unwinding',
      'short covering',
      'short squeeze',
      'portfolio beta',
      'beta hedging',
      'index futures hedge',
      'under hedge',
      'over hedge'
    ],
    suggestedFollowups: [
      'Explain FX Currency Crossing, Interest Rate Parity, and Hawkish vs Dovish Carry Trades.',
      'How do Black-76 Commodity Options, CTM Explicit Instruction, and Devolvement Margin work?'
    ]
  },
  {
    id: 'currency_fx_mechanics_irp_carry_trade',
    title: 'Currency & FX Futures: Pair Crossing, Interest Rate Parity, Carry Trades & Macro Drivers',
    category: 'forex_mechanics',
    difficulty: 'Intermediate',
    type: 'Macro & FX Doctrine',
    source: 'Zerodha Varsity Module 8 — Currency & Commodity Futures (Ch 1–9)',
    lastUpdated: '2026-12-05',
    summary: 'Base/Quote dual-view quotes, RBI FBIL Reference Rate, USD Cross-Rate conversion, Interest Rate Parity forward premia formula, Hawkish/Dovish CB cycles, Carry Trades, and empirical USD/INR findings.',
    content: `**Currency Futures, Cross Rates & FX Macroeconomic Engine**:

• **1. Currency Pair Quotation & RBI Settlement**:
  - **Dual View Law**: Every FX quote **\`BASE / QUOTE = Value\`** represents a simultaneous exchange—buying \`USD/INR\` buys USD and sells INR. Tick sizes: G7 global pairs \`0.0001\` (\`USDJPY 0.01\`); NSE Indian currency futures \`0.0025\`. Look closely at \`GBP/USD ("Cable")\`, \`EUR/USD\`, \`USD/JPY\`.
  - **USD Vehicle Crossing**: When cross rates aren't liquidly quoted, synthesize via USD: e.g., \`GBP/INR = (GBP/USD) × (USD/INR)\`; \`EUR/JPY = (EUR/USD) × (USD/JPY)\`.
  - **RBI / FBIL Settlement Rate**: Indian currency futures mark daily and settle final expiry (2 business days prior to month-end) against the noon polled Reference Rate (not 3:30 PM close!).

• **2. Forward Premia & Interest Rate Parity (IRP)**:
  - **Exact Valuation Formula**:
    \`Futures Fair Value (F) = Spot × [1 + R_quote × (Days/365)] ÷ [1 + R_base × (Days/365)]\`
  - *Why Futures Trade at a Premium in Emerging Markets*: If India risk-free yield is \`6.5%\` (\`R_quote\`) vs US Fed Funds \`4.5%\` (\`R_base\`), USD/INR Futures **MUST trade above Spot** by ~\`2.0% annualized\` to prevent risk-free borrowing-converting arbitrage!
  - Consequently, **Futures premium reflects interest-rate differential, NOT a bullish directional forecast on USD.**

• **3. Five Core Macro Drivers of FX Trends**:
  1. **Interest Rate Differentials & Carry Trade**: Borrow low-yield funding currencies (\`JPY, CHF\`) to hold high-yield currencies (\`USD, INR, AUD\`). Carry trades grind steadily upward during calm markets—and **crash violently during risk-off shocks** as funded shorts panic-cover!
  2. **Central Bank Stance (**Hawkish vs Dovish**)**: **Hawkish** (prioritizing inflation control via hikes/QT) strengthens currency; **Dovish** (rate cuts/QE stimulus) weakens currency.
  3. **CPI Inflation**: Moderately higher CPI often **lifts** domestic currency short-term if markets price aggressive Central Bank hikes; runaway hyperinflation destroys purchasing power.
  4. **Current Account / Trade Deficit**: Sustained excess imports over exports structurally weighs on domestic currency demand.
  5. **Binary Event Shocks (Brexit / Surprise CB Pivots)**: Liquidity evaporates and gaps explode—adhere to institutional discipline: ***"When in confusion or unpriceable binary uncertainty, do nothing and sit in cash."***

• **4. Empirical Statistical Insights (USD/INR)**:
  - Seasonality testing (Holt-Winters) reveals **negligible exploitable weekday or monthly seasonality** in \`USD/INR\`, and a mild **inverse correlation (~ -0.12)** between Nifty equities and \`USD/INR\` (foreign capital FII outflows sell equities while buying USD).

• **5. Fact vs Hypothesis**:
  - **Established Fact**: Interest Rate Parity mathematically enforces forward exchange premia in unobstructed liquid money markets.
  - **Trading Hypothesis**: Trading FX strictly off Carry yield without stop-losses fails catastrophically during global deleveraging spikes.`,
    keywords: [
      'currency futures',
      'usdinr',
      'eurinr',
      'gbpinr',
      'jpyinr',
      'cross currency',
      'rbi reference rate',
      'interest rate parity',
      'forward premia',
      'hawkish',
      'dovish',
      'carry trade',
      'cable',
      'trade deficit'
    ],
    suggestedFollowups: [
      'Explain MCX Commodity Tick P&L math, Brent vs WTI, and Natural Gas risk.',
      'How do Black-76 Commodity Options, CTM Explicit Instruction, and Devolvement Margin work?'
    ]
  },
  {
    id: 'commodities_precious_energy_metals_agri_options',
    title: 'Commodity Futures & Options: Tick Math, Bullion/Brent-WTI/Metals/Agri, Black-76, CTM & Devolvement',
    category: 'commodities',
    difficulty: 'Advanced',
    type: 'Commodities & Options Doctrine',
    source: 'Zerodha Varsity Module 8 — Currency & Commodity Futures (Ch 10–17)',
    lastUpdated: '2026-12-05',
    summary: 'Commodity tick P&L formula, physical delivery & MCX-COMEX landed parity, Gold/Silver twins, Brent vs WTI API gravity & Upstream/Downstream oil dynamics, Amaranth/Sumitomo blowup lessons, Agri circuits, and Commodity Options Black-76 + CTM + Devolvement rules.',
    content: `**Commodity Futures Complexes & Options-on-Futures Mastery**:

• **1. Tick P&L Arithmetic, Compulsory Delivery & Cross-Exchange Parity**:
  - **Exact Formula**: **\`P&L per Tick = (Lot Size ÷ Price Quotation Unit) × Tick Size\`**.
    *Examples (MCX)*: Gold Big (\`1 kg lot\`, quoted per \`10g\` -> multiplier \`100\`, tick \`₹1\` = \`₹100/tick\`); Silver Big (\`30 kg\`, quoted per \`1 kg\`, tick \`₹1\` = \`₹30/tick\`). Always verify Big vs Mini vs Guinea/Micro specs before sizing!
  - **Physical Compulsory Delivery Risk**: Metals, Bullion, and Agri settle physically into exchange-designated vaults upon expiry (**roll/exit strictly before tender period \`T-5\` days**!). Spot convergence holds ONLY at the designated delivery center adjusted for VAT/GST, duties, and freight.
  - **Global Parity Warning**: Domestic Gold prices follow **\`COMEX Gold × USD/INR + Import Duty + CIF Premiums\`**—spread deviations rarely represent naive risk-free arbitrage due to FX and customs costs.

• **2. Complex Drivers & Historical Institutional Lessons**:
  - **Bullion Twins (Gold & Silver)**: **Gold** (London AM/PM Fix, Real Yields inverse, DXY inverse, geopolitical & inflation hedge); **Silver** correlates ~**\`0.7–0.8\`** with Gold while swinging wilder due to heavy **industrial/solar/EV fabrication demand**.
  - **Crude Oil (Brent vs WTI)**: **Brent** (sea-borne North Sea light-sweet global benchmark) vs **WTI** (Cushing landlocked ultra-light sweet US benchmark). **API Gravity** (>10 floats; higher = lighter) & **Sulfur (<0.5% = "Sweet")** govern refining yield. Driven by **OPEC+ quotas, US Shale supply, and Weekly EIA Inventory (Wednesdays EST)**. **Value Chain See-Saw**: Rising oil lifts **Upstream (E&P)** margins while squeezing **Downstream (Refiners/OMCs Crack Spreads)**; **Midstream** pipelines remain volume-linked.
  - **Base Metals & Natural Gas**: **Copper** (global growth barometer — remember **Sumitomo Corp's $5B loss** physical manipulation blowup); **Aluminium** requires extreme **~17.4 MWh/ton smelting electricity** (linked tightly to power/coal costs). **Natural Gas** fluctuates violently on US storage & weather/hurricanes (**Amaranth Advisors $6B collapse** proved calendar-spread over-leverage kills!).
  - **Agri Commodities (Cardamom, Mentha Oil, Guar)**: Shaped strictly by **Kharif (SW Monsoon)** vs **Rabi (NE Monsoon)** sowing; brokers ban **MIS intraday margin** due to frequent daily **Circuit Filter lockouts** creating extreme gap risk.

• **3. Commodity Options on Futures: Black-76, CTM & Devolvement Margin**:
  - Commodity options settle **into active Futures contracts** (not direct cash) and are priced using the **Black-76 Model** (inputs **Futures Price \`F\`** rather than Spot \`S\`, discounted by \`e^(-r*t)\`).
  - **Close-To-the-Money (CTM) Exercise Rule**: Options inside the **CTM band (~ATM ± 2 or 3 strikes)** require **Explicit Exercise Instruction** from buyers on expiry or they expire worthless! Options deeper **In-The-Money (beyond CTM)** **AUTO-DEVOLVE** into Futures unless a **Contrary ("Do Not Exercise") Instruction** is submitted!
  - **Devolvement Margin Escalation**: Exchanges progressively hike **Devolvement Margin** (~25–50% on \`T-1\`, up to 100% by expiry day) on long ITM/CTM buyers to cover post-expiry Futures margin!
  - **Exact Devolvement Mapping**:
    - \`Long Call -> Long Futures\` | \`Short Call -> Short Futures\`
    - \`Long Put -> Short Futures\` | \`Short Put -> Long Futures\`

• **4. Fact vs Conflicting Exchange Mechanics**:
  - **Established Fact**: Commodity options inherit Black-76 futures pricing and physical/devolvement risk near tender windows—leaving unmonitored ITM long options open through expiry accidentally turns tiny option capital into huge Futures margin calls!`,
    keywords: [
      'commodity futures',
      'mcx',
      'tick size',
      'compulsory delivery',
      'brent vs wti',
      'api gravity',
      'eia inventory',
      'upstream downstream',
      'natural gas',
      'amaranth',
      'copper',
      'sumitomo',
      'aluminium smelting',
      'kharif rabi',
      'circuit filter',
      'black 76',
      'ctm',
      'close to the money',
      'devolvement',
      'devolvement margin',
      'explicit instruction',
      'contrary instruction'
    ],
    suggestedFollowups: [
      'What Futures position do I receive if a Long Put or Long Call commodity option devolves?',
      'Explain why Gold has MCX-COMEX landed parity instead of risk-free arbitrage.'
    ]
  }
];

module.exports = MARKET_STRUCTURE_DERIVATIVES_DOCS;
