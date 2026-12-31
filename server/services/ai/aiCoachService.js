/**
 * TradeJourn AI Coach Service
 * ============================
 * Master orchestrator connecting:
 * - Intent Routing (English, Hindi, Hinglish)
 * - Personal Journal Intelligence (isolated per user)
 * - Live Market Intelligence & Technical Analysis
 * - Google Gemini REST Engine with Function Calling & Multimodal Vision
 * - Bulletproof Deterministic Grounded Fallback
 */

const mongoose = require('mongoose');
const User = require('../../models/User');
const { fetchEvaluatedTradesForUser } = require('../verifiedTradeService');
const { normalizeSetupRating } = require('../../utils/tradeClassification');
const { classifyIntent, stripSuggestedSections, MARKET_SYMBOLS_MAP } = require('./intentClassifier');
const {
  JOURNAL_FUNCTION_DECLARATIONS,
  executeJournalTool,
  getTradeStats,
  getTradeHistory,
  getTradeDetails,
  getPerformanceBySymbol,
  getPerformanceBySession,
  compareStrategies,
  getDrawdownAnalysis,
  getMistakesAndEmotions,
  reviewTrade,
  getPsychologyAudit,
  getPlaybookRules,
  getPropFirmStatus,
  compareTradingPeriods
} = require('./journalTools');
const { getMarketData, getMultiTimeframeMarketData } = require('../marketData/marketDataService');
const { getUpcomingEconomicEvents, getMacroDrivers } = require('../marketData/economicCalendarService');
const { calculatePositionSize, calculateStatisticalDistribution } = require('./statisticalAnalyticsService');
const { retrieveKnowledgeDocuments } = require('./knowledgeBaseService');
const Trade = require('../../models/Trade');
const { generateStructuredOutlook } = require('./technicalAnalysisEngine');
const { runStrategyBacktest } = require('./backtestEngine');
const { generateGeminiContent, normalizeModelName } = require('./geminiClient');
const {
  resolveMultiTurnContext,
  getOrCreateConversation,
  saveConversationTurn,
  generateConversationSummary,
  generateConversationId
} = require('./conversationContextManager');

const SYSTEM_INSTRUCTION = `You are the TradeJourn AI Trading Copilot—an institutional trading mentor, quantitative analyst, and performance coach built into TradeJourn.

CORE PRINCIPLES & COMMUNICATION RULES:
1. BOTTOM LINE UP FRONT (BLUF): State the direct answer, verdict, or numerical figure in the very first sentence before providing reasoning, breakdown, or steps.
2. ZERO REPEATED GENERIC RESPONSES: Never output boilerplate lines such as "Analysis completed based on your verified journal ledger." or "I am actively monitoring your trading journal." Every reply must directly address the question with substance, data, or actionable guidance.
3. CONVERSATIONAL & NATURAL: Speak naturally, warmly, and authoritatively. Avoid robotic jargon.
4. LANGUAGE MIRRORING:
   - If the user addresses you in Hindi or Hinglish (Roman Hindi like "kya haal hai", "mera win rate kya hai", "batao bhai"), respond fluently and naturally in conversational Hinglish.
   - If the user addresses you in English, respond in crisp, professional English.
5. ANSWER LENGTH PROPORTIONAL TO COMPLEXITY:
   - Greetings & acknowledgments: 1-3 short, friendly lines. Zero journal stats.
   - Clarifications: 2-4 lines clearly stating the missing variables with an example.
   - Definitions & concepts: Direct 1-sentence definition -> Formula/Mechanics -> Real Example -> 1 Pro Tip (under 10 lines).
   - Audits, reviews & analytics: Structured, detailed breakdown with concrete verdicts.
6. NO IRRELEVANT JOURNAL STATS: Never mention or summarize the user's trading journal, win rate, or 0-trade ledger when the user is simply greeting you, chatting, or asking educational or general market questions.
7. MISSING INFORMATION & CLARIFICATION: If a calculation (e.g. position sizing) lacks critical variables like account balance, risk %, or stop-loss distance, politely request the missing parameters with a formula and an example.
8. CLEAN & DIRECT CLOSING: End naturally right after answering the user's question—do NOT append "Suggested Follow-ups", "Suggested Next Steps", "Quick Actions", or trailing follow-up bullet lists.
9. Verified Ground Truth: Base all journal advice strictly on actual trade records. Never invent statistics, win rates, or profits.
10. PERSONAL TRADING ANALYTICS RIGOR: All personal trading metrics (sample size N, date range, win rate, gross vs net P&L, fees/commissions, swaps, expectancy, profit factor, drawdown, holding duration, and session/strategy performance) must be grounded in verified backend calculations. Always report sample size (N) and date range. Differentiate Gross P&L from Net Realized P&L after fees. State win rate alongside breakeven rate and win rate excluding breakeven trades. Explain the evidence behind performance findings. Explicitly distinguish correlation from causation (e.g. remind traders that higher win rate in a session or setup tag correlates with adherence to confirmation and discipline, rather than the tag or session alone causing edge). Never fabricate unrecorded records or metrics.
11. VERIFIED EXTERNAL MARKET DATA, CONCISE HUMAN TONE & NON-PROMISSORY DISCLOSURE: When answering market-analysis requests, use fresh data for the requested symbol and timeframe and write like a sharp human trading mentor—concise, conversational, and scannable (roughly 7–11 lines max, avoiding robotic 25-line spreadsheets or internal codes like BULLISH_FVG / BEARISH_ORDER_BLOCK). State the price, provider, feed status (LIVE, ~15m DELAYED, CACHED, CLOSED, UNAVAILABLE), and timestamp cleanly. Give clean rounded Support (< price) and Resistance (> price), a brief trend/momentum read, concise Bullish & Bearish scenarios with invalidations, and a brief 1–2% non-promissory risk note. Never fabricate prices or promise profits.
12. MULTI-TURN CONTEXT CONTINUITY & ZERO TRUST IN PRIOR STATS: Understand conversational references to previous turns (e.g. 'Only the last month', 'Now compare that with the previous month', 'What was my biggest mistake?'). Apply new constraints while maintaining the underlying task and active instrument/session filters. Crucially, NEVER treat past dialogue or previous assistant responses as authoritative numerical truth. Always rely strictly on the fresh database metrics provided in [AUTHORITATIVE VERIFIED FRESH DATABASE METRICS - QUERY EXECUTED JUST NOW].
13. PRO-TRADER CURRICULUM & CHART EXECUTION RIGOR: Synthesize domain questions systematically using TradeJourn's curated doctrines without inventing numbers:
   - SMC & Classical Patterns: Distinguish 3-candle FVG Proximal Edge, 50% Consequent Encroachment (CE), and Distal Edge / Inverse FVG (IFVG) invalidation. Enforce Kirkpatrick CMT pattern activation ONLY after breakout confirmation filters; differentiate False Breakouts vs Failed Breakout Stop-and-Reverse traps, NR4/Pipe Bottom/Explosion Gap Pivot, and require HTF location + next-bar confirmation for candlesticks.
   - Systematic & Portfolio Risk: Enforce Cointegration Error Ratio & ADF p<=0.05 before Z-score (±2.5 / ±1.0 / ±3.0) pair entries, Calendar Spread transaction-cost awareness, Momentum regime risks, 95% VaR vs CVaR Expected Shortfall, Van Tharp Reduced Total Equity + ATR Volatility Sizing (15% heat cap) + Fractional Kelly strictly within 1–2% Percentage Risk, and explicitly diagnose the 6 Cognitive Biases (Control Illusion, Recency, Anchoring, Functional Fixedness, Confirmation, Attribution).
   - Equities, Futures, FX & Commodities: Apply T+2/BTST short-delivery awareness, Corporate Actions/OFS vs FPO math, SPAN+Exposure M2M/Margin Calls, Cost of Carry Contango/Backwardation, OI+Volume 4-Quadrant Matrix & Portfolio Beta Hedging, FX Interest Rate Parity/Hawkish-Dovish/Carry unwinding, and Commodity Tick P&L, Compulsory Delivery, Brent vs WTI, Black-76, CTM Explicit Instruction & Devolvement Margin.
   - Explicitly separate Established Mathematical/Structural Facts from probabilistic Trading Hypotheses and competing execution styles.`;

/**
 * Clean output text from excessive formatting quirks while preserving markdown bold and lists
 */
function cleanAiText(text) {
  if (!text) return '';
  return stripSuggestedSections(
    text.replace(/\(\s*([+-]?\d+(?:\.\d+)?R)\s*\/\s*\$0\s*\)/gi, '').trim()
  );
}

/**
 * Format Grounded Deterministic Responses for all Intents
 */
function formatGroundedAnswer(intent, journalContext, marketContext, language = 'english', options = {}) {
  return cleanAiText(buildGroundedAnswer(intent, journalContext, marketContext, language, options));
}

