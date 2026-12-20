import seoManifest from './seoManifest.json' with { type: 'json' };

const ARTICLE_META_MAP = Object.fromEntries(
  (seoManifest.articles || []).map((item) => [item.slug, item])
);

const RAW_ARTICLES = {
  'what-is-a-trading-journal-and-how-to-maintain-one': {
    intro:
      'A trading journal is a structured execution ledger where traders document both the quantitative parameters of a trade and the decision-making context behind it. While broker statements only record fill prices and realized profit or loss, a trading journal captures why a setup qualified, how risk was defined, whether rules were followed, and what emotional state influenced the execution.',
    sections: [
      {
        id: 'what-a-journal-records',
        heading: 'What a Trading Journal Actually Records',
        paragraphs: [
          'Effective trade logging goes well beyond symbol, lot size, and closing dollars. Without context, a string of losses looks identical on a statement whether it came from valid strategy setups or emotional impulse entries.',
          'Every journal entry in TradeJourn separates objective execution fields from behavioral evaluation so you can isolate strategy edge from human execution drag.'
        ],
        bullets: [
          'Execution core: Instrument, Buy/Sell direction, entry trigger, session (London, New York, Asian), date, and execution timestamp.',
          'Risk parameters: Initial dollar risk, planned Risk:Reward ratio, realized R-multiple, pip gain or loss, and net P&L.',
          'Classification tags: Setup rating (such as A+, A, B, or No Setup), market bias, confirmation status, and early exit reason.',
          'Psychological notes & visuals: Emotional state during the trade, explicit mistake tags, chart screenshots showing entry/exit structure, and post-trade notes.'
        ]
      },
      {
        id: 'why-maintaining-one-matters',
        heading: 'Why Consistent Journaling Changes Trading Outcomes',
        paragraphs: [
          'Human memory systematically distorts past trades—big wins stand out vividly while subtle rule breaks blur together. A written and searchable ledger removes hindsight bias.',
          'Once you accumulate 30 to 50 logged executions, clear patterns appear: certain trading sessions consistently produce higher expectancy, while specific emotional triggers generate outsized drawdowns.'
        ],
        example: {
          title: 'Example Logged Trade Entry (EUR/USD)',
          lines: [
            'Direction: BUY | Session: London | Strategy: Breakout and Retest',
            'Entry: 1.08400 | Stop Loss: 1.08200 (-20 pips) | Take Profit: 1.08800 (+40 pips)',
            'Exit: 1.08700 (+30 pips) | Risk: $100 | Realized Profit: +$150 (+1.5R)',
            'Emotion: Disciplined | Mistakes: None | Discipline Score: 100/100'
          ]
        }
      },
      {
        id: 'daily-routine-to-maintain',
        heading: 'A Sustainable Routine to Maintain Your Journal',
        paragraphs: [
          'Most traders abandon spreadsheets because manual data formatting consumes too much time after market hours. The solution is minimizing friction immediately after closing a position.',
          'Follow a two-part cadence: log core tags right when a trade closes (or sync via MetaTrader 5 and tag setup/emotion afterward), then review multi-trade patterns once per week rather than judging single outcomes.'
        ]
      }
    ],
    commonMistakes: [
      'Logging only winning trades and skipping embarrassing emotional losses.',
      'Recording dollar P&L without noting stop-loss size or planned R-multiple.',
      'Attaching no chart screenshots, making entry structure impossible to re-evaluate weeks later.',
      'Confusing a good outcome on a bad rule-breaking entry with repeatable edge.'
    ],
    faqs: [
      {
        question: 'How many trades do I need in a journal before analyzing patterns?',
        answer:
          'You can catch obvious rule breaks from day one, while statistically meaningful session, setup, and win-rate patterns typically begin stabilizing after 30 to 50 consistently tagged executions.'
      },
      {
        question: 'Is a digital trading journal better than a spreadsheet?',
        answer:
          'Spreadsheets work well initially, but dedicated software automatically separates breakeven results, builds equity curves, stores chart screenshots, computes R-multiples, and flags behavioral patterns without fragile formulas.'
      }
    ],
    conclusion:
      'A trading journal will never promise profits by itself, but it gives you an honest mirror of your execution. When every mistake and strength is tracked consistently, improvement becomes deliberate rather than accidental.',
    featureLinks: [
      { label: 'Explore TradeJourn Digital Trading Journal', path: '/trading-journal' },
      { label: 'Learn the 4-Step Review Workflow', path: '/how-it-works' }
    ]
  },

  'how-to-calculate-your-trading-win-rate': {
    intro:
      'Win rate measures the percentage of your completed trades that closed profitably. While nearly every trader tracks win rate, subtle differences in how breakeven, pending, and partial exits are treated can completely skew the number.',
    sections: [
      {
        id: 'standard-win-rate-formula',
        heading: 'The Standard Trading Win Rate Formula',
        paragraphs: [
          'At its simplest, win rate compares winning executions against total completed executions. Pending orders, open trades, or draft notes must always be excluded until the position closes.',
          'Crucially, breakeven (BE) trades are neither wins nor losses. Depending on your reporting style, traders look at two complementary definitions.'
        ],
        formula: {
          label: 'Standard Win Rate (Completed Trades) & Decisive Win Rate',
          expression:
            'Standard Win Rate (%) = (Winning Trades / Total Completed Trades [WIN + LOSS + BE]) × 100\nDecisive Win Rate (%) = (Winning Trades / (Winning Trades + Losing Trades)) × 100'
        }
      },
      {
        id: 'worked-example-breakeven',
        heading: 'Worked Example With Breakeven Separation',
        paragraphs: [
          'Suppose a trader finishes 20 trades in a month: 11 Wins, 7 Losses, and 2 Breakeven exits closed at entry.',
          'Treating breakeven trades as wins artificially inflates performance, while ignoring them lowers denominator count. Recording WIN, LOSS, and BE separately preserves exact truth under both views.'
        ],
        example: {
          title: 'Monthly Calculation Example (20 Completed Trades)',
          lines: [
            'Winning Trades: 11 | Losing Trades: 7 | Breakeven (BE): 2',
            'Standard Win Rate: (11 / 20) × 100 = 55.0%',
            'Decisive Win Rate (Excl. BE): (11 / 18) × 100 = 61.1%',
            'Notice BE trades never count inside Winners or Losers.'
          ]
        }
      },
      {
        id: 'why-win-rate-alone-misleads',
        heading: 'Why High Win Rate Alone Does Not Mean Profitability',
        paragraphs: [
          'A trader winning 80% of trades can still lose money over 50 executions if average losses are five times larger than average wins—for instance, risking $500 to collect $100 scalps.',
          'That is why win rate must always be paired with Profit Factor, Average R-Multiple, and Expectancy per trade.'
        ],
        formula: {
          label: 'Mathematical Expectancy Formula',
          expression: 'Expectancy = (Win Rate × Average Win) - (Loss Rate × Average Loss)'
        }
      }
    ],
    commonMistakes: [
      'Counting breakeven closes as wins to make statistics look smoother.',
      'Measuring win rate on positive pip trades even when commissions or negative P&L made the trade a loss.',
      'Changing stop-loss rules just to boost win rate while silently widening tail risk.'
    ],
    faqs: [
      {
        question: 'What is a realistic win rate in Forex or index trading?',
        answer:
          'Win rate varies sharply by strategy style. Trend-following systems targeting 2.5R+ often operate profitably at 35% to 45% win rates, while mean-reversion or 1:1.5 intraday strategies commonly target 50% to 65%.'
      },
      {
        question: 'Should partial profit closes followed by a breakeven stop count as BE?',
        answer:
          'Classify the closed position based on net realized outcome and account plan rules: positive net P&L above flat thresholds counts as WIN, negative as LOSS, and flat entry closes as BE.'
      }
    ],
    conclusion:
      'Knowing how to calculate win rate accurately helps you evaluate strategy health honestly. Combine clean win-loss classification with risk-to-reward and Profit Factor inside an automated analytics dashboard.',
    featureLinks: [
      { label: 'See Real-Time Win Rate & Profit Factor Analytics', path: '/trading-analytics' },
      { label: 'Read Next: How to Calculate Risk-to-Reward Ratio', path: '/blog/how-to-calculate-risk-to-reward-ratio' }
    ]
  },

  'how-to-calculate-risk-to-reward-ratio': {
    intro:
      'Risk-to-Reward Ratio (R:R) quantifies how much potential upside you target relative to the predefined dollar or pip risk you accept at your stop loss. Tracking both planned R:R and realized R-multiples turns abstract predictions into strict risk mathematics.',
    sections: [
      {
        id: 'planned-rr-formula',
        heading: 'How to Calculate Planned Risk-to-Reward Ratio',
        paragraphs: [
          'Before clicking buy or sell, measure the exact distance from your entry price to your stop-loss invalidation level (1R risk) and compare it to the distance from entry to your target profit.',
          'Always compute this using the entry-to-stop distance first—never size take-profit targets without knowing exact risk.'
        ],
        formula: {
          label: 'Planned Risk-to-Reward Formula',
          expression:
            'Risk = |Entry Price - Stop Loss Price|\nPotential Reward = |Take Profit Price - Entry Price|\nPlanned Reward-to-Risk Ratio = Potential Reward / Risk'
        }
      },
      {
        id: 'worked-eurusd-example',
        heading: 'Step-by-Step Worked EUR/USD Example',
        paragraphs: [
          'Consider a standard London Breakout and Retest long setup on EUR/USD where account risk is capped at $100.'
        ],
        example: {
          title: 'EUR/USD BUY Calculation Breakdown',
          lines: [
            'Entry: 1.08400 | Stop Loss: 1.08200 -> Risk Distance = 0.00200 (20 pips = $100)',
            'Take Profit: 1.08800 -> Planned Reward Distance = 0.00400 (40 pips = $200)',
            'Planned R:R = 40 / 20 = 2.0 (written as 1 : 2.0 Risk-to-Reward)',
            'Actual Exit: 1.08700 (+30 pips = $150 gross profit) -> Realized Result = +1.5R'
          ]
        }
      },
      {
        id: 'breakeven-win-rate-table',
        heading: 'Minimum Win Rate Required to Break Even',
        paragraphs: [
          'Higher realized R-multiples lower the win rate required to keep your equity curve flat before fees. Knowing this threshold keeps you calm during losing streaks.',
          'For example, achieving +2.0R average wins vs -1.0R average losses only needs a 33.4% decisive win rate to stay above breakeven.'
        ],
        formula: {
          label: 'Breakeven Decisive Win Rate Formula',
          expression: 'Breakeven Win Rate (%) = 1 / (1 + Average Reward-to-Risk Ratio) × 100'
        },
        bullets: [
          '1 : 1.0 R:R requires > 50.0% win rate',
          '1 : 1.5 R:R requires > 40.0% win rate',
          '1 : 2.0 R:R requires > 33.3% win rate',
          '1 : 3.0 R:R requires > 25.0% win rate'
        ]
      }
    ],
    commonMistakes: [
      'Widening stop losses mid-trade so realized losses hit -1.8R or -2.5R while wins stay capped at +1.2R.',
      'Confusing planned R:R at entry with actual realized R after early manual exits.',
      'Ignoring spreads or slippage when placing extremely tight 2-to-5 pip stops.'
    ],
    faqs: [
      {
        question: 'What is the difference between R:R and an R-multiple?',
        answer:
          'R:R typically expresses the ratio of planned target reward to initial risk (such as 1:2). An R-multiple measures the realized outcome of a trade divided by initial risk (for example +1.5R for a $150 win on $100 risk, or -1.0R for a full stop loss).'
      },
      {
        question: 'Is a higher R:R always better?',
        answer:
          'Not automatically. Targets placed too far beyond realistic market structure reduce fill probability and lower win rate. The optimal R:R maximizes overall Expectancy across 50+ journaled trades.'
      }
    ],
    conclusion:
      'Consistent R-multiple tracking forces risk to be defined before opportunity. When every trade is measured in standardized R units, comparing gold, forex pairs, and equity indices becomes simple and objective.',
    featureLinks: [
      { label: 'Track Risk:Reward & R-Buckets in TradeJourn', path: '/trading-analytics' },
      { label: 'Read Next: How to Identify Overtrading', path: '/blog/how-to-identify-overtrading-using-a-trading-journal' }
    ]
  },

  'how-to-identify-overtrading-using-a-trading-journal': {
    intro:
      'Overtrading rarely looks obvious in real time because every extra click feels justified by FOMO, boredom, or urgency to recover a loss. Inside a structured trading journal, however, overtrading leaves clear numerical fingerprints.',
    sections: [
      {
        id: 'what-counts-as-overtrading',
        heading: 'Four Measurable Types of Overtrading',
        paragraphs: [
          'Overtrading is not merely taking many trades per day—high-frequency execution inside valid rules can be disciplined, whereas two unscheduled revenge clicks after a loss is destructive overtrading.'
        ],
        bullets: [
          'Session creep: Executing trades outside your researched active window (such as chasing illiquid afternoon consolidations after your London morning plan).',
          'Revenge stacking: Opening rapid consecutive positions immediately following one or two stop-outs to make back the red day.',
          'Setup dilution: Logging frequent entries tagged as "No Setup" or unconfirmed "Impulse" setups.',
          'Daily cap breaches: Exceeding your playbook maximum daily trade allowance or daily risk limit.'
        ]
      },
      {
        id: 'journal-metrics-that-expose-it',
        heading: 'Journal Metrics That Expose Overtrading Immediately',
        paragraphs: [
          'When you review 30+ logged trades, compare performance on Trade #1–2 of the day versus Trade #3+ onward, and inspect your Daily Profit heatmap calendar.',
          'In many accounts, a small cluster of high-count red days explains almost the entire month’s drawdown.'
        ],
        example: {
          title: 'Calendar & Session Pattern Example',
          lines: [
            'Days with 1-2 trades: 72% Win Rate, +$820 Net Profit',
            'Days with 3+ trades (including post-loss NY entries): -$410 Net Drawdown on Dec 15 alone',
            'Common tags on extra trades: Mistake = "Revenge Trading" / Setup = "No Setup"'
          ]
        }
      },
      {
        id: 'setting-hard-circuit-breakers',
        heading: 'Replacing Willpower With Playbook Circuit Breakers',
        paragraphs: [
          'Trying to stop overtrading purely with willpower fails under stress. Document explicit stop rules in your Playbook—such as stopping for the day after 2 consecutive losses or 3 total executions—and score your adherence using Discipline Score.'
        ]
      }
    ],
    commonMistakes: [
      'Trying to average down or win back daily drawdown before market close.',
      'Deleting or omitting small "boredom trades" from the journal so weekly stats look cleaner.',
      'Blaming market volatility instead of tracking trade frequency and time-of-day expectancy.'
    ],
    faqs: [
      {
        question: 'How many trades per day counts as overtrading?',
        answer:
          'There is no universal number. A scalper with a tested rulebook may take 6 structured setups cleanly, while a swing trader taking 4 intraday entries is overtrading. Overtrading begins whenever executions fall outside your written Playbook criteria.'
      },
      {
        question: 'Can TradeJourn automatically detect overtrading patterns?',
        answer:
          'Yes. Deep Analytics isolates "No Setup" cost and mistake categories, Daily Profit Calendar highlights high-volume drawdown days, and the AI Trading Coach flags losses clustered after consecutive losing streaks.'
      }
    ],
    conclusion:
      'Cutting bottom-quartile emotional trades often improves net profitability faster than discovering a new indicator. Use mistake tags, session filters, and daily caps in your journal to spot and stop excess clicks early.',
    featureLinks: [
      { label: 'Audit Consecutive Loss Streaks With AI Coach', path: '/ai-trading-coach' },
      { label: 'Read Next: Weekly Performance Review Checklist', path: '/blog/how-to-review-your-weekly-trading-performance' }
    ]
  },

  'how-to-review-your-weekly-trading-performance': {
    intro:
      'Daily P&L noise creates emotional whiplash, while waiting months to check your ledger lets costly mistakes compound unchecked. A focused 20-minute weekly trading review bridges execution and long-term consistency.',
    sections: [
      {
        id: 'step-1-verify-clean-data',
        heading: '1. Verify Every Trade Classification & Screenshot',
        paragraphs: [
          'Before evaluating numbers, open your Database Ledger or MT5 Pending Journals list and ensure every completed trade has an accurate outcome (WIN, LOSS, or BE), Buy/Sell direction, session, setup grade, and chart screenshot.',
          'Clean inputs prevent garbage-in, garbage-out analytics.'
        ]
      },
      {
        id: 'step-2-audit-key-metrics',
        heading: '2. Audit Weekly Profit Factor, Realized R, and Discipline Score',
        paragraphs: [
          'Look at both financial results and process adherence. A profitable week achieved by breaking stop-loss rules is luck waiting to reverse, while a small drawdown week with 95%+ Discipline Score shows solid execution during unfavorable market structure.'
        ],
        formula: {
          label: 'Profit Factor Formula',
          expression: 'Profit Factor = Gross Winning Profit (or Win R) / |Gross Losing Amount (or Loss R)|'
        }
      },
      {
        id: 'step-3-compare-strengths-and-drains',
        heading: '3. Identify Top Strength and Top Leak to Fix Next Week',
        paragraphs: [
          'TradeJourn’s Performance Reviews page automatically contrasts Sessions/Days/Setups to Avoid alongside High-Expectancy Strengths across your 7-day rolling and 30-day macro windows.',
          'Pick exactly one concrete habit adjustment for Monday—such as dropping an underperforming NY afternoon window or eliminating early exits on A+ setups.'
        ]
      }
    ],
    commonMistakes: [
      'Reviewing only net dollars while ignoring early-exit drag and discipline metrics.',
      'Rewriting your entire trading strategy based on one slow week (under 15 trades).',
      'Failing to export or save weekly action notes before the new trading week opens.'
    ],
    faqs: [
      {
        question: 'When is the best time to conduct a weekly trading review?',
        answer:
          'Saturday or Sunday before futures and Forex weekly opens gives you calm distance from intraday market noise so objective adjustments happen without FOMO.'
      },
      {
        question: 'Can I save or share my weekly review report?',
        answer:
          'Yes. TradeJourn supports exporting complete trade logs to CSV spreadsheets and structured PDF reports containing KPIs, equity stats, and execution summaries.'
      }
    ],
    conclusion:
      'Consistent traders treat weekends as post-game film study rather than time off from preparation. Follow the same structured weekly review steps to reinforce winning habits and trim recurring leaks.',
    featureLinks: [
      { label: 'Explore Automated Weekly Performance Reviews', path: '/features' },
      { label: 'Start Your Free TradeJourn Account', path: '/signup' }
    ]
  }
};

export const BLOG_ARTICLES = (seoManifest.articles || []).map((meta) => ({
  ...meta,
  ...(RAW_ARTICLES[meta.slug] || {})
}));

export const getArticleBySlug = (slug) =>
  BLOG_ARTICLES.find((article) => article.slug === slug) || null;
