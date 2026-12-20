/**
 * Sample Demo Dataset for TradeJourn Public Showcase & Interactive Landing Preview.
 * Purely illustrative example data computed deterministically so all displayed KPIs,
 * equity curves, session stats, calendar cells, and AI Coach examples stay consistent.
 */

export const FEATURED_EXAMPLE_TRADE = {
  id: 'demo-eurusd-01',
  date: '2026-12-08',
  time: '08:30',
  instrument: 'EUR/USD',
  direction: 'BUY',
  entry: '1.08400',
  stopLoss: '1.08200',
  takeProfit: '1.08800',
  exit: '1.08700',
  riskUSD: 100,
  profitUSD: 150,
  pips: 30.0,
  rr: 2.0,
  rResult: 1.5,
  result: 'WIN',
  session: 'London',
  strategy: 'Breakout and Retest',
  emotion: 'Disciplined',
  mistakes: 'None',
  notes: 'Waited for 15m close above London Asian range high and entered cleanly on retest with full plan compliance.'
};

export const DEMO_TRADES = [
  FEATURED_EXAMPLE_TRADE,
  {
    id: 'demo-gbpusd-02',
    date: '2026-12-09',
    time: '09:15',
    instrument: 'GBP/USD',
    direction: 'BUY',
    entry: '1.26100',
    stopLoss: '1.25900',
    takeProfit: '1.26500',
    exit: '1.26500',
    riskUSD: 100,
    profitUSD: 200,
    pips: 40.0,
    rr: 2.0,
    rResult: 2.0,
    result: 'WIN',
    session: 'London',
    strategy: 'Liquidity Sweep',
    emotion: 'Disciplined',
    mistakes: 'None',
    notes: 'Clean sweep below prior day low followed by bullish engulfing displacement.'
  },
  {
    id: 'demo-xauusd-03',
    date: '2026-12-10',
    time: '08:45',
    instrument: 'XAU/USD',
    direction: 'SELL',
    entry: '2648.00',
    stopLoss: '2653.00',
    takeProfit: '2638.00',
    exit: '2639.00',
    riskUSD: 100,
    profitUSD: 180,
    pips: 35.0,
    rr: 2.0,
    rResult: 1.8,
    result: 'WIN',
    session: 'London',
    strategy: 'Supply Rejection',
    emotion: 'Calm',
    mistakes: 'None',
    notes: 'Scaled final exit ahead of higher-timeframe demand zone.'
  },
  {
    id: 'demo-eurusd-04',
    date: '2026-12-11',
    time: '10:00',
    instrument: 'EUR/USD',
    direction: 'SELL',
    entry: '1.08950',
    stopLoss: '1.09150',
    takeProfit: '1.08550',
    exit: '1.09150',
    riskUSD: 100,
    profitUSD: -100,
    pips: -20.0,
    rr: 2.0,
    rResult: -1.0,
    result: 'LOSS',
    session: 'London',
    strategy: 'Breakout and Retest',
    emotion: 'Calm',
    mistakes: 'None',
    notes: 'Valid plan loss; stopped out cleanly at planned invalidation.'
  },
  {
    id: 'demo-usdjpy-05',
    date: '2026-12-12',
    time: '09:30',
    instrument: 'USD/JPY',
    direction: 'BUY',
    entry: '151.400',
    stopLoss: '151.200',
    takeProfit: '151.800',
    exit: '151.400',
    riskUSD: 100,
    profitUSD: 0,
    pips: 0.0,
    rr: 2.0,
    rResult: 0.0,
    result: 'BE',
    session: 'London',
    strategy: 'Breakout and Retest',
    emotion: 'Calm',
    mistakes: 'None',
    notes: 'Moved stop to entry after +1R expansion; closed flat before news release.'
  },
  {
    id: 'demo-gbpjpy-06',
    date: '2026-12-13',
    time: '08:50',
    instrument: 'GBP/JPY',
    direction: 'BUY',
    entry: '191.200',
    stopLoss: '190.880',
    takeProfit: '191.840',
    exit: '191.744',
    riskUSD: 100,
    profitUSD: 170,
    pips: 32.0,
    rr: 2.0,
    rResult: 1.7,
    result: 'WIN',
    session: 'London',
    strategy: 'Breakout and Retest',
    emotion: 'Disciplined',
    mistakes: 'None',
    notes: 'London morning trend expansion.'
  },
  {
    id: 'demo-eurusd-07',
    date: '2026-12-14',
    time: '14:15',
    instrument: 'EUR/USD',
    direction: 'BUY',
    entry: '1.08520',
    stopLoss: '1.08320',
    takeProfit: '1.08920',
    exit: '1.08760',
    riskUSD: 100,
    profitUSD: 120,
    pips: 24.0,
    rr: 2.0,
    rResult: 1.2,
    result: 'WIN',
    session: 'New York',
    strategy: 'NY Continuation',
    emotion: 'Disciplined',
    mistakes: 'None',
    notes: 'Entered cleanly at New York equity open pullback.'
  },
  {
    id: 'demo-nas100-08',
    date: '2026-12-15',
    time: '14:40',
    instrument: 'NAS100',
    direction: 'BUY',
    entry: '21480.0',
    stopLoss: '21440.0',
    takeProfit: '21560.0',
    exit: '21440.0',
    riskUSD: 100,
    profitUSD: -100,
    pips: -18.0,
    rr: 2.0,
    rResult: -1.0,
    result: 'LOSS',
    session: 'New York',
    strategy: 'Breakout and Retest',
    emotion: 'Focused',
    mistakes: 'None',
    notes: 'Normal initial New York pullback stop out.'
  },
  {
    id: 'demo-nas100-09',
    date: '2026-12-15',
    time: '15:05',
    instrument: 'NAS100',
    direction: 'SELL',
    entry: '21435.0',
    stopLoss: '21475.0',
    takeProfit: '21375.0',
    exit: '21475.0',
    riskUSD: 100,
    profitUSD: -120,
    pips: -22.0,
    rr: 1.5,
    rResult: -1.2,
    result: 'LOSS',
    session: 'New York',
    strategy: 'Impulse Entry',
    emotion: 'Frustrated',
    mistakes: 'Chased Entry',
    notes: 'Flipped bias immediately after prior stop loss without structure confirmation.'
  },
  {
    id: 'demo-xauusd-10',
    date: '2026-12-15',
    time: '15:40',
    instrument: 'XAU/USD',
    direction: 'BUY',
    entry: '2662.00',
    stopLoss: '2650.00',
    takeProfit: '2680.00',
    exit: '2646.00',
    riskUSD: 100,
    profitUSD: -190,
    pips: -38.0,
    rr: 1.5,
    rResult: -1.9,
    result: 'LOSS',
    session: 'New York',
    strategy: 'No Setup',
    emotion: 'Revenge',
    mistakes: 'Revenge Trading',
    notes: 'Largest loss occurred right after two consecutive losing trades due to oversized emotional entry.'
  },
  {
    id: 'demo-btcusd-11',
    date: '2026-12-17',
    time: '14:30',
    instrument: 'BTC/USD',
    direction: 'BUY',
    entry: '96200',
    stopLoss: '95400',
    takeProfit: '97800',
    exit: '97480',
    riskUSD: 100,
    profitUSD: 160,
    pips: 45.0,
    rr: 2.0,
    rResult: 1.6,
    result: 'WIN',
    session: 'New York',
    strategy: 'Breakout and Retest',
    emotion: 'Disciplined',
    mistakes: 'None',
    notes: 'Reset routine following review; waited for valid higher-low confirmation.'
  },
  {
    id: 'demo-us30-12',
    date: '2026-12-18',
    time: '14:45',
    instrument: 'US30',
    direction: 'SELL',
    entry: '43920',
    stopLoss: '44000',
    takeProfit: '43760',
    exit: '43832',
    riskUSD: 100,
    profitUSD: 110,
    pips: 20.0,
    rr: 2.0,
    rResult: 1.1,
    result: 'WIN',
    session: 'New York',
    strategy: 'Liquidity Sweep',
    emotion: 'Calm',
    mistakes: 'None',
    notes: 'Followed checklist cleanly and respected session stop rules.'
  }
];

