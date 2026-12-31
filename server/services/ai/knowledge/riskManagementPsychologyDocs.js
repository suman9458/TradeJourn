/**
 * Risk Management, Portfolio Optimization & Cognitive Trading Psychology
 * =====================================================================
 * Source: Zerodha Varsity — Module 9: Risk Management & Trading Psychology (Ch 1–16)
 */

const RISK_MANAGEMENT_PSYCHOLOGY_DOCS = [
  {
    id: 'portfolio_math_covariance_efficient_frontier',
    title: 'Portfolio Optimization: Variance-Covariance Matrix, Diversification & Efficient Frontier',
    category: 'risk_management',
    difficulty: 'Advanced',
    type: 'Quantitative Portfolio Doctrine',
    source: 'Zerodha Varsity Module 9 — Risk & Psychology (Ch 1–8)',
    lastUpdated: '2026-12-05',
    summary: 'Decomposing Systematic vs Unsystematic risk, computing Variance-Covariance & Correlation matrices, Portfolio Volatility formula, Base-100 Equity Curve normalization, and Markowitz Efficient Frontier optimization.',
    content: `**Portfolio Risk Math, Covariance Matrices & Efficient Frontier**:

• **1. Unsystematic vs Systematic Risk**:
  - **Unsystematic (Idiosyncratic) Risk**: Company/sector-specific shocks (e.g., fraud, factory fire, CEO exit). Empirically diversifiable: expanding from 1 to **~15–21 uncorrelated stocks** sharply reduces portfolio variance toward the systematic floor.
  - **Systematic (Market) Risk**: Interest rate shocks, recessions, geopolitical crises affecting ALL equities simultaneously. Cannot be diversified away—must be hedged via **Index Futures/Options or Cash**.

• **2. Portfolio Return, Covariance & Matrix Volatility Formula**:
  - **Expected Portfolio Return**: \`E(Rp) = Σ (Wi × Ri)\`
  - **Sample Variance & Volatility**: \`σ² = Σ(Ri - μ)² / (n - 1)\`; \`σ = √σ²\`.
  - **Covariance & Correlation**: \`Cov(X, Y) = Σ[(xi - μx)(yi - μy)] / (n - 1)\`; \`Corr(X, Y) = Cov(X, Y) / (σx × σy)\` (bounded between \`-1.0\` and \`+1.0\`).
  - **Variance-Covariance Matrix**: Using daily excess-return matrix \`X\`, compute **\`V = (1 / n) × X^T × X\`**. Diagonal entries hold asset variances; off-diagonals hold pairwise covariances.
  - **Multi-Asset Portfolio Volatility**:
    \`Portfolio Variance (σp²) = (W × SD)^T × Correlation_Matrix × (W × SD)\`
    \`Portfolio Volatility (σp) = √σp²\`. Notice: Adding low- or negatively-correlated assets makes \`σp\` strictly **lower than the weighted average of individual volatilities**!

• **3. Normalization & Annualization Rules**:
  - **Normalized Equity Curve**: Rebase every asset/portfolio to **100** at Day 0 (\`Index_t = Index_{t-1} × (1 + r_t)\`) to evaluate compounding trajectory fairly across different share prices.
  - **Annualization**: \`Annualized Mean ≈ Daily Mean × 252\`; **\`Annualized Volatility = Daily SD × √252\`** (sqrt of time rule). Under normal approximations, \`μ ± 1σ\` holds ~68.3%, \`± 2σ\` ~95.4%, \`± 3σ\` ~99.7% of returns.

• **4. Efficient Frontier (Markowitz Optimization)**:
  - Simulating thousands of asset weights across Risk (X-axis \`σp\`) vs Return (Y-axis \`E(Rp)\`) forms a bullet-shaped **Efficient Frontier**:
    - **Minimum Variance Portfolio (MVP)**: The leftmost nose yielding lowest achievable volatility.
    - **Optimal Risk Portfolios**: Points strictly along the **upper-left curve** yielding Maximum Return for any chosen volatility cap (using constrained solver \`Σ Wi = 1, Wi >= 0\`). Any allocation inside/below the frontier is mathematically suboptimal.

• **5. Fact vs Hypothesis & Practical Caveat**:
  - **Established Fact**: Portfolio variance shrinks mathematically whenever cross-asset correlations \`ρ < 1\`.
  - **Risk Warning**: Historical correlations are **unstable during market crashes**—assets correlated at \`0.3\` in calm bull markets routinely spike toward \`+0.9\` during liquidity panics, undermining naive unhedged optimization.`,
    keywords: [
      'variance covariance matrix',
      'efficient frontier',
      'minimum variance portfolio',
      'portfolio volatility',
      'unsystematic risk',
      'systematic risk',
      'covariance',
      'correlation matrix',
      'normalized equity curve',
      'annualized volatility',
      'diversification'
    ],
    suggestedFollowups: [
      'How do Value at Risk (VaR) and Conditional VaR (CVaR) measure extreme crash losses?',
      'How many stocks remove unsystematic risk?'
    ]
  },
  {
    id: 'value_at_risk_var_cvar_tail_risk',
    title: 'Tail Risk Protection: Value at Risk (VaR) & Conditional VaR (CVaR / Expected Shortfall)',
    category: 'risk_management',
    difficulty: 'Advanced',
    type: 'Quantitative Risk Metric',
    source: 'Zerodha Varsity Module 9 — Risk & Psychology (Ch 10)',
    lastUpdated: '2026-12-05',
    summary: 'Quantifying left-tail portfolio crash risk beyond Gaussian normal curves using 95%/99% Value at Risk (VaR) and Conditional VaR (CVaR / Expected Shortfall), illustrated by Black Monday 1987.',
    content: `**Value at Risk (VaR) & Conditional VaR (CVaR / Expected Shortfall)**:

• **1. Why Normal Distribution Models Fail in Crises**:
  - On **Black Monday (October 19, 1987)**, the Dow Jones plunged **-22.6% in a single day**—mathematically a ~20-sigma event practically impossible under standard Bell Curve assumptions. Real financial returns exhibit **Fat Tails (Leptokurtosis)** and crash clustering.

• **2. Value at Risk (VaR) Calculation (Historical Simulation Method)**:
  - **Step 1**: Gather 1–3 years of daily portfolio returns and audit distribution histogram.
  - **Step 2**: Sort all historical daily returns strictly from **worst loss to best gain**.
  - **Step 3**: Locate your confidence percentile:
    - **95% Daily VaR**: The return threshold at the worst **5th percentile** (e.g., \`-2.8%\` -> \`-$2,800\` on a \`$100,000\` account). Meaning: *"With 95% confidence under historical behavior, daily loss will not exceed $2,800—and roughly 1 trading day every month (~5%) CAN lose MORE than $2,800."*
    - **99% Daily VaR**: The 1st-percentile worst-case daily boundary (~2.5 days per year exceed this!).

• **3. Conditional VaR (CVaR / Expected Shortfall) — Institutional Upgrade**:
  - **Fatal Flaw of VaR**: VaR only tells you the minimum loss at the 5% cutoff; it stays completely blind to whether that worst 5% loses \`-3%\` or blows up \`-35%\`!
  - **CVaR Formula**: Compute the **arithmetic mean of ALL daily returns strictly worse than the 95% VaR threshold** (i.e., the average of the worst 5% tail).
  - Example: If 95% VaR is \`-2.8%\`, while the worst 5% tail includes \`-3.1%, -4.5%, -8.2%, -11.4%\`, then **95% CVaR = Average = \`-6.8%\` (\`-$6,800\`)**—revealing true Black Swan survival danger.

• **4. Fact vs Trading Hypothesis**:
  - **Established Fact**: CVaR is mathematically a coherent risk measure (unlike VaR, CVaR rewards diversification sub-additively) and captures severe tail asymmetry.
  - **Limitation**: Both historical VaR and CVaR remain backward-looking; during unprecedented structural shocks, always enforce **hard pre-trade stop-losses, portfolio heat caps, or OTM Put hedges**.`,
    keywords: [
      'value at risk',
      'var',
      'conditional var',
      'cvar',
      'expected shortfall',
      'tail risk',
      'black swan',
      'black monday',
      'fat tails',
      '95% var'
    ],
    suggestedFollowups: [
      'Compare Van Tharp Core Equity, Total Equity, and Reduced Total Equity models.',
      'What is Kelly Criterion vs Percentage Risk position sizing?'
    ]
  },
  {
    id: 'gamblers_fallacy_asymmetric_recovery_equity_models',
    title: 'Gambler’s Fallacy, Asymmetric Recovery Trauma & Van Tharp Equity Tracking Models',
    category: 'risk_management',
    difficulty: 'Intermediate',
    type: 'Capital Survival Doctrine',
    source: 'Zerodha Varsity Module 9 — Risk & Psychology (Ch 11–13)',
    lastUpdated: '2026-12-05',
    summary: 'Avoiding Martingale / Gambler’s Fallacy, managing Asymmetric Drawdown Recovery & Recovery Trauma, and selecting Reduced Total Equity over dangerous Total Equity for sizing.',
    content: `**Gambler’s Fallacy, Recovery Math & Equity Tracking Discipline**:

• **1. Mark Douglas & Larry Hite Principle ("80% Money Management, 20% Strategy")**:
  - Survival comes first: *"If you don't bet, you can't win. If you lose all your chips, you can't bet."* Even a 60% win-rate edge goes broke with reckless position sizing.

• **2. Gambler's Fallacy & Statistical Independence**:
  - **The Fallacy**: Believing that after 5 consecutive losing trades, Trade #6 is "statistically due to be a winner" (and doubling size via Martingale), OR cutting size arbitrarily after 4 winners expecting a loss.
  - **Truth**: Provided your edge hasn't changed, **each trade outcome is statistically independent** (like a coin toss—previous tails do not make the next flip more likely to land heads). Always keep position risk percentage fixed per your plan, scaling size **down** smoothly only as total equity contracts!

• **3. Asymmetric Drawdown Recovery & Small-Account Recovery Trauma**:
  - Losses hurt exponentially because recovered returns compound off a shrunk principal base:
    - \`5% Loss -> +5.26% needed\` | \`10% Loss -> +11.11% needed\` | \`20% Loss -> +25.0% needed\`
    - \`30% Loss -> +42.86% needed\` | \`40% Loss -> +66.67% needed\` | **\`50% Loss -> +100.0% needed\`**
    - **\`75% Loss -> +300.0% needed\`** | **\`90% Loss -> +900.0% needed\`**
  - **Recovery Trauma**: Traders starting with small capital frequently take huge risks (5–10% per trade), lose 40–60% early, and suffer psychological paralysis or desperate revenge oversizing trying to dig back to breakeven.

• **4. Van Tharp’s 3 Equity Tracking Models (CRITICAL Sizing Base)**:
  Which account number should your Position Size % multiply?
  1. **Core Equity**: Starting Cash MINUS total open initial stop-loss risk. Ignores unrealized gains completely (very conservative).
  2. **Total Equity**: Cash PLUS full open mark-to-market unrealized profits. **WARNING**: Sizing new trades off paper gains accelerates blowups during sudden reversals!
  3. **Reduced Total Equity (Pro Standard)**:
     \`Reduced Total Equity = Free Cash + ONLY Unrealized Profits Strictly Locked In by Moved Trailing Stop-Losses\`.
     Allows geometric compounding on **risk-free locked runners** without ever leveraging vulnerable floating paper profit.

• **5. Fact vs Trading Hypothesis**:
  - **Established Fact**: Drawdown recovery asymmetry (\`D / (1 - D)\`) is pure arithmetic invariance across every market.
  - **Conflicting Preferences**: Systematic trend-followers prefer Reduced Total Equity to pyramid winning trends safely; conservative prop-challenge traders prefer Core Equity to shield Trailing High-Water Mark DD limits.`,
    keywords: [
      'gamblers fallacy',
      'recovery trauma',
      'asymmetric recovery',
      'reduced total equity',
      'core equity',
      'total equity',
      'van tharp',
      'mark douglas',
      'larry hite',
      'martingale',
      'drawdown recovery'
    ],
    suggestedFollowups: [
      'How do I apply Van Tharp Percentage Volatility and Fractional Kelly sizing?',
      'What are the 6 major cognitive trading biases that destroy discipline?'
    ]
  },
  {
    id: 'van_tharp_position_sizing_volatility_kelly',
    title: 'Pro Position Sizing Models: Percentage Risk, ATR Volatility Sizing & Fractional Kelly Criterion',
    category: 'position_sizing',
    difficulty: 'Advanced',
    type: 'Position Sizing Calculator Doctrine',
    source: 'Zerodha Varsity Module 9 — Risk & Psychology (Ch 12–14)',
    lastUpdated: '2026-12-05',
    summary: 'Complete comparison of Van Tharp Unit-per-Capital, Margin %, Percentage Volatility (ATR-normalized + 15% heat cap), Percentage Risk (1–3%), and Fractional Kelly Criterion math.',
    content: `**Five Pro Position Sizing Models (Van Tharp / Zerodha Varsity)**:

• **1. Unit Per Fixed Capital**: Trade 1 lot per fixed $X equity (e.g., 1 mini lot per $5,000). Simple, but **flawed** because a volatile Nasdaq/Gold lot carries triple the dollar volatility of a calm EURUSD lot.
• **2. Percentage Margin Model**: Equalize margin committed per trade (e.g., 10% margin per position). Smooths buying power, yet still ignores differing stop-loss widths and instrument volatility.

• **3. Percentage Volatility Model (ATR Risk Parity + 15% Portfolio Heat Cap)**:
  - **Formula**: \`Shares / Lots = (Reduced Total Equity × Target Daily Volatility %) / (ATR(14) × Contract Multiplier)\`
  - *Example*: Equity = \`₹1,000,000\`, Target Volatility Risk = \`2% (₹20,000)\`. If Stock A has \`ATR(14) = ₹40\`, buy \`20,000 / 40 = 500 shares\`. If volatile Stock B has \`ATR(14) = ₹100\`, buy only \`20,000 / 100 = 200 shares\`. Both positions inject identical daily P&L turbulence!
  - **Institutional Cap**: Limit aggregate portfolio open volatility heat strictly to **\`<= 15%\`** across correlated names.

• **4. Percentage Risk Model (Active Trader Gold Standard)**:
  - Fix hard Stop-Loss risk strictly at **1% to 2% (never >3%)** of Reduced Total Equity:
    \`Position Size = (Equity × Risk%) / |Entry Price - Technical Stop Loss|\`.
  - Guarantees no single invalidation impairs survival or recovery capacity.

• **5. Kelly Criterion (\`f*\`) & Fractional Kelly Rule**:
  - **Formula**: **\`Kelly % = W - [(1 - W) / R]\`**
    where \`W = Win Probability (0 to 1)\` and \`R = Average Win ÷ Average Loss Ratio\`.
  - **Worked Example**:
    Suppose \`W = 0.55\` (55% win rate) and \`R = 1.5\` ($300 avg win / $200 avg loss):
    \`Kelly % = 0.55 - (0.45 / 1.5) = 0.55 - 0.30 = 0.25 (25% Full Kelly!)\`
    If \`Kelly % <= 0\`, **your strategy has negative mathematical expectancy—DO NOT TRADE IT.**
  - **CRITICAL Institutional Risk Caveat (NEVER Trade Full Kelly!)**:
    Full Kelly (\`25%\` per trade!) maximizes theoretical log-wealth ONLY assuming stationary known \`W\` and \`R\`, while inflicting **catastrophic 40%–70% drawdowns** from routine losing streaks. Pros strictly run **Quarter-Kelly or Half-Kelly** as a conviction multiplier capped **strictly inside a 0.5%–2.0% Percentage Risk limit** (e.g. A setup = 1.5%, B setup = 0.5%).

• **6. Fact vs Hypothesis**:
  - **Established Fact**: ATR Volatility Sizing and Percentage Risk strictly bound per-trade variance across disparate assets.
  - **Conflicting Debate**: Full Kelly is purely mathematical long-run growth optimal assuming zero model error; practical risk managers prioritize **survival (Capped Percentage Risk / Fractional Kelly)** over theoretical max CAGR.`,
    keywords: [
      'kelly criterion',
      'fractional kelly',
      'half kelly',
      'percentage volatility',
      'atr position sizing',
      'percentage risk',
      'unit per fixed amount',
      'percentage margin',
      'portfolio heat',
      'van tharp',
      'risk parity'
    ],
    suggestedFollowups: [
      'Calculate my Half-Kelly fraction if my win rate is 55% and Avg Win/Loss ratio is 1.5.',
      'How do Cognitive Biases like Anchoring and Recency sabotage position sizing?'
    ]
  },
  {
    id: 'cognitive_trading_biases_six_traps_playbook',
    title: 'Six Behavioral Trading Biases: Anchoring, Recency, Control Illusion, Confirmation & Remedies',
    category: 'trading_psychology',
    difficulty: 'Intermediate',
    type: 'Behavioral Finance Playbook',
    source: 'Zerodha Varsity Module 9 — Risk & Psychology (Ch 15–16)',
    lastUpdated: '2026-12-05',
    summary: 'Diagnostic breakdown and concrete institutional antidotes for all 6 psychological trading traps: Illusion of Control, Recency Bias, Anchoring/Focalism, Functional Fixedness, Confirmation Bias, and Attribution Bias.',
    content: `**The 6 Behavioral Trading Biases & Practical Remedies (Zerodha Varsity Mod 9)**:

• **1. Illusion of Control ("Over-Engineering Chaos")**:
  - *Symptom*: Layering 6–8 redundant oscillators (RSI + Stoch + MACD + CCI + Bollinger Bands) believing extra complexity eliminates market randomness.
  - *Antidote*: Accept uncertainty—strip charts down to Market Structure + 1–2 non-collinear tools, and shift focus strictly to **process metrics & statistical Expectancy**.

• **2. Recency Bias ("Tunnel Vision on the Last Candle")**:
  - *Symptom*: Over-weighting your last 2 losses (causing hesitation on A setups) OR chasing the most recent huge 5m green bar while ignoring the Higher-Timeframe downtrend.
  - *Antidote*: Evaluate performance strictly in **rolling 20-trade sample blocks** and begin every session with Top-Down Weekly/Daily HTF analysis.

• **3. Anchoring Bias / Focalism ("Married to Entry Price")**:
  - *Symptom*: Mentally clinging to your buy price ("I will exit once Nifty/Gold bounces back to my entry") or an old 52-week high, refusing to cut losing trades.
  - *Antidote*: Market doesn't know your cost basis! Ask daily: ***"If I were 100% flat right now, would I initiate this exact trade at Current Market Price?"*** If NO, close immediately.

• **4. Functional Fixedness ("Rigid Execution Mindset")**:
  - *Symptom*: Seeing capital rules or trade modes rigidly—e.g., watching an intraday winner stall or hit margin freeze without remembering you can convert **MIS <-> NRML** (where allowed), hedge via options, or scale partially instead of "all-or-nothing" holding.
  - *Antidote*: Maintain flexible tactical execution (trailing, scaling, hedging) within immutable hard capital rules.

• **5. Confirmation Bias ("Echo-Chamber Research")**:
  - *Symptom*: After entering Long, searching X/Telegram or dropping to 1m charts exclusively for bullish signals while rationalizing away bearish divergences and resistance breaks.
  - *Antidote*: Mandatory **"Pre-Mortem & So What?" Protocol**—write 2 concrete technical reasons your thesis will FAIL before clicking Buy/Sell.

• **6. Attribution Bias ("Ego Defense on P&L")**:
  - *Symptom*: Crediting every green trade to *"my brilliant skill"*, while blaming every red trade on *"stop-hunting manipulation, broker slippage, or news luck."* Prevents learning completely!
  - *Antidote*: Cure via an unfiltered **Trading Journal (TradeJourn Discipline Score)**: score Process Rule Adherence separately from Dollar P&L—a lucky winner that broke rules must be graded F, while a disciplined SL hit gets an A grade.

• **7. Fact vs Hypothesis**:
  - **Established Fact**: Behavioral economics (Kahneman, Tversky, Thaler) empirically confirms humans experience losses ~2–2.5× more intensely than equivalent gains, triggering anchoring and premature winner exits alongside loser-holding.`,
    keywords: [
      'cognitive biases',
      'illusion of control',
      'recency bias',
      'anchoring bias',
      'focalism',
      'functional fixedness',
      'confirmation bias',
      'attribution bias',
      'trading biases',
      'behavioral finance',
      'discipline'
    ],
    suggestedFollowups: [
      'Audit my journal for emotional mistakes or attribution bias patterns.',
      'How do I calculate Reduced Total Equity and prevent Recovery Trauma?'
    ]
  }
];

module.exports = RISK_MANAGEMENT_PSYCHOLOGY_DOCS;
