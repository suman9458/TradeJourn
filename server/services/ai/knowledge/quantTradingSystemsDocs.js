/**
 * Quantitative & Systematic Trading Systems Knowledge Modules
 * ============================================================
 * Source: Zerodha Varsity — Module 10: Trading Systems (Chapters 1–16)
 */

const QUANT_TRADING_SYSTEMS_DOCS = [
  {
    id: 'systematic_pair_trading_correlation_method',
    title: 'Systematic Trading Architecture & Pair Trading Method 1 (Correlation & Density Curve)',
    category: 'strategy_design',
    difficulty: 'Intermediate',
    type: 'Quantitative System Blueprint',
    source: 'Zerodha Varsity Module 10 — Trading Systems (Ch 1–6)',
    lastUpdated: '2026-12-05',
    summary: 'Building rule-based black-box systems (Inputs -> Logic -> Output -> Decision) and executing Pair Trading Method 1 using sector matching, return correlation (>=0.75), Spread/Ratio tracking, and Normal Density triggers.',
    content: `**Trading System Architecture & Correlation Pair Trading (Method 1)**:

• **1. What Defines a Real Trading System**:
  - Every institutional trading system flows strictly through 4 quantifiable stages: **\`Inputs (Clean OHLCV/Factors) -> Logic (Objective Mathematical Rules) -> Output (Quantifiable Metric) -> Decision (Automated Buy/Sell/Flat Action)\`**.
  - Contrast against amateur **"systematic deduction"** (retroactively reading charts and making subjective "rules" without backtesting or rigid trigger numbers).

• **2. Pair Trading Method 1 (Mark Whistler Correlation Model)**:
  - **Universe Selection**: Pair two fundamentally linked businesses in the **same sector** reacting to identical macro catalysts (e.g., HDFC Bank / ICICI Bank, Axis Bank / ICICI Bank, TCS / Infosys).
  - **Mandatory Data Hygiene**: Align identical timestamps AND verify historical close prices are **adjusted for Stock Splits and Bonus Issues** (unadjusted splits create fake 50% ratio crashes!).
  - **Three Core Pair Metrics**:
    1. **Spread**: Difference between daily changes or weighted values (\`ΔS1 - ΔS2\`).
    2. **Differential**: Raw closing subtraction (\`Stock A - Stock B\`).
    3. **Ratio (Preferred Normalized Scale)**: \`Ratio = Stock A / Stock B\`.
  - **Correlation Filter Rule**: Compute \`CORREL(Returns_A, Returns_B)\` using **daily percentage returns**, NOT raw prices (trending stock prices inflate spurious correlation!). Require **Correlation \`>= 0.75\`** (ideally \`>= 0.80\`).

• **3. Normal Distribution Density Curve Triggers (\`NORM.DIST\`)**:
  - Track the rolling Ratio series' **Mean (\`μ\`)** and **Standard Deviation (\`σ\`)**, then evaluate cumulative normal probability via **\`Density = NORM.DIST(Today Ratio, Mean, SD, TRUE)\`**:
    - Mean center = \`0.50\`
    - **±1 SD** covers \`68%\` (\`0.16\` lower / \`0.84\` upper)
    - **±2 SD** triggers statistical extreme (\`0.025\` lower / \`0.975\` upper)
    - **±3 SD** boundary (\`0.003\` lower / \`0.997\` upper)
  - **LONG PAIR TRADE (Ratio Over-Sold: Density \`0.025\` down to \`0.003\`)**:
    - Action: **Buy Numerator (Stock A) AND Simultaneously Short Denominator (Stock B)**.
    - Target: Exit both legs when Density mean-reverts back up to **\`>= 0.25\`** (conservative) or \`0.50\`.
    - Stop-Loss: Exit immediately if Density breaches **\`< 0.003\`** (-3 SD structural breakdown).
  - **SHORT PAIR TRADE (Ratio Over-Bought: Density \`0.975\` up to \`0.997\`)**:
    - Action: **Short Numerator (Stock A) AND Simultaneously Buy Denominator (Stock B)**.
    - Target: Exit both legs when Density reverts down to **\`<= 0.75\`** (or \`0.50\`).
    - Stop-Loss: Exit if Density breaks **\`> 0.997\`** (+3 SD).

• **4. Fact vs Trading Hypothesis & Key Limitations**:
  - **Established Fact**: Market-neutral long/short pairs eliminate broad index beta exposure while targeting relative sector mispricing.
  - **Conflicting Methodology / Caveat**: Correlation only tells you two stocks move in similar directions **today**; it does NOT mathematically guarantee their Ratio/Spread will mean-revert over time (structural earnings shocks in one company can break Ratio mean-reversion permanently—hence institutional desks upgrade to Method 2 Cointegration).`,
    keywords: [
      'pair trading',
      'mark whistler',
      'correlation',
      'density curve',
      'norm.dist',
      'ratio tracking',
      'differential',
      'spread trading',
      'trading system',
      'mean reversion',
      'convergence',
      'divergence'
    ],
    suggestedFollowups: [
      'Why is Cointegration (Method 2) superior to simple Correlation for Pair Trading?',
      'Show me the Z-Score and Error Ratio rules for Statistical Arbitrage.'
    ]
  },
  {
    id: 'statistical_arbitrage_cointegration_adf_zscore',
    title: 'Statistical Arbitrage: Linear Regression, Error Ratio, ADF Test & Residual Z-Score',
    category: 'strategy_design',
    difficulty: 'Advanced',
    type: 'Quantitative System Blueprint',
    source: 'Zerodha Varsity Module 10 — Trading Systems (Ch 7–13)',
    lastUpdated: '2026-12-05',
    summary: 'Institutional Cointegration pair trading using OLS Linear Regression, Error Ratio selection, Augmented Dickey-Fuller (ADF p <= 0.05) stationarity test, Residual Z-Score (±2.5 / ±1.0 / ±3.0) triggers, and Beta-neutral sizing.',
    content: `**Statistical Arbitrage / Pair Trading Method 2 (Cointegration Blueprint)**:

• **1. Why Cointegration Beats Correlation**:
  Two non-stationary price series are **cointegrated** when a specific weighted linear combination (**Residuals \`ε\`**) stays stationary around a constant mean over time—meaning temporary divergences statistically snap back like a rubber band.

• **2. Step 1 & 2 — OLS Regression & Error Ratio Selection (\`y = M*x + c + ε\`)**:
  - Always regress BOTH directions on 150–250 daily closing observations: **\`A on B\`** and **\`B on A\`**.
  - Evaluate **Error Ratio = \`Standard Error of Intercept / Standard Error of Regression\`**.
  - **Selection Rule**: Designate whichever equation yields the **LOWER Error Ratio** as your canonical model (\`Y = Dependent Stock\`, \`X = Independent Stock\`, Slope \`M = Beta Ratio\`). Also inspect \`Intercept / Price\`: reject pairs where an oversized constant \`c\` explains most of \`Y\`'s price rather than co-movement with \`X\`.
  - **Mandatory Sign Check**: Slope **Beta (\`M\`) MUST be positive** (both sector peers moving economically together).

• **3. Step 3 — Residual Stationarity & Augmented Dickey-Fuller (ADF) Test**:
  - Compute daily Residuals: **\`ε_t = Actual_Y - (M * X_t + c)\`**.
  - A tradable stationary series exhibits constant mean (~0), bounded Variance/Standard Deviation (\`Sigma σ\`), and near-zero lag autocorrelation.
  - Validate mathematically via **ADF Test**: Reject random-walk non-stationarity ONLY when **\`p-value <= 0.05\`** (95%+ statistical confidence of stationarity). Pairs with \`p > 0.05\` are disqualified!

• **4. Step 4 — Z-Score Trade Triggers & Beta-Neutral Position Sizing**:
  - Formula: **\`Z-Score = Today's Residual / Sigma (σ) of Residuals\`**.
  - **LONG SPREAD (Expect Y to outperform X)**:
    - Entry Trigger: **\`Z <= -2.5\`** -> **Buy Y AND Short \`(Beta × Value)\` of X**.
    - Take-Profit Target: Exit both legs when \`Z\` mean-reverts back up to **\`-1.0\`** (or \`0.0\`).
    - Stop-Loss Invalidation: Close immediately if **\`Z <= -3.0\`** (regime breakdown!).
  - **SHORT SPREAD (Expect Y to underperform X)**:
    - Entry Trigger: **\`Z >= +2.5\`** -> **Short Y AND Buy \`(Beta × Value)\` of X**.
    - Take-Profit Target: Exit both legs when \`Z\` reverts down to **\`+1.0\`** (or \`0.0\`).
    - Stop-Loss Invalidation: Close immediately if **\`Z >= +3.0\`**.
  - **Beta-Neutral Sizing Rule**: Do NOT trade equal share counts (\`1 lot vs 1 lot\`) blindly! Multiply notional size by Regression Slope \`M\`: e.g., if \`Beta M = 0.65\` and Lot Value of Y is ₹650k, hedge with \`0.65 × ₹650k ≈ ₹422.5k\` of X using matched futures lot multiples.

• **5. Fact vs Trading Hypothesis & Regime Risk**:
  - **Established Fact**: If \`ε_t\` passes ADF \`p <= 0.05\` in-sample, the regression residual was historically stationary over that window.
  - **Trading Hypothesis**: Future residuals will remain stationary. **Risk Warning**: Corporate mergers, regulatory bans, or structural earnings surprises break historical cointegration instantly—never widen stops beyond \`±3.0 Z\`.`,
    keywords: [
      'cointegration',
      'statistical arbitrage',
      'stat arb',
      'adf test',
      'augmented dickey fuller',
      'p-value',
      'error ratio',
      'linear regression',
      'residuals',
      'z-score',
      'z score',
      'stationarity',
      'beta neutral'
    ],
    suggestedFollowups: [
      'How do I pick X vs Y in linear regression using the Error Ratio?',
      'Explain Futures Calendar Spread mean reversion rules.'
    ]
  },
  {
    id: 'futures_calendar_spreads_mean_reversion',
    title: 'Futures Calendar Spreads: Cost-of-Carry Dislocation & Ultra-Short Mean Reversion',
    category: 'strategy_design',
    difficulty: 'Intermediate',
    type: 'Quantitative System Blueprint',
    source: 'Zerodha Varsity Module 10 — Trading Systems (Ch 14)',
    lastUpdated: '2026-12-05',
    summary: 'Trading near-month vs current-month futures spreads on the same underlying using continuous Mean ± 1 SD reversion bands, low margin mechanics, and transaction-cost discipline.',
    content: `**Futures Calendar Spreads Systematic Playbook**:

• **1. Structural Concept**:
  - A **Calendar Spread** takes simultaneous opposite futures positions on the **exact same underlying stock or index** across two consecutive expiry months:
    \`Spread = Near Month Futures Price - Current Month Futures Price\` (alternatively Far vs Near).
  - Because both legs belong to the same underlying, directional equity/index risk cancels out, leaving pure **cost-of-carry, liquidity demand, and rollover supply-demand dislocation**.

• **2. Quantitative Rules & Statistical Triggers**:
  - Construct a continuous historical spread series (\`Near - Current\`), accounting cleanly for contract expiry transitions.
  - Calculate historical **Mean (\`μ\`)** and **Standard Deviation (\`σ\`)**:
    - **Short Spread Signal**: When \`Spread > Mean + 1 SD\` -> **Sell Near Month Futures AND Buy Current Month Futures**; exit both when Spread narrows back to **\`Mean\`**.
    - **Long Spread Signal**: When \`Spread < Mean - 1 SD\` -> **Buy Near Month Futures AND Sell Current Month Futures**; exit both when Spread widens back to **\`Mean\`**.

• **3. Execution Characteristics & Hidden Costs**:
  - **Low Margin Benefit**: Exchanges recognize hedged zero-directional risk and charge sharply lower Calendar Spread margin compared to outright futures.
  - **Ultra-Short Holding Window**: Most calendar dislocations revert within **1 to 2 trading days**, frequently clustering around **expiry rollover week** when institutions close Current Month and open Near Month simultaneously.
  - **CRITICAL Transaction Cost Warning**: Because spread point targets are compact, high brokerage, STT, stamp duty, and bid-ask slippage on 4 leg fills (2 entries + 2 exits) can turn a gross-positive spread strategy net-negative! Trade strictly with zero/low discount brokerage and top-tier liquidity names.
  - **Separate Backtesting Rule**: Never lump Long-spread and Short-spread stats together—always **backtest long-spread vs short-spread performance separately**, since bullish/bearish rollover skew affects asymmetry.

• **4. Fact vs Trading Hypothesis**:
  - **Established Fact**: Ahead of dividends, short squeezes, or expiry rollover waves, near-vs-current futures basis temporarily deviates from theoretical \`S * r * Δt\` carry cost.
  - **Trading Hypothesis**: Mean ± 1 SD spread spikes normalize within 1–2 days; avoid holding into thin illiquid strikes or sudden dividend/corporate announcement windows.`,
    keywords: [
      'calendar spread',
      'near month',
      'current month',
      'futures spread',
      'rollover spread',
      'mean reversion',
      '1 sd',
      'spread margin',
      'transaction cost'
    ],
    suggestedFollowups: [
      'How do I build and rebalance a systematic Momentum Portfolio?',
      'What is Cost of Carry and Fair Value in Equity Futures?'
    ]
  },
  {
    id: 'systematic_momentum_portfolio_construction',
    title: 'Systematic Momentum Portfolio Construction, Rebalancing & Regime Vulnerabilities',
    category: 'strategy_design',
    difficulty: 'Intermediate',
    type: 'Portfolio System Blueprint',
    source: 'Zerodha Varsity Module 10 — Trading Systems (Ch 15–16)',
    lastUpdated: '2026-12-05',
    summary: 'Cross-sectional quantitative momentum framework: liquid 150–200 stock universe, adjusted 12M return ranking, equal-weighted Top 10–15 basket, monthly rebalancing, and bear/sideways regime caveats.',
    content: `**Systematic Momentum Portfolio Blueprint (Zerodha Varsity Ch 15–16)**:

• **1. Core Edge Philosophy**:
  - **Momentum** measures the rate of change of returns (\`[(Price_end / Price_start) - 1] * 100\`). Unlike mean reversion, momentum capitalizes on institutional accumulation lag, earnings surprise drift, and trend persistence: *"Winners keep winning over medium horizons."*

• **2. Step-by-Step Construction Rules**:
  1. **Filter Liquid Institutional Universe**: Restrict universe strictly to the **Top 150–200 most liquid stocks** (e.g., NSE F&O segment or Nifty 200) to avoid micro-cap upper/lower circuits and impact-cost traps.
  2. **Clean Corporate-Action History**: Collect minimum **12 months** of historical close data strictly adjusted for Splits, Bonuses, and Mergers.
  3. **Measure Momentum Factor**: Compute trailing **12-month returns** (variants use 6-month, 3-month, risk-adjusted return \`Return / Volatility\`, or blend with fundamental YoY Sales / EPS / EBITDA momentum).
  4. **Rank & Select Portfolio**: Sort all 150–200 stocks descending by return; select **Top 10 to 15 stocks**.
  5. **Weighting Scheme**: Allocate **Equal Weight** (e.g., \`10% each across Top 10\`) rather than market-cap weight so mega-caps don't choke out agile mid-cap leaders (or inverse-volatility weight for risk parity).
  6. **Disciplined Monthly Rebalancing**: On a fixed monthly schedule (e.g., final trading day close), rank fresh returns—sell any stock falling out of the Top 10–15 and rotate proceeds into incoming leaders mechanically. Never override rules out of fear of "buying at highs."

• **3. Critical Regime Vulnerability (Pro Risk Caveat)**:
  - Momentum systems **thrive in sustained Bull / Trending Markets** and typically outperform buy-and-hold benchmarks substantially during growth cycles.
  - However, momentum suffers brutal **"Momentum Whipsaws & Crashes"** during **sharp Bear Market reversals or prolonged sideways choppy ranges**, when high-beta former winners drop hardest.
  - **Risk Mitigation**: Professionals combine momentum rankings with a broad-index macro regime filter (e.g., pause new longs or rotate into Treasury/Liquid Bees if Nifty closes below its 200-day SMA).

• **4. Fact vs Trading Hypothesis**:
  - **Established Fact**: Cross-sectional momentum has persisted empirically across global equities, currencies, and commodities for decades, documented extensively by Jegadeesh & Titman and Cliff Asness (AQR).
  - **Trading Hypothesis**: Mechanical monthly rebalancing captures behavioral herding while containing tax/turnover drag; requires strict survivorship-bias-free backtesting before live capital commitment.`,
    keywords: [
      'momentum portfolio',
      'momentum strategy',
      'rate of change',
      'monthly rebalancing',
      'equal weight',
      'top 15 stocks',
      'momentum crash',
      'regime filter',
      'fundamental momentum',
      'technical momentum'
    ],
    suggestedFollowups: [
      'How do I optimize portfolio weights using Variance-Covariance Matrix and Efficient Frontier?',
      'What happens to momentum strategies in a sideways or bear market?'
    ]
  }
];

module.exports = QUANT_TRADING_SYSTEMS_DOCS;