export const computeDemoMetrics = (trades = DEMO_TRADES) => {
  const totalTrades = trades.length;
  const wins = trades.filter((t) => t.result === 'WIN');
  const losses = trades.filter((t) => t.result === 'LOSS');
  const breakEvens = trades.filter((t) => t.result === 'BE');

  const grossProfit = wins.reduce((sum, t) => sum + t.profitUSD, 0);
  const grossLoss = Math.abs(losses.reduce((sum, t) => sum + t.profitUSD, 0));
  const netProfit = grossProfit - grossLoss;

  const totalPips = Number(trades.reduce((sum, t) => sum + t.pips, 0).toFixed(1));
  const winRate = totalTrades > 0 ? Number(((wins.length / totalTrades) * 100).toFixed(1)) : 0;
  const profitFactor = grossLoss > 0 ? Number((grossProfit / grossLoss).toFixed(2)) : 0;

  const avgWinUSD = wins.length > 0 ? grossProfit / wins.length : 0;
  const avgLossUSD = losses.length > 0 ? grossLoss / losses.length : 0;
  const realizedRR = avgLossUSD > 0 ? Number((avgWinUSD / avgLossUSD).toFixed(2)) : 0;
  const avgPlannedRR = totalTrades > 0
    ? Number((trades.reduce((sum, t) => sum + t.rr, 0) / totalTrades).toFixed(1))
    : 0;

  let cumulativeProfit = 0;
  let cumulativeR = 0;
  let peakProfit = 0;
  let maxDrawdownUSD = 0;

  const curvePoints = trades.map((t, idx) => {
    cumulativeProfit += t.profitUSD;
    cumulativeR = Number((cumulativeR + t.rResult).toFixed(2));
    if (cumulativeProfit > peakProfit) {
      peakProfit = cumulativeProfit;
    }
    const dd = peakProfit - cumulativeProfit;
    if (dd > maxDrawdownUSD) {
      maxDrawdownUSD = dd;
    }
    return {
      index: idx + 1,
      date: t.date,
      label: t.date.slice(5),
      instrument: t.instrument,
      profitUSD: t.profitUSD,
      cumulativeProfit,
      cumulativeR
    };
  });

  const sessionMap = {};
  trades.forEach((t) => {
    if (!sessionMap[t.session]) {
      sessionMap[t.session] = { session: t.session, count: 0, wins: 0, losses: 0, be: 0, netProfit: 0, totalR: 0 };
    }
    const s = sessionMap[t.session];
    s.count += 1;
    if (t.result === 'WIN') s.wins += 1;
    else if (t.result === 'LOSS') s.losses += 1;
    else s.be += 1;
    s.netProfit += t.profitUSD;
    s.totalR = Number((s.totalR + t.rResult).toFixed(1));
  });

  const sessions = Object.values(sessionMap)
    .map((s) => ({
      ...s,
      winRate: s.count > 0 ? Number(((s.wins / s.count) * 100).toFixed(1)) : 0
    }))
    .sort((a, b) => b.netProfit - a.netProfit);

  const strategyMap = {};
  trades.forEach((t) => {
    if (!strategyMap[t.strategy]) {
      strategyMap[t.strategy] = { strategy: t.strategy, count: 0, wins: 0, netProfit: 0, totalR: 0 };
    }
    const st = strategyMap[t.strategy];
    st.count += 1;
    if (t.result === 'WIN') st.wins += 1;
    st.netProfit += t.profitUSD;
    st.totalR = Number((st.totalR + t.rResult).toFixed(1));
  });

  const strategies = Object.values(strategyMap)
    .map((st) => ({
      ...st,
      winRate: st.count > 0 ? Number(((st.wins / st.count) * 100).toFixed(1)) : 0
    }))
    .sort((a, b) => b.netProfit - a.netProfit);

  const dailyMap = {};
  trades.forEach((t) => {
    if (!dailyMap[t.date]) {
      dailyMap[t.date] = { date: t.date, tradesCount: 0, netProfit: 0, pips: 0, rTotal: 0 };
    }
    dailyMap[t.date].tradesCount += 1;
    dailyMap[t.date].netProfit += t.profitUSD;
    dailyMap[t.date].pips = Number((dailyMap[t.date].pips + t.pips).toFixed(1));
    dailyMap[t.date].rTotal = Number((dailyMap[t.date].rTotal + t.rResult).toFixed(1));
  });

  return {
    totalTrades,
    wins: wins.length,
    losses: losses.length,
    breakEvens: breakEvens.length,
    grossProfit,
    grossLoss,
    netProfit,
    totalPips,
    winRate,
    profitFactor,
    realizedRR,
    avgPlannedRR,
    maxDrawdownUSD,
    bestSession: sessions[0] || null,
    sessions,
    strategies,
    dailyMap,
    curvePoints
  };
};

