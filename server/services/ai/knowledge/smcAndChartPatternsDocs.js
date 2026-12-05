/**
 * Smart Money Fair Value Gaps & Fidelity / Kirkpatrick Chart Pattern Playbooks
 * ==============================================================================
 * Sources:
 * - Uploaded BTCUSD 15m Bearish Fair Value Gap (FVG) Execution Blueprint
 * - Fidelity Investments / Charles D. Kirkpatrick II, CMT: "Identifying Chart Patterns"
 */

const SMC_AND_CHART_PATTERN_DOCS = [
  {
    id: 'fvg_institutional_mitigation_playbook',
    title: 'Fair Value Gap (FVG) Displacement, Mitigation & IFVG Execution Playbook',
    category: 'market_structure',
    difficulty: 'Advanced',
    type: 'Institutional Setup Playbook',
    source: 'TradeJourn SMC Desk Doctrine & 15m BTCUSD Chart Setup Playbook',
    lastUpdated: '2026-12-05',
    summary: 'Complete 3-candle Fair Value Gap (FVG) anatomy, proximal vs 50% Consequent Encroachment (CE) vs distal boundaries, LTF confirmation triggers, liquidity targets, and Inverse FVG (IFVG) invalidation.',
    content: `**Fair Value Gap (FVG / Imbalance) Institutional Playbook**:

• **1. Exact 3-Candle Structural Anatomy**:
  An FVG is an aggressive price inefficiency formed during high-momentum displacement where buy-side and sell-side liquidity are delivered one-sidedly across a 3-candle sequence:
  - **Bearish FVG (BISI/SIBI Imbalance Zone)**: Measured from **Candle 1 Low** down to **Candle 3 High** across a strong bearish Candle 2 displacement body. Because buyers had insufficient counterparty fill during Candle 2, the unmitigated price pocket often acts as a magnet for future rebalancing before trend continuation.
  - **Bullish FVG**: Measured from **Candle 1 High** up to **Candle 3 Low** across an energetic bullish Candle 2 displacement candle.

• **2. Three Key Mitigation Reference Levels (Example: BTCUSD 15m Bearish FVG @ 46111.67)**:
  - **Proximal Edge (First Tap / Aggressive Zone)**: The boundary closest to current price (e.g., \`46111.67\` on a 15m BTCUSD bearish FVG spanning ~\`46111.67\` to \`46950\`). Fast trending order flow frequently taps the proximal edge, sweeps a local pullback high, and resumes downward immediately.
  - **Consequent Encroachment (CE / 50% Midpoint)**: \`Midpoint = (Proximal + Distal) / 2\` (e.g., ~\`46530\` on \`46111.67–46950\`). Offers a higher R:R entry when deep rebalancing occurs inside a macro pullback.
  - **Distal Edge (Origin / Invalidation Line)**: The extreme boundary nearest Candle 1. A decisive **15m candle body close above the Bearish FVG Distal Edge** signals delivery failure and structural shift.

• **3. 5-Step Pro Execution Protocol**:
  1. **Verify Displacement & Break of Structure (BOS/CHoCH)**: Do not mark FVGs inside tight sideways chop; require an energetic body candle breaking a swing low/high or sweeping prior session liquidity.
  2. **Map Unmitigated Premium/Discount Confluence**: Confirm a Bearish FVG resides in **Premium (>50% Fibonacci equilibrium of the impulse leg)** and aligns with a Higher-Timeframe (1H/4H) trend or unmitigated Order Block.
  3. **Patiently Wait for Corrective Pullback (Zero FOMO)**: Never market-short after the impulse candle has already extended into Sell-Side Liquidity; place alerts at the Proximal Edge (\`46111.67\`).
  4. **Confirm Entry Trigger at Proximal / 50% CE Tap**: Wait for either (a) a corrective 1m–5m Change of Character (CHoCH) downward after price taps Proximal/CE, or (b) a rejection wick closing back out of the FVG away from internal liquidity.
  5. **Place Structural Stop-Loss & Liquidity Target**: Place SL strictly above the Distal Edge (or protected displacement swing high) to give the setup breathing room against a CE sweep. Target opposing unmitigated **Sell-Side Liquidity (SSL)** / prior swing lows (e.g., targeting \`43700\` below \`44000\` demand for 1:2.5 to 1:4 R:R).

• **4. Invalidation & Inverse FVG (IFVG)**:
  If price slices cleanly through the entire 15m Bearish FVG and closes candle bodies solidly **above the Distal Edge**, the bearish setup is invalidated immediately—do NOT average down. Under SMC mechanics, that failed gap can convert into a bullish **Inverse FVG (IFVG)** on a subsequent retest upward.

• **5. Fact vs Trading Hypothesis & Conflicting Execution Styles**:
  - **Established Fact**: Rapid single-candle price displacement creates thin resting limit-order books and uneven volume-at-price pockets visible on Volume Profile / footprint charts.
  - **Trading Hypothesis**: Price tends to rebalance into 3-candle gaps toward 50% CE before resuming the displacement direction; this fails frequently when opposing HTF institutional flow dominates or major macro news breaks.
  - **Conflicting Styles**: Aggressive limit-order traders enter directly at Proximal (\`46111.67\`) with Distal stops (higher fill rate, more stop-outs on deep taps), whereas conservative traders enter only at 50% CE or after a 1m–5m CHoCH (higher win rate, occasional missed entries).`,
    keywords: [
      'fair value gap',
      'fvg',
      '15 min fvg',
      'proximal edge',
      'distal edge',
      'consequent encroachment',
      'imbalance',
      'inverse fvg',
      'ifvg',
      'displacement candle',
      'btcusd fvg',
      'mitigation'
    ],
    suggestedFollowups: [
      'How do I tell whether to enter at the FVG proximal edge vs the 50% midpoint?',
      'What invalidates a Bearish Fair Value Gap and turns it into an IFVG?'
    ]
  },
  {
    id: 'classical_chart_patterns_kirkpatrick_playbook',
    title: 'Classical Chart Patterns, Necklines & Statistical Edge (Fidelity / Kirkpatrick CMT)',
    category: 'market_structure',
    difficulty: 'Intermediate',
    type: 'Technical Pattern Doctrine',
    source: 'Fidelity Investments / Charles D. Kirkpatrick II, CMT — Identifying Chart Patterns',
    lastUpdated: '2026-12-05',
    summary: 'Objective identification, activation rules, measured price targets, and empirical performance rankings for Rectangles, Triangles, Wedges, Head & Shoulders, Double/Triple Tops & Bottoms, and Cup & Handle.',
    content: `**Classical Chart Patterns & Quantitative Activation Rules**:

• **1. Core Structural Laws (Kirkpatrick / CMT Principles)**:
  - **Minimum Two Trendlines**: Valid classical patterns are bounded by at least two defined support/resistance trendlines (horizontal, sloped, converging, or curved).
  - **Fractal Geometry**: Patterns behave similarly on 5-minute, hourly, daily, and weekly charts—higher timeframes carry stronger institutional weight and lower spread/noise distortion.
  - **Strict Activation Law (CRITICAL)**: **A chart pattern does NOT exist as a live trade until the actual breakout occurs.** Entering inside an unconfirmed triangle or H&S before boundary violation turns your account into liquidity during failed consolidations.
  - **Perceptual Hazards**: Guard against illusory shapes forced onto random noise, hindsight/retrospective bias after moves happen, and **stale targets** when consolidation drags past structural relevance.

• **2. Major Classical Patterns, Mechanics & Measured Targets**:
  - **Double & Triple Tops / Bottoms**:
    - *Structure*: Two (or three) distinct swing peaks/troughs separated by a pronounced intervening reaction peak/trough (the confirmation point). Volume often softens on subsequent peaks/troughs.
    - *Activation & Target*: Wait for decisive close beyond the confirmation level (between the peaks/troughs). Measured target = vertical height from extreme peak/trough to confirmation line projected outward from breakout.
  - **Rectangles & the Shortfall Warning**:
    - *Structure*: Horizontal parallel S&R channel reflecting buyers and sellers battling at fixed zones.
    - *Pro Clue (Shortfall)*: When price stalls short of touching the opposite boundary and snaps back toward the breaking wall, accumulation/distribution urgency is building. **Upward Rectangle breakouts** rank among top statistical long performers.
  - **Triangles (Symmetrical, Ascending, Descending)**:
    - *Structure*: Converging walls compressing volatility; breakouts ideally fire **50% to 75%** of the horizontal distance from base to apex (late apex breaks often lose kinetic edge).
    - *Edge Nuance*: **Descending Triangle broken UPWARD** statistically ranks among the strongest upside surprises because trapped shorts covering into fresh breakout demand propel rapid follow-through. Downside targets project triangle base height from the breakdown point.
  - **Rising & Falling Wedges**:
    - *Structure*: Both boundary lines slope in the **same direction** while converging; require **>=5 distinct wall touches (e.g., 3 on one boundary, 2 on the other)** to avoid mislabeling a noisy channel. Rising Wedge typically breaks down; Falling Wedge typically breaks up.
  - **Head and Shoulders (Top & Inverse) & Neckline**:
    - *Structure*: Left Shoulder, higher Head (or lower Head in Inverse), Right Shoulder, connected by a horizontal or mildly sloped **Neckline**. Declining volume across Head -> Right Shoulder strengthens bearish Top setups.
    - *Activation & Target*: Pattern activates **only upon Neckline breakout**. Target = \`Neckline - Head\` vertical distance subtracted from (Top) or added to (Inverse) the Neckline breakout point. **H&S Tops** exhibit among the lowest downside failure rates when neckline confirmation holds.
  - **Cup & Handle (William O'Neil / Kirkpatrick)**:
    - *Structure*: Rounded multi-week/month U-shaped bowl (avoid steep V-shaped spikes) followed by a shallow downward/sideways Handle consolidating strictly in the **upper half / top 1/3** of the Cup depth, then breaking out above the rim on expanding volume. Target = Cup depth added to breakout rim.

• **3. Empirical Performance Benchmark Summary**:
  - Historical pattern studies cited by Kirkpatrick show **Descending Triangles (upward break), Rectangles (upward break), and Pipe Bottoms** lead upward post-breakout reliability, while **Flags (downward break), Head & Shoulders Tops, and Island Reversals** rank highest among downward breakdown structures.

• **4. Fact vs Hypothesis & Conflicting Policies**:
  - **Established Fact**: Volatility contractions inside converging boundaries compress stop-loss orders outside walls, producing measurable momentum expansion upon structural breaks.
  - **Trading Hypothesis**: Classic measured-move height projections (\`Height = Target\`) serve as structural guides rather than mathematical certainties; partial scale-outs at 1:2 R:R outperform holding passively for 100% projected targets during choppy regimes.`,
    keywords: [
      'chart patterns',
      'kirkpatrick',
      'head and shoulders',
      'neckline',
      'double top',
      'double bottom',
      'triple top',
      'rectangle pattern',
      'shortfall',
      'descending triangle',
      'ascending triangle',
      'symmetrical triangle',
      'rising wedge',
      'falling wedge',
      'cup and handle',
      'breakout activation'
    ],
    suggestedFollowups: [
      'What confirmation filters should I use before trading a chart pattern breakout?',
      'How do you distinguish a False Breakout from a Failed Breakout Stop-and-Reverse?'
    ]
  },
  {
    id: 'breakout_confirmation_traps_retracements_doctrine',
    title: 'Breakout Confirmation Filters, False vs Failed Breakouts & Pullback Mechanics',
    category: 'market_structure',
    difficulty: 'Advanced',
    type: 'Execution & Risk Framework',
    source: 'Fidelity Investments / Charles D. Kirkpatrick II, CMT — Pattern Execution Rules',
    lastUpdated: '2026-12-05',
    summary: 'Five objective breakout confirmation filters, protective vs entry stops, False Breakouts vs Failed Breakout Stop-and-Reverse traps, and Pullback/Throwback statistical trade-offs.',
    content: `**Breakout Confirmation, Trap Reversals & Retracement Execution**:

• **1. Five Institutional Confirmation Filters (Preventing Whipsaws)**:
  Because raw boundary pokes frequently snap back inside ranges, professionals filter breakouts using one or a combination of:
  1. **Intrabar Filter**: Enter immediately on tick violation (fastest price, worst whipsaw rate).
  2. **Multiple Closes Filter**: Require **2 or more consecutive closes** beyond the breakout trendline before entering.
  3. **Time Filter**: Price must remain outside the pattern boundary for N bars (e.g., 2–3 sessions or hours).
  4. **% / Point / ATR Penetration Filter**: Require breakout exceeding \`1%–3%\` (position/swing equities) or \`0.5×–1.0× ATR(14)\` (intraday/FX) past the wall.
  5. **Money / Volume Expansion Filter**: Upside breakouts demand clear volume surge above rolling 20-period average to verify institutional participation (downside breaks can fall on lighter volume via gravity, though expanding volume confirms panic).

• **2. Entry Stops & Protective Stops**:
  - **Entry Stop Order**: Place Buy-Stop just above Resistance (plus buffer) or Sell-Stop just below Support so you only enter when price actually breaks.
  - **Protective Stop-Loss**: Anchor SL just **inside the broken boundary wall** or behind the breakout bar's opposite extreme—if price re-enters the structure cleanly, the thesis is wrong.

• **3. False Breakout vs Failed Breakout Trap (Stop-and-Reverse)**:
  - **False Breakout**: Price pierces outside the pattern wall briefly and slips back inside within **1 to 3 bars**, trapping early breakout chasers.
  - **Failed Breakout (Bull/Bear Trap -> Stop-and-Reverse)**: When a breakout stalls and snaps back **through the opposite extreme of the breakout bar (or opposite pattern boundary)**, every breakout buyer is underwater and forced to liquidate. Pro traders execute a **Stop-and-Reverse (SAR)**: exit the failed breakout immediately and flip in the opposite direction just outside the breakout bar's opposing extreme, riding trapped liquidity fuel!

• **4. Throwbacks vs Pullbacks (Critical Performance Caveat)**:
  - **Throwback**: Following an **upward breakout**, price dips back to retest broken resistance-turned-support before resuming higher.
  - **Pullback**: Following a **downward breakdown**, price bounces back up to retest broken support-turned-resistance before dropping.
  - **Empirical Reality Warning**: Throwbacks and pullbacks **do NOT always occur** (historically failing to retest nearly half the time on runaway momentum breaks). Blindly waiting exclusively for a retracement skips the fastest, highest-expectancy winners and degrades portfolio returns—consider half-size on confirmed breakout and half-size on pullback/throwback.

• **5. Fact vs Trading Hypothesis**:
  - **Established Fact**: Stop orders sit predictably just beyond pattern walls, causing initial micro-spikes on thin liquidity.
  - **Trading Hypothesis**: Requiring Multi-Close or ATR confirmation reduces whipsaw frequency at the cost of a slightly higher entry price and tighter R:R unless trailing targets are managed dynamically.`,
    keywords: [
      'breakout confirmation',
      'confirmation filters',
      'false breakout',
      'failed breakout',
      'stop and reverse',
      'throwback',
      'pullback',
      'entry stop',
      'protective stop',
      'multiple closes',
      'bull trap',
      'bear trap'
    ],
    suggestedFollowups: [
      'Explain how Pipe Bottom, NR4, and Explosion Gap Pivot setups work.',
      'How do I place protective stops during a chart pattern breakout?'
    ]
  },
  {
    id: 'short_term_candlesticks_volatility_patterns',
    title: 'Short-Term Bar Setups: Flags, Explosion Gap Pivot, Pipe Bottom, NR4 & Candlestick Rules',
    category: 'market_structure',
    difficulty: 'Intermediate',
    type: 'Tactical Execution Setup',
    source: 'Fidelity Investments / Charles D. Kirkpatrick II, CMT — Short-Term & Bar Patterns',
    lastUpdated: '2026-12-05',
    summary: 'High-velocity execution rules for Flags/Pennants, Explosion Gap Pivots, Pipe Bottoms, Inside Bars, Narrow Range 4 (NR4) coiling volatility, and strict candlestick confirmation.',
    content: `**Short-Term Volatility & Bar-Pattern Playbook**:

• **1. Flags & Pennants (Half-Mast Momentum Continuation)**:
  - **Anatomy**: A steep near-vertical **Flagpole** (high momentum + heavy volume) followed by a brief 1-to-3 week (or multi-bar intraday) counter-trend channel (**Flag**) or small converging wedge (**Pennant**) on shrinking volume.
  - **Target Rule**: Measure Flagpole vertical height and project from breakout point ("half-mast" midpoint theory). Downward Flag breakdowns are empirically among the cleanest high-velocity short structures.

• **2. Explosion Gap Pivot (High-Edge Gap Execution)**:
  - **Gap Taxonomy**: *Common* (sideways chop, fills quickly), *Breakaway* (exits accumulation on heavy volume, rarely fills soon), *Runaway / Measuring* (mid-trend continuation), *Exhaustion* (climactic end move on blow-off volume, reverses fast).
  - **Explosion Gap Pivot Setup**:
    1. Spot a sharp upside Breakaway/Catalyst gap surging cleanly above prior resistance on expanded volume.
    2. **Wait patiently** for a brief multi-bar consolidation or throwback that **does NOT cover/close the gap**.
    3. Place Buy-Stop just above the gap-bar (or pivot) high to catch resumption; anchor Protective SL just below the gap origin or pivot low.

• **3. Pipe Bottom & Pipe Top (Weekly / HTF Reversal)**:
  - **Pipe Bottom**: Two adjacent long volatility bars forming twin downside spikes at a decline climax. **Bar 1** closes near the bottom of its range; **Bar 2** plunges early, rejects sharply, and closes in the **upper half** of its range. Ranks among top multi-week upside reversal patterns. Enter above Bar 2 high with SL below the lowest pipe spike.

• **4. Volatility Compression Setups: Inside Bar & NR4 (Narrow Range 4)**:
  - **Inside Bar**: Current bar's High is below prior bar's High AND Low is above prior bar's Low—signaling temporary equilibrium before expansion; always favor breakouts aligned with HTF trend.
  - **NR4 (Narrow Range 4 / Coiled Spring)**: Identify a bar whose High-to-Low range is **strictly narrower than the preceding 3 bars**. Volatility cycles mean-revert from contraction -> expansion.
  - **NR4 Bracket Trigger**: Buy-Stop 1 tick above Bar 4 High (SL at Bar 4 Low) OR Sell-Stop 1 tick below Bar 4 Low (SL at Bar 4 High). Tight Bar 4 width compresses initial dollar risk, producing explosive R:R expansion.

• **5. Strict Rule for Japanese Candlesticks (Doji, Engulfing, Hammer, Hanging Man)**:
  - **Reversal & Warning Shapes**: Doji (indecision), Harami (contraction inside mother bar), Hammer / Inverted Hammer (bullish warning at support), Hanging Man / Shooting Star (bearish warning at resistance), Bullish/Bearish Engulfing, Dark Cloud Cover / Piercing Line.
  - **Mandatory Pro Rule**: **Single or 2-bar candlestick signals are NEVER blind market orders.** Require TWO gates: (1) Institutional location (Key S/R, FVG, Trendline, or 20/50 EMA), AND (2) Next-candle confirmation (e.g., break above Hammer high or close below Hanging Man low).

• **6. Fact vs Trading Hypothesis**:
  - **Established Fact**: Volatility clusters and cycles predictably between compression (Inside Bar, NR4) and expansion phases across all asset classes.
  - **Trading Hypothesis**: Entering on breakout of NR4/Pipe/Gap Pivot harnesses that expansion asymmetry, provided spread/slippage does not consume the tight stop width on sub-15m charts.`,
    keywords: [
      'nr4',
      'narrow range 4',
      'pipe bottom',
      'explosion gap pivot',
      'inside bar',
      'flag pattern',
      'pennant',
      'breakaway gap',
      'exhaustion gap',
      'candlestick confirmation',
      'hammer',
      'shooting star',
      'engulfing',
      'doji'
    ],
    suggestedFollowups: [
      'How do I trade the NR4 volatility contraction setup step by step?',
      'What is the difference between a Breakaway Gap and an Exhaustion Gap?'
    ]
  }
];

module.exports = SMC_AND_CHART_PATTERN_DOCS;