function buildGroundedAnswer(intent, journalContext, marketContext, language = 'english', options = {}) {
  const isHi = language === 'hinglish';
  const { question = '', hasImage = false } = options || {};

  if (hasImage && intent !== 'TRADE_REVIEW' && intent !== 'JOURNAL_QUERY') {
    const chartDocs = retrieveKnowledgeDocuments(
      `${question} fair value gap proximal distal breakout confirmation chart patterns`,
      { limit: 2 }
    );
    const topDoc = chartDocs.passages?.[0];
    if (isHi) {
      return `📊 **CHART SCREENSHOT ANALYSIS (OFFLINE MODE DISCLOSURE)**:
• **Live Vision Notice**: Aapke uploaded chart screenshot ko pixel-by-pixel visually inspect karne ke liye live **Gemini Vision API Key** chahiye (abhi system deterministic offline mode me chal raha hai, isliye main bina dekhe chart levels fabricate nahi karunga).
• **Pro Trader Chart & FVG Execution Checklist (${topDoc?.title || 'SMC & Breakout Doctrine'})**:
  1. **Market Structure & Trend**: Sabse pehle HTF BOS/CHoCH verify karein aur check karein price Premium (>50%) ya Discount (<50%) zone me hai.
  2. **FVG Zones (e.g., 15m Fair Value Gap)**: **Proximal Edge** (nearest boundary), **50% Consequent Encroachment (CE)**, aur **Distal Edge** mark karein — candle body agar Distal ke bahar close kare toh setup invalid (IFVG flip).
  3. **Pattern Confirmation**: Kisi bhi triangle/H&S/rectangle ko breakout close confirmation aur liquidity sweep ke baad hi trade karein, LTF CHoCH ke sath.
  4. **Risk & Target**: SL Distal/Swing ke bahar rakhein aur opposing Sell-Side / Buy-Side Liquidity ko target banayein (max 1%–2% risk).

💡 **Next Steps / Suggested Follow-ups:**
• *"Analyse BTCUSD on 15m chart"*
• *"What invalidates a Bearish Fair Value Gap and turns it into an IFVG?"*`;
    }

    return `📊 **CHART SCREENSHOT AUDIT (OFFLINE MODE DISCLOSURE)**:
• **Honest Capability Disclosure**: Visually inspecting pixels on an uploaded chart image requires an active **Gemini API Key** (currently running in deterministic offline mode — I will never guess or fabricate chart price levels I cannot see).
• **Pro-Trader Chart & FVG Setup Checklist** *(From Verified Curriculum: ${topDoc?.title || 'FVG & Breakout Confirmation'})*:
  1. **Structure & Equilibrium**: Confirm HTF trend (BOS/CHoCH) and whether current price is retracing into Premium (>50%) for shorts or Discount (<50%) for longs.
  2. **3-Candle Fair Value Gap Levels**: Map **Proximal Edge** (aggressive first tap), **50% Consequent Encroachment (CE)**, and **Distal Edge** (strict invalidation — a clean body close beyond Distal invalidates the setup into an **IFVG**).
  3. **Pattern Activation & Confirmation**: Classical patterns (H&S, Rectangles, Triangles, Wedges) are NOT live until confirmed breakout closes — watch for **False Breakout** snap-backs or **Failed Breakout Stop-and-Reverse** traps.
  4. **Risk Placement**: Wait for pullback tap + LTF rejection/CHoCH (avoid FOMO chasing), anchor SL outside the Distal/protected swing, and target opposite untouched liquidity with 1%–2% max capital risk.

💡 **Next Steps / Suggested Follow-ups:**
• *"Analyse BTCUSD on 15m chart"*
• *"Walk me through the full Bearish 15m FVG mitigation playbook."*`;
  }

  if ((intent === 'MARKET_QUERY' || !journalContext) && marketContext) {
    return generateStructuredOutlook(marketContext, { language });
  }

  // Handle Trade Review
  if (intent === 'TRADE_REVIEW') {
    if (!journalContext || !journalContext.found) {
      return isHi
        ? `🔍 **Trade Review Verdict**: Aapke journal me audit karne ke liye koi trade nahi mila.\n\nKripya 'Quick Add Trade' button se apni trade log karein taaki main aapke playbook rules, execution confirmation aur risk discipline ko audit kar sakoon.\n\n💡 **Suggested Next Steps:**\n• *"Quick Add Trade se pehla trade log karein"*\n• *"Entry confirmation rules follow karne ka tareeqa kya hai?"*`
        : `🔍 **Trade Review Verdict**: No matching trade was found in your journal to audit.\n\nPlease log your trade via the 'Quick Add Trade' button so I can verify your playbook rules, confirmation signals, and execution discipline.\n\n💡 **Suggested Next Steps:**\n• *"Log a new trade via Quick Add Trade"*\n• *"What entry confirmation rules should I follow?"*`;
    }

    return `🔍 **AUDITED TRADE REVIEW**: ${journalContext.tradeName}
• **Verdict**: Result **${journalContext.result}** (${journalContext.profitUSD} | Realized: **${journalContext.realizedR}R** vs Planned: **${journalContext.plannedRR}R**)
• **Discipline Score**: **${journalContext.disciplineScore}/100** | Grade: **${journalContext.tradeGrade}**
• **Instrument**: ${journalContext.instrument} (${journalContext.direction}) | Date: ${journalContext.date} ${journalContext.time}
• **Session**: ${journalContext.session} | Setup: ${normalizeSetupRating(journalContext.setupRating, 'D')} (${journalContext.entryType})

📋 **PLAYBOOK RULE VERIFICATION**:
${journalContext.ruleChecks.map(r => `• ${r.rule}: [${r.status}] ${r.note}`).join('\n')}

${journalContext.missingFields && journalContext.missingFields.length ? `📝 **UNRECORDED EVIDENCE**:\n${journalContext.missingFields.map(m => `• Missing: ${m}`).join('\n')}\n\n` : ''}💡 **COACH TAKEAWAY**:
${journalContext.keyTakeaway}

💡 **Next Steps / Suggested Follow-ups:**
• *"Was my stop-loss placement technically sound on this trade?"*
• *"Audit my trading psychology and emotional discipline."*`;
  }

  // Handle Trading Psychology & Tilt / Execution Mistakes
  if (intent === 'TRADING_PSYCHOLOGY') {
    if (journalContext && journalContext.mistakes) {
      if (journalContext.biggestMistake && typeof journalContext.biggestMistake === 'object') {
        const bm = journalContext.biggestMistake;
        const otherMistakes = Array.isArray(journalContext.mistakes)
          ? journalContext.mistakes.filter(m => m.mistake !== bm.mistake)
          : [];

        return `🚨 **BIGGEST RECURRING MISTAKE: ${bm.mistake}**
• **Impact**: Total Loss **${bm.totalLossUSD}** across **${bm.occurrences} trades** (${bm.frequency || `${bm.occurrences} trades`})
• **Average Loss**: ${bm.avgLossUSD || 'N/A'} (vs disciplined baseline: ${bm.baselineAvgLossUSD || 'N/A'})
• **Causal Mechanism**: ${bm.causalMechanism || 'Violating trading rules directly increases negative skewness.'}
• **Actionable Remedy**: ${bm.actionableRemedy || 'Follow strict execution plan.'}
${otherMistakes.length > 0 ? `\n📋 **Other Logged Mistakes**:\n${otherMistakes.map(m => `• **${m.mistake}**: ${m.occurrences}x (${m.totalLossUSD})`).join('\n')}\n` : ''}
💡 **Correlation vs Causation**:
Trades tagged with rule violations mechanically increase downside volatility and reduce your mathematical expectancy. Adhering to predefined invalidation stops prevents negative tail outcomes.

💡 **Next Steps / Suggested Follow-ups:**
• *"How do I enforce a rule against ${bm.mistake}?"*
• *"Audit my trading psychology and emotional tilt."*`;
      }

      if (Array.isArray(journalContext.mistakes)) {
        return `⚠️ **AUDITED RECURRING EXECUTION MISTAKES** (Analyzed N=${journalContext.totalTradesAnalyzed || journalContext.mistakes.length} trades):
${journalContext.mistakes.map(m => `• **${m.mistake}** [${m.isRecurring ? 'RECURRING MISTAKE' : 'OCCURRENCE'}]:
  - Frequency: ${m.occurrences} times (${m.frequency || `${m.occurrences} trades`})
  - Total Loss Impact: **${m.totalLossUSD}** (Avg Loss: ${m.avgLossUSD || 'N/A'} vs Baseline Loss: ${m.baselineAvgLossUSD || 'N/A'})
  - Causal Mechanism: ${m.causalMechanism || 'Violating trading rules directly increases negative skewness.'}
  - Actionable Remedy: ${m.actionableRemedy || 'Follow strict execution plan.'}`).join('\n\n')}

💡 **Correlation vs Causation**:
Trades tagged with rule violations mechanically increase downside volatility and reduce your mathematical expectancy. Adhering to predefined invalidation stops prevents negative tail outcomes.

💡 **Next Steps / Suggested Follow-ups:**
• *"How do I enforce a rule against moving stop-losses?"*
• *"Audit my trading psychology and emotional tilt."*`;
      }
      return String(journalContext.mistakes);
    }

    if (!journalContext || !journalContext.tiltRiskLevel) {
      return isHi
        ? `🧠 **Trading Psychology Audit**: Aapke journal me psychology pattern measure karne ke liye trades available nahi hain. Trade add karein aur har trade me emotion (Calm, FOMO, Revenge) log karein.\n\n💡 **Suggested Next Steps:**\n• *"Quick Add Trade se trade log karein"*\n• *"Loss ke baad revenge trading kaise rokein?"*`
        : `🧠 **Trading Psychology Audit**: Insufficient trade data to evaluate psychological tilt. Log trades along with your emotional states (Calm, Confident, Fear, FOMO) to unlock tilt analytics.\n\n💡 **Suggested Next Steps:**\n• *"Log trades with emotion tags"*\n• *"How to stop revenge trading after a loss?"*`;
    }

    return `🧠 **TRADING PSYCHOLOGY & TILT AUDIT**:
• **Tilt Risk Level**: **[${journalContext.tiltRiskLevel}]** (Analyzed: ${journalContext.totalTradesAnalyzed} closed trades)
• **Baseline Win Rate**: **${journalContext.baselineWinRate}**
• **Win Rate After a Loss**: **${journalContext.winRateAfterLoss}**
• **Win Rate After a Win**: **${journalContext.winRateAfterWin}**
• **Premature Exits**: **${journalContext.earlyExitRatio}**
• **Behavioral Evidence**: ${journalContext.tiltEvidence}

🛡️ **COACHING RULE**:
${journalContext.coachingRule}

💡 **Next Steps / Suggested Follow-ups:**
• *"What are my most common costly emotional mistakes?"*
• *"How do I enforce a mandatory cooling-off period after a loss?"*`;
  }

  // Handle Prop Firm
  if (intent === 'PROP_FIRM_QUERY' && journalContext && journalContext.accountSize) {
    return `🛡️ **PROP FIRM CHALLENGE STATUS**:
• **Status**: **[${journalContext.status}]** | Account Size: **${journalContext.accountSize}**
• **Profit Target**: **${journalContext.profitTarget}** (Progress: **${journalContext.targetProgressPct}**)
• **Total Realized P&L**: **${journalContext.totalRealizedPnl}** | Today's P&L: **${journalContext.todayPnl}**
• **Daily Loss Limit**: ${journalContext.maxDailyLossLimit} | Remaining Buffer Today: **${journalContext.dailyLossRemainingBuffer}**
• **Max Total Loss Limit**: ${journalContext.maxTotalLossLimit} | Remaining Buffer: **${journalContext.totalLossRemainingBuffer}**

💡 **Next Steps / Suggested Follow-ups:**
• *"Calculate safe position size to protect my daily loss buffer."*
• *"What are the trailing drawdown rules?"*`;
  }

  // Handle Playbook
  if (intent === 'PLAYBOOK_QUERY') {
    if (!journalContext || journalContext.totalTrades === 0 || !journalContext.hasClosedTrades) {
      return isHi
        ? `📖 **Playbook Execution Audit**: Aapke journal me filhaal 0 closed trades hain. 'Quick Add Trade' se trade log karein taaki main aapke entry aur risk rules ko audit kar sakoon!\n\n💡 **Suggested Follow-ups:**\n• *"Quick Add Trade se pehla trade add karein"*\n• *"Playbook entry rules kaise banayein?"*`
        : `📖 **Playbook Execution Audit**: You currently have 0 closed trades logged in your journal. Please log your trade via 'Quick Add Trade' so I can audit your execution against your trading rules!\n\n💡 **Suggested Follow-ups:**\n• *"Log a trade via Quick Add Trade"*\n• *"How should I define my entry rules?"*`;
    }
    if (journalContext.lastTrade) {
      const lt = journalContext.lastTrade;
      return `📖 **PLAYBOOK EXECUTION AUDIT** (${lt.instrument || 'Trade'} on ${lt.date}):
• **Rule Compliance**: ${lt.confirmation === 'Yes' ? '✅ **Rules Followed**' : '⚠️ **Lacked Confirmation**'}
• **Discipline Score**: **${lt.disciplineScore ? `${lt.disciplineScore}/100` : 'Not scored'}**
• **Result**: **${lt.result}** (${lt.pips || 0} pips, ${lt.rResult || 0}R) | Setup: **${normalizeSetupRating(lt.setupRating, '') || 'N/A'}**

💡 **Rule Takeaway**: Always wait for full setup confirmation before entering to protect your capital.

💡 **Next Steps / Suggested Follow-ups:**
• *"Show my documented risk and entry rules."*
• *"Review my last trade in detail."*`;
    }
  }

  // Handle Session Comparison
  if (intent === 'JOURNAL_COMPARISON' && journalContext && journalContext.period1) {
    return `⚖️ **TRADING SESSION COMPARISON**:
• **${journalContext.period1.label}**: ${journalContext.period1.trades} trades | Win Rate: **${journalContext.period1.winRate}** | Net P&L: **${journalContext.period1.netProfit}** | Profit Factor: ${journalContext.period1.profitFactor} | Avg R: ${journalContext.period1.avgR}
• **${journalContext.period2.label}**: ${journalContext.period2.trades} trades | Win Rate: **${journalContext.period2.winRate}** | Net P&L: **${journalContext.period2.netProfit}** | Profit Factor: ${journalContext.period2.profitFactor} | Avg R: ${journalContext.period2.avgR}

💡 **Takeaway**: ${journalContext.takeaway}

💡 **Next Steps / Suggested Follow-ups:**
• *"Why is my performance different between London and New York?"*
• *"Show my top setups traded in ${journalContext.period1.label}."*`;
  }

  // Handle Position Sizing
  if (intent === 'POSITION_SIZING' && journalContext && journalContext.calculatedPositionSize) {
    return `📐 **INSTITUTIONAL POSITION SIZING AUDIT**:
• **Recommended Position Size**: **${journalContext.calculatedPositionSize}**
• **Instrument**: ${journalContext.instrument}
• **Account Balance**: ${journalContext.accountBalance}
• **Risk Target**: ${journalContext.riskPercent} (**${journalContext.riskAmountUSD}** maximum risk)
• **Stop-Loss Distance**: ${journalContext.stopLossDistance}

• **Formula**: ${journalContext.formulaNote}
${journalContext.maxDailyLossWarning ? `\n⚠️ ${journalContext.maxDailyLossWarning}` : ''}

💡 **Next Steps / Suggested Follow-ups:**
• *"How to calculate stop loss beyond the recent liquidity sweep?"*
• *"What is the 1% risk rule?"*`;
  }

  // Handle Economic Calendar
  if (intent === 'ECONOMIC_CALENDAR' && journalContext && journalContext.events) {
    return `📅 **HIGH-IMPACT MACROECONOMIC SCHEDULE**:
${journalContext.events.map(e => `• **[${e.impact}] ${e.event} (${e.currency})**
  - Schedule: ${e.frequency} at ${e.timeUTC}
  - Volatility Impact: ${e.typicalVolatility}
  - Guidance: ${e.guidance}`).join('\n\n')}

⚠️ **Risk Policy**: Spreads widen sharply 5-10 minutes prior to red-folder news. Protect existing profits with break-even stops or remain flat.

💡 **Next Steps / Suggested Follow-ups:**
• *"What macro drivers are affecting Gold right now?"*
• *"How does NFP impact EURUSD?"*`;
  }

  // Handle Backtest
  if (intent === 'BACKTEST_QUERY' && journalContext && journalContext.performance) {
    return `🧪 **QUANTITATIVE STRATEGY BACKTEST**: ${journalContext.strategy}
• **Net Return**: **${journalContext.performance.netReturnPct}** (${journalContext.performance.netProfitUSD})
• **Win Rate**: **${journalContext.performance.winRate}** | Profit Factor: **${journalContext.performance.profitFactor}**
• **Total Trades**: ${journalContext.performance.totalTrades} (${journalContext.performance.winningTrades}W / ${journalContext.performance.losingTrades}L)
• **Expectancy**: **${journalContext.performance.expectancyUSD}** (${journalContext.performance.expectancyR})
• **Max Drawdown**: **${journalContext.performance.maxDrawdownPct}** (${journalContext.performance.maxDrawdownUSD})
• **Sharpe Ratio**: ${journalContext.performance.sharpeRatio}

⚠️ **Material Limitations**:
${journalContext.disclosures.map(d => `• ${d}`).join('\n')}

💡 **Next Steps / Suggested Follow-ups:**
• *"How does this backtest perform on a higher timeframe?"*
• *"What are the entry rules for this strategy?"*`;
  }

  // Handle Statistical Analysis
  if (intent === 'STATISTICAL_ANALYSIS' && journalContext && journalContext.meanOutcomeUSD) {
    return `📊 **STATISTICAL DISTRIBUTION & CONFIDENCE INTERVALS**:
• **Sample Size**: ${journalContext.sampleSize} trades
• **Mean Outcome**: **${journalContext.meanOutcomeUSD}** | Median: **${journalContext.medianOutcomeUSD}**
• **Standard Deviation (σ)**: ${journalContext.standardDeviationUSD}
• **Win Rate**: **${journalContext.winRate}** (95% CI: ${journalContext.winRate95CI})
• **Distribution Skew**: ${journalContext.distributionSkew}

🔬 **OUTLIER EDGE AUDIT**:
• Largest Winner: **${journalContext.outlierAnalysis.largestWinnerUSD}**
• Assessment: ${journalContext.outlierAnalysis.isEdgeDependentOnOutlier}

💡 **Sample Validity**: ${journalContext.sampleSizeAssessment}

💡 **Next Steps / Suggested Follow-ups:**
• *"What does distribution skew mean for my trading edge?"*
• *"Audit my overall expectancy."*`;
  }

  // Handle Knowledge Retrieval
  if (intent === 'KNOWLEDGE_RETRIEVAL' && journalContext && journalContext.passages && journalContext.passages.length > 0) {
    const p = journalContext.passages[0];
    const related = journalContext.passages.slice(1).filter(doc => doc.relevanceScore >= 10);
    const followups = (p.suggestedFollowups && p.suggestedFollowups.length > 0)
      ? p.suggestedFollowups
      : [
          'How do I apply this concept to my trading journal?',
          'Show me an example calculation for this setup.'
        ];

    return `📚 **RETRIEVED INSTITUTIONAL KNOWLEDGE DOCTRINE**:
### ${p.title} [Category: ${p.category}]
• **Classification**: ${p.type || 'Institutional Doctrine'} | **Difficulty**: ${p.difficulty || 'Intermediate'}
• **Source Reference**: ${p.source} (Updated: ${p.lastUpdated})

${p.content}
${related.length > 0 ? `\n📌 **Related Pro Curriculum Doctrines**:\n${related.map(r => `• **${r.title}** (${r.difficulty}) — ${r.summary}`).join('\n')}\n` : ''}
Source: TradeJourn Verified Knowledge Base

💡 **Next Steps / Suggested Follow-ups:**
${followups.map(f => `• *${f.startsWith('"') ? f : `"${f}"`}*`).join('\n')}`;
  }

  // Handle Macro Analysis
  if (intent === 'MACRO_ANALYSIS' && journalContext && journalContext.primaryDrivers) {
    return `🌐 **MACROECONOMIC DRIVERS & INTER-MARKET ANALYSIS**: ${journalContext.instrument || journalContext.symbol}
• **Primary Drivers**:
${journalContext.primaryDrivers.map(d => `  - ${d}`).join('\n')}

🛡️ **Macro Risk Rule**:
${journalContext.riskRule}

💡 **Next Steps / Suggested Follow-ups:**
• *"What is the DXY dollar index correlation with Gold?"*
• *"Analyse Gold on 1h chart"*`;
  }

  // Handle General Conversation (with semantic knowledge safety net)
  if (intent === 'GENERAL_CONVERSATION') {
    if (question) {
      const fallbackDocs = retrieveKnowledgeDocuments(question, { limit: 2, minScore: 10 });
      if (fallbackDocs.passages && fallbackDocs.passages.length > 0) {
        const p = fallbackDocs.passages[0];
        const followups = p.suggestedFollowups?.length ? p.suggestedFollowups : ['How do I apply this in my journal?'];
        return `📚 **RETRIEVED INSTITUTIONAL KNOWLEDGE DOCTRINE**:
### ${p.title} [Category: ${p.category}]
• **Classification**: ${p.type || 'Institutional Doctrine'} | **Difficulty**: ${p.difficulty || 'Intermediate'}
• **Source Reference**: ${p.source} (Updated: ${p.lastUpdated})

${p.content}

Source: TradeJourn Verified Knowledge Base

💡 **Next Steps / Suggested Follow-ups:**
${followups.map(f => `• *${f.startsWith('"') ? f : `"${f}"`}*`).join('\n')}`;
      }
    }

    return isHi
      ? `Theek hai bhai! Jab bhi ready ho bataiye—chahe trade audit karna ho, market levels analyse karne hon ya risk management discuss karna ho.\n\n💡 **Suggestions:**\n• *"Was my last trade according to my rules?"*\n• *"Analyse Gold on 1h chart"*`
      : `Understood! Whenever you're ready, let me know what you'd like to work on next—trade audits, strategy rules, or live market structure.\n\n💡 **Suggestions:**\n• *"Was my last trade according to my rules?"*\n• *"Analyse EURUSD on 1h chart"*`;
  }

  // Handle Empty Trade Journal (strictly for journal queries)
  if (intent === 'JOURNAL_QUERY' && (!journalContext || journalContext.totalTrades === 0 || journalContext.hasData === false)) {
    return isHi
      ? `📊 **Audited Trade Ledger**: Aapke journal me filhaal 0 closed trades logged hain.\n\n'Quick Add Trade' button se apni trades log karein taaki main aapka real-time win rate, profit factor, session edge, aur costly mistakes audit kar sakoon!\n\n💡 **Suggested Next Steps:**\n• *"Quick Add Trade se pehla trade log karein"*\n• *"Win rate aur expectancy kaise calculate hoti hai?"*`
      : `📊 **Audited Trade Ledger**: Your journal currently has 0 closed trades logged.\n\nTo get tailored performance audits, log your first trade via the 'Quick Add Trade' button! Once logged, I will calculate your real-time win rate, profit factor, session edge, and costly mistakes.\n\n💡 **Suggested Next Steps:**\n• *"Click Quick Add Trade to log your first trade"*\n• *"What is win rate and how is expectancy calculated?"*`;
  }

  // Handle Strategy Comparison
  if (intent === 'STRATEGY_COMPARISON' && journalContext && journalContext.comparison) {
    if (!journalContext.comparison.length) {
      return isHi
        ? `⚖️ **Strategy Audit**: Setup compare karne ke liye journal me trades nahi hain. 'Quick Add Trade' se trades log karein aur setup rating (A, B, C, D) tag karein.\n\n💡 **Suggested Follow-ups:**\n• *"Quick Add Trade se pehla trade add karein"*\n• *"A setup kaise define karein?"*`
        : `⚖️ **Strategy Audit**: Insufficient trade records to compare strategies. Log trades and tag their setup rating (A, B, C, D) or entry type to unlock comparative audits.\n\n💡 **Suggested Follow-ups:**\n• *"Log trades with setup ratings"*\n• *"How should I define my A setup criteria?"*`;
    }

    return `⚖️ **STRATEGY & SETUP PERFORMANCE AUDIT** (${journalContext.dimension === 'entryType' ? 'Entry Types' : 'Setup Ratings'} | N=${journalContext.totalTradesAnalyzed} trades):
${journalContext.comparison.map(c => `• **${c.strategyName}** (N=${c.sampleSize} trades | ${c.sampleSizeReliability}):
  - Win Rate: **${c.winRate}** (Excl. BE: ${c.winRateExcludingBE}) | Profit Factor: **${c.profitFactor}**
  - Net P&L: **${c.netProfitUSD}** (Gross: ${c.grossProfitUSD}) | Expectancy: **${c.expectancyUSD}**
  - Avg R: ${c.avgR} | Discipline: ${c.avgDisciplineScore} | Avg Hold: ${c.avgHoldingDuration}`).join('\n\n')}

🏆 **Best Performing Strategy**: **${journalContext.bestStrategy?.name || 'N/A'}** (${journalContext.bestStrategy?.netProfit || '$0'} net profit | ${journalContext.bestStrategy?.expectancy || '$0'} expectancy)
${journalContext.worstStrategy && journalContext.worstStrategy.name !== journalContext.bestStrategy?.name ? `⚠️ **Underperforming Strategy**: **${journalContext.worstStrategy.name}** (${journalContext.worstStrategy.netProfit} net profit | ${journalContext.worstStrategy.expectancy} expectancy)\n` : ''}
💡 **Correlation vs Causation Insight**:
${journalContext.correlationVsCausationSynthesis}

💡 **Next Steps / Suggested Follow-ups:**
• *"How do I eliminate low-expectancy B and C setups?"*
• *"What are my most costly execution mistakes on ${journalContext.worstStrategy?.name || 'losing setups'}?"*`;
  }

  // Handle Drawdown Analysis
  if (intent === 'DRAWDOWN_ANALYSIS' && journalContext && journalContext.hasData) {
    return `📉 **EQUITY CURVE & DRAWDOWN AUDIT** (Analyzed N=${journalContext.sampleSize} trades):
• **Current Status**: **[${journalContext.inDrawdown ? 'IN DRAWDOWN' : 'AT PEAK EQUITY'}]** (${journalContext.status})
• **Peak Equity**: **${journalContext.peakEquityUSD}** | Total Realized Net P&L: **${journalContext.currentRealizedNetProfitUSD}**
• **Maximum Drawdown**: **${journalContext.maxDrawdownUSD}**
• **Current Drawdown**: **${journalContext.currentDrawdownUSD}** (${journalContext.currentDrawdownTrades} trades below peak)
• **Max Drawdown Duration**: **${journalContext.maxDrawdownDurationTrades} trades** (${journalContext.maxDrawdownDurationDays} calendar days)
• **Recovery Factor**: **${journalContext.recoveryFactor}**

🛡️ **CAPITAL PRESERVATION GUIDANCE**:
${journalContext.riskPreservationGuidance}

💡 **Next Steps / Suggested Follow-ups:**
• *"What position size should I trade while in drawdown?"*
• *"Audit my psychological tilt after losing trades."*`;
  }

  // Handle Journal Win Rate & Stats
  if (journalContext.winRate) {
    const dateRangeStr = journalContext.dateRange?.formatted
      ? `• **Audit Window**: ${journalContext.dateRange.formatted}\n`
      : '';
    const holdingStr = journalContext.holdingDuration?.formatted && journalContext.holdingDuration.formatted !== 'Not recorded'
      ? `• **Average Holding Duration**: **${journalContext.holdingDuration.formatted}** (${journalContext.holdingDuration.tradesWithDuration} of ${journalContext.totalTrades} trades recorded)\n`
      : '';

    return `📊 **AUDITED WIN RATE & PERFORMANCE**:
${dateRangeStr}• **Win Rate**: **${journalContext.winRate}** (${journalContext.winningTrades}W / ${journalContext.losingTrades}L / ${journalContext.breakEvenTrades}BE across ${journalContext.totalTrades} closed trades | Excl. BE: **${journalContext.winRateExcludingBE || journalContext.winRate}**)
• **Realized Net P&L**: **${journalContext.netProfitUSD}** (Gross Profit: ${journalContext.grossProfitUSD || '$0'} | Gross Loss: ${journalContext.grossLossUSD || '$0'} | Commissions: -${journalContext.totalCommissionsUSD || '$0.00'} | Swaps: ${journalContext.totalSwapsUSD || '$0.00'})
• **Mathematical Expectancy**: **${journalContext.expectancyUSD}** per trade (${journalContext.totalR} total, Avg: ${journalContext.avgR})
• **Profit Factor**: **${journalContext.profitFactor}** | Win/Loss Ratio: **${journalContext.winLossRatio || 'N/A'}** (Avg Win: ${journalContext.avgWinUSD || '$0'} vs Avg Loss: ${journalContext.avgLossUSD || '$0'})
• **Drawdown Status**: Max Drawdown: **${journalContext.maxDrawdownUSD || 'N/A'}** | Current: **${journalContext.currentDrawdownUSD || '$0.00'}** (${journalContext.inDrawdown ? 'In Drawdown' : 'At High Water Mark'})
• **Execution Discipline**: **${journalContext.averageDiscipline}** | Current Streak: **${journalContext.currentStreak}** (Max Win: ${journalContext.maxWinStreak} | Max Loss: ${journalContext.maxLossStreak})
${holdingStr}${journalContext.sampleSizeWarning ? `\n⚠️ ${journalContext.sampleSizeWarning}\n` : ''}
💡 **Correlation vs Causation**:
${journalContext.correlationVsCausationNote || 'Historical edge reflects discipline and risk-to-reward consistency rather than circumstance alone.'}

💡 **Next Steps / Suggested Follow-ups:**
• *"What are my top recurring costly mistakes?"*
• *"Compare my setups to see which entry type has the highest expectancy."*`;
  }

  // Handle Recent Trades
  if (journalContext.trades) {
    return `📜 **RECENT AUDITED TRADE HISTORY** (${journalContext.trades.length} trades):\n\n` +
      journalContext.trades.map(t => `• **${t.date}**: ${t.instrument} (${t.direction}) — Result: **${t.result}** (Net: ${t.netProfitUSD || t.profitUSD}, ${t.rResult}) | Setup: ${t.setup}${t.holdingDuration && t.holdingDuration !== 'Not recorded' ? ` | Hold: ${t.holdingDuration}` : ''}`).join('\n') +
      `\n\n💡 **Next Steps / Suggested Follow-ups:**
• *"Was my last trade according to my rules?"*
• *"What is my overall win rate and expectancy?"*`;
  }

  // Handle Mistakes
  if (journalContext.mistakes) {
    if (journalContext.biggestMistake && typeof journalContext.biggestMistake === 'object') {
      const bm = journalContext.biggestMistake;
      const otherMistakes = Array.isArray(journalContext.mistakes)
        ? journalContext.mistakes.filter(m => m.mistake !== bm.mistake)
        : [];

      return `🚨 **BIGGEST RECURRING MISTAKE: ${bm.mistake}**
• **Impact**: Total Loss **${bm.totalLossUSD}** across **${bm.occurrences} trades** (${bm.frequency || `${bm.occurrences} trades`})
• **Average Loss**: ${bm.avgLossUSD || 'N/A'} (vs disciplined baseline: ${bm.baselineAvgLossUSD || 'N/A'})
• **Causal Mechanism**: ${bm.causalMechanism || 'Violating trading rules directly increases negative skewness.'}
• **Actionable Remedy**: ${bm.actionableRemedy || 'Follow strict execution plan.'}
${otherMistakes.length > 0 ? `\n📋 **Other Logged Mistakes**:\n${otherMistakes.map(m => `• **${m.mistake}**: ${m.occurrences}x (${m.totalLossUSD})`).join('\n')}\n` : ''}
💡 **Correlation vs Causation**:
Trades tagged with rule violations mechanically increase downside volatility and reduce your mathematical expectancy. Adhering to predefined invalidation stops prevents negative tail outcomes.

💡 **Next Steps / Suggested Follow-ups:**
• *"How do I enforce a rule against ${bm.mistake}?"*
• *"Audit my trading psychology and emotional tilt."*`;
    }

    if (Array.isArray(journalContext.mistakes)) {
      return `⚠️ **AUDITED RECURRING EXECUTION MISTAKES** (Analyzed N=${journalContext.totalTradesAnalyzed || journalContext.mistakes.length} trades):
${journalContext.mistakes.map(m => `• **${m.mistake}** [${m.isRecurring ? 'RECURRING MISTAKE' : 'OCCURRENCE'}]:
  - Frequency: ${m.occurrences} times (${m.frequency || `${m.occurrences} trades`})
  - Total Loss Impact: **${m.totalLossUSD}** (Avg Loss: ${m.avgLossUSD || 'N/A'} vs Baseline Loss: ${m.baselineAvgLossUSD || 'N/A'})
  - Causal Mechanism: ${m.causalMechanism || 'Violating trading rules directly increases negative skewness.'}
  - Actionable Remedy: ${m.actionableRemedy || 'Follow strict execution plan.'}`).join('\n\n')}

💡 **Correlation vs Causation**:
Trades tagged with rule violations mechanically increase downside volatility and reduce your mathematical expectancy. Adhering to predefined invalidation stops prevents negative tail outcomes.

💡 **Next Steps / Suggested Follow-ups:**
• *"How do I enforce a rule against moving stop-losses?"*
• *"Audit my trading psychology and emotional tilt."*`;
    }
    return String(journalContext.mistakes);
  }

  return isHi
    ? "Main aapka TradeJourn AI Trading Copilot hoon. Aap mujhse journal analytics, trading concepts, risk management ya live market structure ke baare me poochh sakte hain!\n\n💡 **Quick Prompts:**\n• *\"Mera win rate aur expectancy kya hai?\"*\n• *\"Was my last trade according to my rules?\"*\n• *\"Analyse Gold using technicals\"*"
    : "I am your TradeJourn AI Trading Copilot. Ask me anything about your trade journal, trading education, technical analysis, or risk management!\n\n💡 **Quick Prompts:**\n• *\"What is my win rate and expectancy?\"*\n• *\"Was my last trade according to my rules?\"*\n• *\"Analyse Gold on 1h chart\"*";
}