export const TRADER_PROBLEMS = [
  {
    problem: 'Repeating the same avoidable mistakes',
    impact: 'Without structured tags, yesterday’s rule violations repeat silently week after week.',
    solutionTitle: 'Mistake Drain & Rule Playbook',
    solutionDetail: 'Tag every trade with execution mistakes and quantify exact dollar and win-rate drain alongside your checklist rules.'
  },
  {
    problem: 'Emotional & revenge trading after drawdowns',
    impact: 'A single unguarded loss frequently escalates into a larger drawdown streak.',
    solutionTitle: 'Psychology Attribution & AI Audit',
    solutionDetail: 'Record emotional state per execution and detect whether your biggest drawdowns cluster immediately after consecutive losses.'
  },
  {
    problem: 'Overtrading off-plan setups',
    impact: 'Taking low-conviction trades in slow hours erodes edge built during your best setups.',
    solutionTitle: 'Session & Timeframe Filtering',
    solutionDetail: 'Isolate London, New York, and Asian session performance and spot high-frequency loss days in the Daily Profit calendar.'
  },
  {
    problem: 'Inconsistent risk management & early exits',
    impact: 'Cutting winners early and letting losers run destroys positive strategy expectancy.',
    solutionTitle: 'Early Exit & R-Multiple Tracker',
    solutionDetail: 'Measure planned Risk:Reward against realized R, plus monitor early-exit reasons and Prop Firm daily/overall drawdown limits.'
  }
];

export const CORE_FEATURES = [
  {
    id: 'digital-journal',
    title: 'Digital Trading Journal',
    summary: 'Log Forex, crypto, stock, index, commodity, and prop trades with instrument, direction, session, bias, setup grade, pips, R-multiple, and notes.',
    tag: 'Core Ledger'
  },
  {
    id: 'advanced-analytics',
    title: 'Advanced Trading Analytics',
    summary: 'Calculate canonical Win Rate, Profit Factor, Expectancy, R-Multiples, equity curves, and drawdown without breakeven distortion.',
    tag: 'Analytics Engine'
  },
  {
    id: 'ai-coach',
    title: 'AI Trading Coach',
    summary: 'Ask natural-language questions backed by deterministic server aggregations across your history—never generic guesses or trade signals.',
    tag: 'Behavioral AI'
  },
  {
    id: 'screenshots',
    title: 'Trade Screenshot Management',
    summary: 'Attach up to 3 chart images per trade via drag-and-drop, Ctrl+V paste, or URL with Cloudinary CDN optimization and zoom lightbox.',
    tag: 'Visual Review'
  },
  {
    id: 'psychology',
    title: 'Trading Psychology Tracking',
    summary: 'Track emotional state (Disciplined, Calm, Fear, FOMO, Revenge), confirmation adherence, and real-time 0–100 Discipline Score.',
    tag: 'Mindset'
  },
  {
    id: 'risk-prop',
    title: 'Risk & Prop Firm Challenge Tracker',
    summary: 'Monitor account size, profit target progress, overall loss limit, daily loss limit, consistency rule share, and minimum trading days.',
    tag: 'Prop Firm Ready'
  },
  {
    id: 'reviews',
    title: 'Automated Performance Reviews',
    summary: 'Daily, 7-day rolling, 30-day macro, and 1-year audits highlighting both strengths to scale and sessions or setups to avoid.',
    tag: 'Execution Review'
  },
  {
    id: 'calendar',
    title: 'Interactive Trading Calendar',
    summary: 'Review day-by-day net P&L and pips color-coded by green win days, red loss days, and breakeven days across full history.',
    tag: 'Daily Heatmap'
  },
  {
    id: 'strategy-playbook',
    title: 'Strategy & Playbook Matrix',
    summary: 'Compare A+, A, B, and No-Setup performance alongside custom Entry, Risk, Exit, and Psychology rules.',
    tag: 'Edge Discovery'
  },
  {
    id: 'mt5-sync',
    title: 'MetaTrader 5 (MT5) Integration',
    summary: 'Connect multiple MT5 demo or live accounts via EA / Cloud bridge to synchronize open positions, closed deals, balance, and equity.',
    tag: 'MT5 Sync'
  },
  {
    id: 'export-reports',
    title: 'CSV & PDF Report Exports',
    summary: 'Export complete filtered or historical ledgers to sanitized CSV spreadsheets and formatted multi-page PDF performance reports.',
    tag: 'Reporting'
  },
  {
    id: 'multi-currency',
    title: 'Multi-Currency Portfolio Display',
    summary: 'Switch seamlessly across USD, INR, EUR, GBP, JPY, AUD, CAD, and CHF with cached live conversion rates across all charts and cards.',
    tag: 'Global Ready'
  }
];