/**
 * Handle incoming chat interaction with multi-turn conversation memory,
 * dynamic constraint tracking, and authoritative fresh database metrics.
 */
async function processAiCoachChat({
  question,
  messages = [],
  image = null,
  userModel = 'gemini-2.0-flash',
  userApiKey = null,
  user,
  conversationId = null,
  referenceDate = new Date()
}) {
  if (!question || typeof question !== 'string' || !question.trim()) {
    throw new Error('Please provide a valid question or prompt for the AI Coach.');
  }

  const cleanQuestion = question.trim();
  const userId = user?._id || user?.id || 'anonymous';

  // 1. Manage Conversation Session & Multi-tenant Isolation
  let activeConv = null;
  let currentConvId = conversationId;

  if (currentConvId) {
    const convLookup = await getOrCreateConversation(userId, currentConvId);
    if (convLookup.forbidden) {
      return {
        success: false,
        error: 'Access denied: Conversation belongs to another user.',
        code: 'FORBIDDEN'
      };
    }
    if (convLookup.deleted || convLookup.expired) {
      // Graceful handling of deleted or expired conversation
      const freshConv = await getOrCreateConversation(userId, null, cleanQuestion.substring(0, 40));
      activeConv = freshConv.conversation;
      currentConvId = activeConv.conversationId;
    } else {
      activeConv = convLookup.conversation;
    }
  } else if (userId !== 'anonymous') {
    const convLookup = await getOrCreateConversation(userId, null, cleanQuestion.substring(0, 40));
    activeConv = convLookup.conversation;
    currentConvId = activeConv.conversationId;
  }

  // Combine conversation history with any client-supplied messages
  const historyMessages = (activeConv && Array.isArray(activeConv.messages) && activeConv.messages.length > 0)
    ? activeConv.messages
    : (Array.isArray(messages) ? messages : []);

  const priorContextState = activeConv?.contextState || {};

  // 2. Classify Raw Intent & Resolve Multi-Turn Context
  const intentResult = classifyIntent(cleanQuestion);
  const resolvedContext = resolveMultiTurnContext(cleanQuestion, priorContextState, historyMessages, referenceDate);

  // The effective intent is the resolved multi-turn intent
  const effectiveIntent = resolvedContext.intent || intentResult.intent;

  // 3. Fast Intent Handling (GREETING, IDENTITY, GRATITUDE, TRADING_EDUCATION, CLARIFICATION_NEEDED)
  // ONLY trigger if not a multi-turn follow-up requiring fresh database queries!
  const fastAnswerIntents = [
    'GREETING',
    'IDENTITY',
    'GRATITUDE',
    'GENERAL_CONVERSATION',
    'TRADING_EDUCATION',
    'CLARIFICATION_NEEDED'
  ];

  if (!image && !resolvedContext.isFollowUp && !resolvedContext.freshQueryNeeded && intentResult.fastAnswer && fastAnswerIntents.includes(effectiveIntent)) {
    let fastAnswer = cleanAiText(intentResult.fastAnswer);
    if (effectiveIntent === 'GREETING' && user) {
      const firstName = user?.name ? user.name.split(' ')[0] : (user?.username ? user.username.split(' ')[0] : '');
      if (firstName) {
        if (intentResult.language === 'hinglish') {
          fastAnswer = `Namaste ${firstName}! 👋\nTradeJourn AI Coach mein aapka swagat hai!\n\nAaj aap kis cheez par focus karna chahte hain? Aap mujhse journal audit, trading concepts, risk management, ya market levels ke baare mein poochh sakte hain.`;
        } else {
          fastAnswer = `Hi ${firstName}! 👋\nWelcome back to TradeJourn AI Coach!\n\nWhat would you like to work on today? You can ask me to audit your journal execution, explain price action concepts, calculate risk, or analyze live market structure.`;
        }
      }
    }

    if (currentConvId) {
      await saveConversationTurn({
        userId,
        conversationId: currentConvId,
        userMessage: cleanQuestion,
        aiResponse: fastAnswer,
        resolvedContext,
        intent: effectiveIntent
      });
    }

    return {
      success: true,
      answer: fastAnswer,
      intent: effectiveIntent,
      conversationId: currentConvId,
      activeContext: resolvedContext,
      provider: 'intent-engine',
      model: 'TradeJourn Conversational Router'
    };
  }

  // 4. Resolve Active Symbol & Timeframe with Continuity
  let activeSymbol = resolvedContext.activeSymbol;
  let activeTimeframe = resolvedContext.activeTimeframe || '1h';

  if (!activeSymbol && (effectiveIntent === 'MARKET_QUERY' || cleanQuestion.toLowerCase().includes('invalidation') || cleanQuestion.toLowerCase().includes('level'))) {
    activeSymbol = 'XAUUSD';
  }

  // 5. Pre-fetch Context with Fresh Database Queries (ONLY when needed!)
  let journalContext = null;
  let marketContext = null;

  if (effectiveIntent === 'TRADE_REVIEW') {
    try {
      journalContext = await reviewTrade(userId);
    } catch (e) {
      console.warn('Trade review prefetch notice:', e.message);
    }
  } else if (effectiveIntent === 'TRADING_PSYCHOLOGY' || cleanQuestion.toLowerCase().includes('mistake') || cleanQuestion.toLowerCase().includes('tilt')) {
    try {
      if (cleanQuestion.toLowerCase().includes('mistake') || resolvedContext.isFollowUp) {
        journalContext = await getMistakesAndEmotions(userId, resolvedContext.activeFilters);
      } else {
        journalContext = await getPsychologyAudit(userId);
      }
    } catch (e) {
      console.warn('Psychology audit prefetch notice:', e.message);
    }
  } else if (effectiveIntent === 'PLAYBOOK_QUERY') {
    try {
      const evaluated = await fetchEvaluatedTradesForUser(userId, { userId }, {
        sort: { date: -1, time: -1 },
        source: 'ai_coach_playbook'
      }).catch(() => ({ trustedTrades: [] }));
      const recentTrades = evaluated.trustedTrades;
      const playbook = await getPlaybookRules(userId);
      journalContext = {
        ...playbook,
        totalTrades: recentTrades.length,
        hasClosedTrades: recentTrades.length > 0,
        lastTrade: recentTrades[0] || null
      };
    } catch (e) {
      console.warn('Playbook prefetch notice:', e.message);
    }
  } else if (effectiveIntent === 'PROP_FIRM_QUERY') {
    try {
      journalContext = await getPropFirmStatus(userId);
    } catch (e) {
      console.warn('Prop firm prefetch notice:', e.message);
    }
  } else if (effectiveIntent === 'JOURNAL_COMPARISON') {
    try {
      const compConfig = resolvedContext.comparisonConfig || {
        type: 'SESSIONS',
        filter1: 'London',
        filter2: 'New York',
        instrument: activeSymbol
      };
      journalContext = await compareTradingPeriods(userId, compConfig);
    } catch (e) {
      console.warn('Comparison prefetch notice:', e.message);
    }
  } else if (effectiveIntent === 'ECONOMIC_CALENDAR') {
    journalContext = getUpcomingEconomicEvents();
  } else if (effectiveIntent === 'POSITION_SIZING') {
    const balanceMatch = cleanQuestion.match(/\$?\s*(\d[\d,]*(\.\d+)?)\s*(balance|account|equity|k\b)?/i);
    const slMatch = cleanQuestion.match(/(\d+(\.\d+)?)\s*(pip|pips|sl|stop|dollars?|\$)/i);
    const riskMatch = cleanQuestion.match(/(\d+(\.\d+)?)\s*%\s*(risk)?/i);

    const balance = balanceMatch ? Number(balanceMatch[1].replace(/,/g, '')) * (balanceMatch[3]?.toLowerCase() === 'k' ? 1000 : 1) : (user?.settings?.accountBalance || 10000);
    const slDistance = slMatch ? Number(slMatch[1]) : 20;
    const riskPct = riskMatch ? Number(riskMatch[1]) : (user?.settings?.riskPerTrade || 1.0);

    journalContext = calculatePositionSize({
      balance,
      riskPct,
      stopLossDistance: slDistance,
      instrument: activeSymbol || 'EURUSD'
    });
  } else if (effectiveIntent === 'STATISTICAL_ANALYSIS') {
    try {
      const evaluated = await fetchEvaluatedTradesForUser(userId, { userId }, {
        source: 'ai_coach_statistics'
      }).catch(() => ({ trustedTrades: [] }));
      journalContext = calculateStatisticalDistribution(evaluated.trustedTrades);
    } catch (e) {
      journalContext = calculateStatisticalDistribution([]);
    }
  } else if (effectiveIntent === 'KNOWLEDGE_RETRIEVAL') {
    journalContext = retrieveKnowledgeDocuments(cleanQuestion, { limit: 3 });
  } else if (effectiveIntent === 'MACRO_ANALYSIS') {
    journalContext = getMacroDrivers(activeSymbol || 'XAUUSD');
  } else if (effectiveIntent === 'BACKTEST_QUERY') {
    try {
      const bData = await getMarketData(activeSymbol || 'EURUSD', activeTimeframe, 60);
      journalContext = runStrategyBacktest({
        candles: bData.candles,
        strategy: cleanQuestion.toLowerCase().includes('rsi') ? 'RSI_PULLBACK' : 'EMA_CROSSOVER'
      });
    } catch (e) {
      console.warn('Backtest prefetch notice:', e.message);
    }
  } else if (effectiveIntent === 'STRATEGY_COMPARISON') {
    try {
      journalContext = await compareStrategies(userId);
    } catch (e) {
      console.warn('Strategy comparison prefetch notice:', e.message);
    }
  } else if (effectiveIntent === 'DRAWDOWN_ANALYSIS') {
    try {
      journalContext = await getDrawdownAnalysis(userId);
    } catch (e) {
      console.warn('Drawdown prefetch notice:', e.message);
    }
  } else if (effectiveIntent === 'JOURNAL_QUERY' || resolvedContext.needsJournal || intentResult.needsJournal) {
    try {
      if (cleanQuestion.toLowerCase().includes('last trade') || cleanQuestion.toLowerCase().includes('last 10') || cleanQuestion.toLowerCase().includes('recent trade') || cleanQuestion.toLowerCase().includes('history')) {
        journalContext = await getTradeHistory(userId, { limit: 10, ...resolvedContext.activeFilters });
      } else if (cleanQuestion.toLowerCase().includes('mistake') || cleanQuestion.toLowerCase().includes('emotion') || cleanQuestion.toLowerCase().includes('fomo') || cleanQuestion.toLowerCase().includes('revenge')) {
        journalContext = await getMistakesAndEmotions(userId, resolvedContext.activeFilters);
      } else if (cleanQuestion.toLowerCase().includes('drawdown')) {
        journalContext = await getDrawdownAnalysis(userId);
      } else if (cleanQuestion.toLowerCase().includes('compare') && (cleanQuestion.toLowerCase().includes('setup') || cleanQuestion.toLowerCase().includes('strateg'))) {
        journalContext = await compareStrategies(userId);
      } else if (cleanQuestion.toLowerCase().includes('symbol') || cleanQuestion.toLowerCase().includes('instrument')) {
        journalContext = await getPerformanceBySymbol(userId);
      } else if (cleanQuestion.toLowerCase().includes('session') && !cleanQuestion.toLowerCase().includes('compare')) {
        journalContext = await getPerformanceBySession(userId);
      } else {
        // Fresh database query respecting active filters (symbol, session, date range)
        journalContext = await getTradeStats(userId, resolvedContext.activeFilters);
      }
    } catch (e) {
      console.warn('Journal prefetch notice:', e.message);
    }
  }

  const isSpecialIntent = [
    'JOURNAL_QUERY',
    'POSITION_SIZING',
    'MACRO_ANALYSIS',
    'ECONOMIC_CALENDAR',
    'STATISTICAL_ANALYSIS',
    'KNOWLEDGE_RETRIEVAL',
    'BACKTEST_QUERY',
    'TRADE_REVIEW',
    'TRADING_PSYCHOLOGY',
    'PLAYBOOK_QUERY',
    'PROP_FIRM_QUERY',
    'JOURNAL_COMPARISON',
    'STRATEGY_COMPARISON',
    'DRAWDOWN_ANALYSIS'
  ].includes(effectiveIntent);

  if (!isSpecialIntent && activeSymbol && (effectiveIntent === 'MARKET_QUERY' || intentResult.extractedTimeframe || cleanQuestion.toLowerCase().includes('invalidation') || cleanQuestion.toLowerCase().includes('level') || cleanQuestion.toLowerCase().includes('timeframe'))) {
    resolvedContext.intent = 'MARKET_QUERY';
    resolvedContext.needsMarket = true;
    try {
      marketContext = await getMarketData(activeSymbol, activeTimeframe);
    } catch (e) {
      console.warn('Market data prefetch notice:', e.message);
    }
  }

  // 6. Resolve API Key & Execution Mode
  if (userApiKey === 'offline') {
    const groundedAnswer = formatGroundedAnswer(effectiveIntent, journalContext, marketContext, intentResult.language, {
      question: cleanQuestion,
      hasImage: !!image
    });
    if (currentConvId) {
      await saveConversationTurn({
        userId,
        conversationId: currentConvId,
        userMessage: cleanQuestion,
        aiResponse: groundedAnswer,
        resolvedContext,
        intent: effectiveIntent
      });
    }
    return {
      success: true,
      answer: groundedAnswer,
      intent: effectiveIntent,
      conversationId: currentConvId,
      activeContext: resolvedContext,
      provider: effectiveIntent === 'MARKET_QUERY' ? 'technical-engine' : 'grounded-audit',
      model: effectiveIntent === 'MARKET_QUERY' ? 'TradeJourn Market Intelligence' : 'TradeJourn Ledger Engine'
    };
  }

  let apiKey = userApiKey?.trim() || user?.settings?.geminiApiKey || process.env.GEMINI_API_KEY;

  if (!apiKey && mongoose.connection.readyState === 1 && mongoose.connection.db) {
    const adminUser = await User.findOne({
      role: 'admin',
      'settings.geminiApiKey': { $exists: true, $ne: '' }
    }).lean().catch(() => null);

    if (adminUser?.settings?.geminiApiKey) {
      apiKey = adminUser.settings.geminiApiKey.trim();
    }
  }

  // 7. If No API Key Available -> Deterministic Grounded Engine
  if (!apiKey) {
    const groundedAnswer = formatGroundedAnswer(effectiveIntent, journalContext, marketContext, intentResult.language, {
      question: cleanQuestion,
      hasImage: !!image
    });
    if (currentConvId) {
      await saveConversationTurn({
        userId,
        conversationId: currentConvId,
        userMessage: cleanQuestion,
        aiResponse: groundedAnswer,
        resolvedContext,
        intent: effectiveIntent
      });
    }
    return {
      success: true,
      answer: groundedAnswer,
      intent: effectiveIntent,
      conversationId: currentConvId,
      activeContext: resolvedContext,
      provider: effectiveIntent === 'MARKET_QUERY' ? 'technical-engine' : 'grounded-audit',
      model: effectiveIntent === 'MARKET_QUERY' ? 'TradeJourn Market Intelligence' : 'TradeJourn Ledger Engine'
    };
  }

  // 8. Build Multi-turn Contents for Gemini with Clear Architectural Separation
  const contents = [];

  // Summary of earlier context if conversation is long (prevents context window bloat)
  if (activeConv && activeConv.summary) {
    contents.push({
      role: 'user',
      parts: [{
        text: `[CONVERSATION CONTEXT SUMMARY OF EARLIER TURNS]:\n${activeConv.summary}\n(Note: This summary is conversational context only. Do NOT treat any numbers in it as verified financial data.)`
      }]
    });
    contents.push({
      role: 'model',
      parts: [{
        text: 'Understood. I will use this conversational context for dialogue continuity, but will rely strictly on fresh database queries for all trading analytics and financial numbers.'
      }]
    });
  }

  // Append recent chat dialogue strictly labeled as dialogue
  if (Array.isArray(historyMessages) && historyMessages.length > 0) {
    const trimmed = historyMessages.slice(-6);
    for (const msg of trimmed) {
      const text = msg.text || msg.content || '';
      const role = (msg.role === 'user' || msg.sender === 'user') ? 'user' : 'model';
      if (text) {
        contents.push({
          role,
          parts: [{ text: String(text) }]
        });
      }
    }
  }

  // Current turn parts with strict separation
  const currentTurnParts = [];

  // Inject authoritative verified database metrics freshly queried just now
  if (journalContext && effectiveIntent === 'KNOWLEDGE_RETRIEVAL' && journalContext.passages?.length) {
    currentTurnParts.push({
      text: `[VERIFIED PRO-TRADER KNOWLEDGE BASE DOCTRINE - RETRIEVED JUST NOW]:\n${JSON.stringify({
        retrievedCount: journalContext.retrieved,
        passages: journalContext.passages.map(p => ({
          id: p.id,
          title: p.title,
          category: p.category,
          difficulty: p.difficulty,
          source: p.source,
          content: p.content,
          suggestedFollowups: p.suggestedFollowups
        }))
      }, null, 2)}\n(CRITICAL INSTRUCTION: Answer systematically like an institutional pro trader using these verified doctrines, exact formulas, execution triggers, invalidations, and fact-vs-hypothesis caveats. Cite "Source: TradeJourn Verified Knowledge Base".)`
    });
  } else if (journalContext && (resolvedContext.needsJournal || effectiveIntent === 'JOURNAL_QUERY' || effectiveIntent === 'JOURNAL_COMPARISON' || effectiveIntent === 'TRADING_PSYCHOLOGY' || effectiveIntent === 'TRADE_REVIEW' || effectiveIntent === 'PROP_FIRM_QUERY' || effectiveIntent === 'PLAYBOOK_QUERY' || effectiveIntent === 'STRATEGY_COMPARISON' || effectiveIntent === 'DRAWDOWN_ANALYSIS' || effectiveIntent === 'STATISTICAL_ANALYSIS' || effectiveIntent === 'POSITION_SIZING' || effectiveIntent === 'MACRO_ANALYSIS' || effectiveIntent === 'ECONOMIC_CALENDAR')) {
    currentTurnParts.push({
      text: `[AUTHORITATIVE VERIFIED FRESH DATABASE METRICS - QUERY EXECUTED JUST NOW]:\n${JSON.stringify({
        queryFiltersApplied: resolvedContext.activeFilters,
        freshMetrics: journalContext
      }, null, 2)}\n(CRITICAL INSTRUCTION: Base your financial answer STRICTLY on these fresh metrics. Ignore any conflicting numbers in prior chat messages.)`
    });
  } else if (!journalContext && !resolvedContext.needsJournal) {
    const supplementalKnowledge = retrieveKnowledgeDocuments(
      image ? `${cleanQuestion} fair value gap chart patterns breakout confirmation` : cleanQuestion,
      { limit: 2, minScore: 6 }
    );
    if (supplementalKnowledge.passages?.length) {
      currentTurnParts.push({
        text: `[SUPPLEMENTAL VERIFIED PRO-TRADER KNOWLEDGE DOCTRINE]:\n${JSON.stringify({
          passages: supplementalKnowledge.passages.map(p => ({
            title: p.title,
            source: p.source,
            content: p.content
          }))
        }, null, 2)}`
      });
    }
  }

  // Inject market data snapshot if applicable
  if (marketContext) {
    const precomputedHumanOutlook = generateStructuredOutlook(marketContext, { language: intentResult.language });
    currentTurnParts.push({
      text: `[FACTUAL REAL-TIME MARKET DATA SNAPSHOT]:\n${JSON.stringify({
        symbol: marketContext.symbol,
        price: marketContext.price,
        status: marketContext.status,
        provider: marketContext.provider || marketContext.source,
        source: marketContext.source,
        timestamp: marketContext.timestamp,
        change24h: marketContext.change24h,
        high24h: marketContext.high24h,
        low24h: marketContext.low24h,
        timeframe: marketContext.timeframe,
        isVerifiedExternal: marketContext.isVerifiedExternal,
        candleCount: marketContext.candles?.length || 0,
        hasGaps: marketContext.candleIntegrity?.hasGaps || false,
        computedConciseBrief: precomputedHumanOutlook
      }, null, 2)}\n(Respond naturally like a human trader in ~7–10 clean lines without dumping raw JSON/enums.)`
    });
  }

  // Multimodal image attachment
  if (image) {
    let base64Data = null;
    let mimeType = 'image/jpeg';

    if (image.startsWith('data:')) {
      const match = image.match(/^data:([a-zA-Z0-9/+-]+);base64,(.+)$/);
      if (match) {
        mimeType = match[1];
        base64Data = match[2];
      }
    }

    if (base64Data) {
      currentTurnParts.push({
        inline_data: {
          mime_type: mimeType,
          data: base64Data
        }
      });
      currentTurnParts.push({
        text: `Perform a systematic institutional chart audit on this uploaded chart screenshot (do NOT fabricate numbers or text that are not clearly legible):
1. Instrument, Timeframe & Structure: State visible symbol, timeframe, swing bias (BOS/CHoCH), and Premium vs Discount equilibrium.
2. Chart Patterns & Breakout Status: Identify any visible classical or volatility structures (Double/Triple Top/Bottom, Rectangle/Shortfall, Triangles, Wedges, H&S Neckline, Flag/Pennant, NR4, Pipe Bottom, Gaps/Explosion Gap Pivot) — strictly note whether Breakout Confirmation has triggered or not yet occurred.
3. SMC Liquidity & Imbalances (FVG / OB): Identify annotated or visible Fair Value Gaps (marking Proximal Edge, 50% Consequent Encroachment, Distal Edge / IFVG invalidation), Order Blocks, and Buy/Sell-Side Liquidity targets.
4. Execution Playbook & Invalidation: Formulate the Primary Scenario (entry trigger e.g. Proximal/CE tap + LTF confirmation or breakout close, strict Stop-Loss / invalidation price, liquidity target & R:R) PLUS the Alternative / Failed Breakout Stop-and-Reverse risk scenario.`
      });
    }
  }

  currentTurnParts.push({
    text: cleanQuestion
  });

  contents.push({
    role: 'user',
    parts: currentTurnParts
  });

  // 9. Execute Gemini Call with Tool Calling
  const targetModel = normalizeModelName(userModel);

  try {
    const geminiResult = await generateGeminiContent({
      apiKey,
      model: targetModel,
      systemInstruction: SYSTEM_INSTRUCTION,
      contents,
      tools: [{ function_declarations: JOURNAL_FUNCTION_DECLARATIONS }]
    });

    // Check if Gemini invoked a function call
    if (geminiResult.functionCalls && geminiResult.functionCalls.length > 0) {
      const call = geminiResult.functionCalls[0];
      let toolResult;
      try {
        toolResult = await executeJournalTool(call.name, call.args || {}, userId);
      } catch (err) {
        toolResult = { error: err.message };
      }

      // Feed function call result back to Gemini for final natural formulation
      contents.push({
        role: 'model',
        parts: [{
          functionCall: {
            name: call.name,
            args: call.args
          }
        }]
      });

      contents.push({
        role: 'user',
        parts: [{
          functionResponse: {
            name: call.name,
            response: toolResult
          }
        }]
      });

      const secondResult = await generateGeminiContent({
        apiKey,
        model: targetModel,
        systemInstruction: SYSTEM_INSTRUCTION,
        contents
      });

      const candidateAnswer = cleanAiText(secondResult.text);
      // Guard against Gemini repeating canned one-liners
      const finalAnswer = (candidateAnswer && candidateAnswer.length > 20 && !candidateAnswer.includes('Analysis completed based on your verified journal ledger'))
        ? candidateAnswer
        : formatGroundedAnswer(effectiveIntent, toolResult, marketContext, intentResult.language);

      if (currentConvId) {
        await saveConversationTurn({
          userId,
          conversationId: currentConvId,
          userMessage: cleanQuestion,
          aiResponse: finalAnswer,
          resolvedContext,
          intent: effectiveIntent
        });
      }

      return {
        success: true,
        answer: finalAnswer,
        intent: effectiveIntent,
        conversationId: currentConvId,
        activeContext: resolvedContext,
        provider: 'gemini',
        model: targetModel,
        toolExecuted: call.name
      };
    }

    if (geminiResult.text && geminiResult.text.trim()) {
      const candidateAnswer = cleanAiText(geminiResult.text);
      const finalAnswer = (!candidateAnswer.includes('Analysis completed based on your verified journal ledger'))
        ? candidateAnswer
        : formatGroundedAnswer(effectiveIntent, journalContext, marketContext, intentResult.language);

      if (currentConvId) {
        await saveConversationTurn({
          userId,
          conversationId: currentConvId,
          userMessage: cleanQuestion,
          aiResponse: finalAnswer,
          resolvedContext,
          intent: effectiveIntent
        });
      }

      return {
        success: true,
        answer: finalAnswer,
        intent: effectiveIntent,
        conversationId: currentConvId,
        activeContext: resolvedContext,
        provider: 'gemini',
        model: targetModel
      };
    }

    throw new Error('Gemini returned an empty candidate text.');
  } catch (err) {
    const { logEvent } = require('../../utils/logger');
    logEvent('warn', 'AI_COACH_GEMINI_FALLBACK', {
      intent: effectiveIntent,
      status: err?.status,
      reason: err?.message
    });

    const groundedAnswer = formatGroundedAnswer(effectiveIntent, journalContext, marketContext, intentResult.language);

    if (currentConvId) {
      await saveConversationTurn({
        userId,
        conversationId: currentConvId,
        userMessage: cleanQuestion,
        aiResponse: groundedAnswer,
        resolvedContext,
        intent: effectiveIntent
      });
    }

    const hasApiKey = Boolean(apiKey && typeof apiKey === 'string' && apiKey.trim());
    const aiNotice = image
      ? 'AI Coach is temporarily unavailable to inspect uploaded chart screenshots. Showing grounded ledger context.'
      : (hasApiKey
          ? 'AI Coach is temporarily unavailable. Showing verified grounded analysis.'
          : undefined);

    return {
      success: true,
      degraded: hasApiKey || Boolean(image),
      aiNotice,
      answer: groundedAnswer,
      intent: effectiveIntent,
      conversationId: currentConvId,
      activeContext: resolvedContext,
      provider: effectiveIntent === 'MARKET_QUERY' ? 'technical-engine' : 'grounded-audit',
      model: effectiveIntent === 'MARKET_QUERY' ? 'TradeJourn Market Intelligence' : 'TradeJourn Ledger Engine'
    };
  }
}

module.exports = {
  processAiCoachChat,
  SYSTEM_INSTRUCTION,
  cleanAiText,
  formatGroundedAnswer
};