export const HOW_IT_WORKS_STEPS = [
  {
    step: '01',
    title: 'Create your account',
    description: 'Register a personal TradeJourn workspace in seconds or explore the live interactive Demo workspace first with zero setup friction.'
  },
  {
    step: '02',
    title: 'Record or sync your trades',
    description: 'Log executions manually with setup grades, emotions, notes, and chart screenshots—or synchronize closed deals directly from MetaTrader 5.'
  },
  {
    step: '03',
    title: 'Analyze your trading performance',
    description: 'Inspect Profit Factor, Win Rate, equity curves, session heatmaps, weekday patterns, and Prop Firm drawdown compliance automatically.'
  },
  {
    step: '04',
    title: 'Review mistakes and improve',
    description: 'Run weekly performance reviews and AI Coach audits to eliminate repeating leaks and concentrate risk on your proven highest-edge setups.'
  }
];

export const LANDING_FAQS = [
  {
    question: 'What is a trading journal?',
    answer:
      'A trading journal is a structured log where traders record entry and exit details, position direction, risk-to-reward expectations, market context, chart screenshots, and psychological notes for every trade so decisions can be reviewed objectively rather than from memory.'
  },
  {
    question: 'Why should traders maintain a trading journal?',
    answer:
      'Most trading losses come from repeated behavioral mistakes—such as revenge trading after losses, moving stop-losses, or trading weak sessions—rather than a strategy lacking potential. Maintaining a journal turns scattered outcomes into measurable data you can fix.'
  },
  {
    question: 'How does TradeJourn work?',
    answer:
      'You record trades manually through the Quick Add Trade flow or connect a MetaTrader 5 account to sync closed deals. TradeJourn then aggregates 100% of your history into Command Overview KPIs, Deep Analytics breakdowns, Interactive Calendar heatmaps, Performance Reviews, and AI Coach audits.'
  },
  {
    question: 'Is TradeJourn free to use?',
    answer:
      'Yes. You can create an account, log trades, use full analytics, sync MetaTrader 5 deals, and export CSV or PDF reports free of charge right now, or launch the public Demo workspace before signing up. Using live AI Coach chat can optionally use your own Google Gemini API key.'
  },
  {
    question: 'Can I import my MT5 trades?',
    answer:
      'Yes. TradeJourn includes built-in MetaTrader 5 integration supporting both the Windows MT5 EA connector and direct cloud MT5 connection to sync closed positions, account balance, equity, and pending journal items.'
  },
  {
    question: 'How does the AI Trading Coach work?',
    answer:
      'The AI Trading Coach inspects real server-computed statistics from your saved trade history—such as session P&L, setup win rates, consecutive loss streaks, and mistake frequency—and summarizes patterns cleanly. It evaluates historical behavior only and never generates trading signals or profit guarantees.'
  },
  {
    question: 'Can I upload trade screenshots?',
    answer:
      'Yes. You can attach up to 3 chart screenshots per trade via file upload, drag-and-drop, Ctrl+V clipboard paste, or direct image URLs, optimized via Cloudinary CDN with built-in zoom and lightbox review.'
  },
  {
    question: 'How is my trading data protected?',
    answer:
      'TradeJourn enforces JWT session authentication with token versioning, bcrypt password hashing, per-user MongoDB query isolation, rate-limited auth routes, NoSQL sanitization, and strict HTTPS security headers so no user can view another trader’s private records.'
  },
  {
    question: 'Can I track multiple trading accounts?',
    answer:
      'Yes for MetaTrader 5 integrations—you can connect and switch between multiple MT5 demo and live accounts inside your workspace, alongside managing manual trade logs under your portfolio.'
  },
  {
    question: 'Does TradeJourn support Forex and crypto trading?',
    answer:
      'Yes. TradeJourn includes built-in presets for major and cross Forex pairs (EUR/USD, GBP/USD, USD/JPY), Commodities (XAU/USD, XAG/USD, Crude Oil), Global Indices (NAS100, US30, SPX500), Indian Indices (NIFTY50, BANKNIFTY, SENSEX), Cryptocurrencies (BTC/USD, ETH/USD, SOL/USD), and custom instruments.'
  },
  {
    question: 'Can I use TradeJourn on mobile?',
    answer:
      'Yes. The responsive web dashboard, mobile card ledger views, charts, and public resources adapt cleanly down to 320px phone viewports with both dark and light modes.'
  },
  {
    question: 'Can I export my trading reports?',
    answer:
      'Yes. You can export your complete trading ledger or filtered results to sanitized CSV files and multi-page formatted PDF performance reports directly from the dashboard.'
  }
];
