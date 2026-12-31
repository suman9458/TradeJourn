import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getTradeProfitUSD,
  getTradeR,
  formatProfitFactor,
  computeReviewMatrices,
  computePeriodDateWindow,
  formatReviewDateRange,
  filterTradesForReviewPeriod,
  buildFallbackPeriodReview,
  resolveWeaknessCategoryState
} from '../src/utils/reviewMetrics.js';
import {
  getLocalTodayDateString,
  getLocalCurrentTimeString,
  filterInstrumentSymbols,
  buildBaseTradeIdentifier,
  isCanonicalTradeIdentifier,
  hasNonCanonicalTradeIdentifiers,
  compareTradesChronologicalAsc,
  compareTradesChronologicalDesc,
  formatShortDayDate,
  getTimeOfDayGreeting,
  buildCalendarWeekRows,
  summarizeCalendarMonth,
  readStoredOption,
  writeStoredOption,
  LEDGER_FILTER_GROUPS,
  matchesStructuredTradeFilters,
  computeStructuredFilterCounts,
  computeCalendarRevealCount,
  maskCalendarDaysForReveal,
  formatCalendarDateHeading,
  filterAndSortTradesForDate
} from '../src/utils/tradeClassification.js';
import { createSmoothPathD } from '../src/utils/smoothPath.js';
import { computeCountUpValue } from '../src/utils/countUp.js';
import {
  computeWinRateMetrics,
  computeWinRateDonutSegments,
  formatRatePercent
} from '../src/utils/winRateCardMetrics.js';
import {
  computeAssetDistribution,
  computeDirectionDistribution,
  getDirectionInsight,
  computeMultiSegmentDonutArcs,
  resolveAssetThemeTokens,
  formatDistPercent,
  formatDistCount,
  computeRiskBucketDistribution
} from '../src/utils/distributionCardMetrics.js';
import {
  computeDeepAnalyticsSummary,
  computeSetupQualityRows,
  computeSessionPerformanceRows,
  computeWeekdayPerformance,
  computeMarketBiasData,
  computeEmotionalStateRows,
  computeMistakeCostRows,
  computeRiskPerTradeDistribution,
  getSetupBadgeTone
} from '../src/utils/deepAnalyticsMetrics.js';

describe('reviewMetrics quantitative formulas', () => {
  it('handles empty audit list cleanly without NaN or false alerts', () => {
    const res = computeReviewMatrices([]);
    assert.equal(res.hasAudits, false);
    assert.equal(res.avoidance.hasAnyRisk, false);
    assert.equal(res.strengths.hasBestSession, false);
    assert.equal(res.strengths.hasBestDay, false);
    assert.equal(res.strengths.hasBestSetup, false);
    assert.equal(res.strengths.hasBestInstrument, false);
    assert.equal(res.strengths.edge.profitFactor, 0);
    assert.equal(res.strengths.edge.expectancyUSD, 0);
    assert.equal(res.strengths.habits.avgDiscipline, 0);
  });

  it('accurately separates profitable London/A+ from losing Saturday trade', () => {
    const trades = [
      {
        _id: '1',
        tradeName: 'Mehek vip',
        date: '2026-11-02', // Monday
        instrument: 'XAUUSD',
        session: 'London',
        setupRating: 'A+',
        result: 'WIN',
        rResult: 7,
        takeProfit: 230,
        pips: 230,
        disciplineScore: 100,
        mistakes: ['None'],
        reasonEarlyExit: 'None'
      },
      {
        _id: '2',
        tradeName: 'Sunday btc trade',
        date: '2026-10-31', // Saturday
        instrument: 'BTCUSD',
        session: 'London',
        setupRating: 'A+',
        result: 'LOSS',
        rResult: -1,
        takeProfit: 150,
        pips: -150,
        disciplineScore: 100,
        mistakes: ['None'],
        reasonEarlyExit: 'None'
      }
    ];

    const res = computeReviewMatrices(trades);

    // Avoidance: Only Saturday (-$150) should be flagged; London (+$80) and A+ (+$80) are net positive
    assert.equal(res.avoidance.hasSessionToAvoid, false);
    assert.equal(res.avoidance.hasSetupToAvoid, false);
    assert.equal(res.avoidance.hasInstrumentToAvoid, true);
    assert.equal(res.avoidance.instrument.name, 'BTCUSD');
    assert.equal(res.avoidance.instrument.profit, -150);
    assert.equal(res.avoidance.edgeLeak.grossLoss, 150);
    assert.equal(res.avoidance.edgeLeak.avgLoss, 150);
    assert.equal(res.avoidance.disciplineLeak.hasTopMistake, false);
    assert.equal(res.avoidance.hasDayToAvoid, true);
    assert.equal(res.avoidance.day.name, 'Saturday');
    assert.equal(res.avoidance.day.profit, -150);
    assert.equal(res.avoidance.day.lossRate, 100);

    // Strengths: Best session, day, setup, pair, payoff, and discipline
    assert.equal(res.strengths.hasBestSession, true);
    assert.equal(res.strengths.session.name, 'London');
    assert.equal(res.strengths.session.profit, 80);
    assert.equal(formatProfitFactor(res.strengths.session.profitFactor), '1.53');

    assert.equal(res.strengths.hasBestDay, true);
    assert.equal(res.strengths.day.name, 'Monday');
    assert.equal(res.strengths.day.profit, 230);
    assert.equal(res.strengths.day.winRate, 100);
    assert.equal(formatProfitFactor(res.strengths.day.profitFactor), '∞');

    assert.equal(res.strengths.hasBestSetup, true);
    assert.equal(res.strengths.setup.name, 'A');
    assert.equal(res.strengths.setup.avgR, 3);

    assert.equal(res.strengths.hasBestInstrument, true);
    assert.equal(res.strengths.instrument.name, 'XAUUSD');
    assert.equal(res.strengths.instrument.profit, 230);

    assert.equal(res.strengths.edge.netProfit, 80);
    assert.equal(res.strengths.edge.expectancyUSD, 40);
    assert.equal(res.strengths.edge.avgR, 3);
    assert.equal(res.strengths.edge.payoffRatio.toFixed(2), '1.53');

    assert.equal(res.strengths.habits.avgDiscipline, 100);
    assert.equal(res.strengths.habits.mistakeFreePct, 100);
    assert.equal(res.strengths.habits.planHoldPct, 100);
  });

  it('does not penalize low-win-rate high-R positive expectancy setups as TO AVOID', () => {
    const trades = [
      { date: '2026-11-02', session: 'New York', setupRating: 'B+', instrument: 'NAS100', result: 'WIN', takeProfit: 400, rr: 4 },
      { date: '2026-11-03', session: 'New York', setupRating: 'B+', instrument: 'NAS100', result: 'LOSS', takeProfit: 100, rr: 1 },
      { date: '2026-11-04', session: 'New York', setupRating: 'B+', instrument: 'NAS100', result: 'LOSS', takeProfit: 100, rr: 1 }
    ];

    const res = computeReviewMatrices(trades);
    assert.equal(res.avoidance.hasSessionToAvoid, false);
    assert.equal(res.avoidance.hasSetupToAvoid, false);
    assert.equal(res.avoidance.hasInstrumentToAvoid, false);
    assert.equal(res.avoidance.edgeLeak.grossLoss, 200);
    assert.equal(res.avoidance.edgeLeak.avgLoss, 100);
    assert.equal(res.strengths.edge.netProfit, 200);
    assert.equal(res.strengths.edge.profitFactor, 2);
    assert.equal(res.strengths.edge.payoffRatio, 4);
  });

  it('tracks negative sessions, breakeven trades, early exits, and mistake discipline percentages accurately', () => {
    const trades = [
      {
        date: '2026-11-05',
        session: 'Asian',
        setupRating: 'C',
        instrument: 'EURUSD',
        result: 'LOSS',
        takeProfit: 120,
        disciplineScore: 50,
        mistakes: ['FOMO'],
        reasonEarlyExit: 'Fear'
      },
      {
        date: '2026-11-06',
        session: 'Asian',
        setupRating: 'C',
        instrument: 'EURUSD',
        result: 'BE',
        takeProfit: 0,
        disciplineScore: 100,
        mistakes: ['None'],
        reasonEarlyExit: 'None'
      }
    ];

    assert.equal(getTradeProfitUSD(trades[0]), -120);
    assert.equal(getTradeProfitUSD(trades[1]), 0);
    assert.equal(getTradeR(trades[0]), -1);
    assert.equal(getTradeR(trades[1]), 0);

    const res = computeReviewMatrices(trades);
    assert.equal(res.avoidance.hasSessionToAvoid, true);
    assert.equal(res.avoidance.session.name, 'Asian');
    assert.equal(res.avoidance.hasSetupToAvoid, true);
    assert.equal(res.avoidance.setup.name, 'C');

    assert.equal(res.strengths.hasBestSession, false);
    assert.equal(res.strengths.habits.avgDiscipline, 75);
    assert.equal(res.strengths.habits.mistakeFreePct, 50);
    assert.equal(res.strengths.habits.planHoldPct, 50);
  });

  it('parses ISO dates accurately for weekday attribution and distinguishes breakeven from profitable', () => {
    const res = computeReviewMatrices([
      {
        date: '2026-10-31T14:30:00.000Z', // Saturday
        session: 'London',
        setupRating: 'B',
        instrument: 'GBPUSD',
        result: 'BE',
        takeProfit: 0
      }
    ]);

    assert.equal(res.avoidance.hasAnyRisk, false);
    assert.equal(res.avoidance.allSessionsPositive, false);
    assert.equal(res.avoidance.allDaysPositive, false);
    assert.equal(res.avoidance.allSetupsPositive, false);
    assert.equal(res.strengths.hasBestDay, false);
  });

  it('formats exact local date YYYY-MM-DD and current time HH:mm without minute wraparound', () => {
    assert.equal(getLocalTodayDateString(new Date(2026, 11, 22, 10, 58, 45)), '2026-12-22');
    assert.equal(getLocalCurrentTimeString(new Date(2026, 11, 22, 10, 58, 45)), '10:58');
    assert.equal(getLocalCurrentTimeString(new Date(2026, 0, 5, 0, 7, 0)), '00:07');
  });

  it('filters instrument pairs by symbol/alias only when query is non-empty', () => {
    assert.deepEqual(filterInstrumentSymbols(''), []);

    const goldMatch = filterInstrumentSymbols('gold');
    assert.equal(goldMatch.length, 1);
    assert.equal(goldMatch[0].value, 'XAUUSD');

    const slashMatch = filterInstrumentSymbols('eur/usd');
    assert.equal(slashMatch.length, 1);
    assert.equal(slashMatch[0].value, 'EURUSD');

    const niftyMatch = filterInstrumentSymbols('nifty');
    assert.ok(niftyMatch.some((o) => o.value === 'NIFTY50'));

    const noMatch = filterInstrumentSymbols('ZZZUNKNOWN999');
    assert.equal(noMatch.length, 0);
  });

  it('generates monotone smooth SVG curve without overshooting peak/valley control points', () => {
    const d = createSmoothPathD([
      { x: 0, y: 200 },
      { x: 50, y: 100 },
      { x: 100, y: 160 },
      { x: 150, y: 40 }
    ]);
    const yValues = Array.from(d.matchAll(/(-?\d+\.\d+),(-?\d+\.\d+)/g)).map((m) => Number(m[2]));
    const minY = Math.min(...yValues);
    const maxY = Math.max(...yValues);
    assert.ok(minY >= 40, `Expected smooth path control points >= peak y=40, got ${minY}`);
    assert.ok(maxY <= 200, `Expected smooth path control points <= base y=200, got ${maxY}`);

    const linear = createSmoothPathD([{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 20, y: 5 }], 0);
    assert.ok(linear.includes('L 10.0,10.0 L 20.0,5.0'));
  });

  it('builds canonical <pair><DD><MM><YYYY><HH><mm> trade identifiers and detects non-canonical or colliding entries', () => {
    assert.equal(buildBaseTradeIdentifier('GOLD', '2026-12-26', '16:19'), 'gold261220261619');
    assert.equal(buildBaseTradeIdentifier('EUR/USD', '2026-12-05', '9:05'), 'eurusd051220260905');
    assert.equal(isCanonicalTradeIdentifier('gold261220261619', 'GOLD', '2026-12-26', '16:19'), true);
    assert.equal(isCanonicalTradeIdentifier('gold2612202616112', 'GOLD', '2026-12-26', '16:11'), true);
    assert.equal(isCanonicalTradeIdentifier('us30261220261619', 'US30', '2026-12-26', '16:19'), true);
    assert.equal(isCanonicalTradeIdentifier('us302612202616192', 'US30', '2026-12-26', '16:19'), true);
    assert.equal(isCanonicalTradeIdentifier('EURUSD London Sweep', 'EURUSD', '2026-12-26', '16:19'), false);

    assert.equal(
      hasNonCanonicalTradeIdentifiers([
        { tradeName: 'gold261220261611', instrument: 'GOLD', date: '2026-12-26', time: '16:11' },
        { tradeName: 'gold261220261611', instrument: 'GOLD', date: '2026-12-26', time: '16:11' }
      ]),
      true
    );
    assert.equal(
      hasNonCanonicalTradeIdentifiers([
        { tradeName: 'gold2612202616111', instrument: 'GOLD', date: '2026-12-26', time: '16:11' },
        { tradeName: 'gold2612202616112', instrument: 'GOLD', date: '2026-12-26', time: '16:11' }
      ]),
      false
    );

    const unsorted = [
      { _id: 'a', date: '2026-12-25', time: '21:00' },
      { _id: 'b', date: '2026-12-26', time: '16:19' },
      { _id: 'c', date: '2026-12-26', time: '08:05' }
    ];
    assert.deepEqual([...unsorted].sort(compareTradesChronologicalAsc).map((t) => t._id), ['a', 'c', 'b']);
    assert.deepEqual([...unsorted].sort(compareTradesChronologicalDesc).map((t) => t._id), ['b', 'c', 'a']);
  });

  it('computes fast eased KPI count-up frames accurately from 0 to target without -0 jitter', () => {
    assert.equal(computeCountUpValue(0, 1000, 0, 0), 0);
    const mid = computeCountUpValue(0, 1000, 0.5, 0);
    assert.ok(mid > 500 && mid < 1000, `Expected cubic ease-out midpoint > 500, got ${mid}`);
    assert.equal(computeCountUpValue(0, 1000, 1, 0), 1000);
    assert.equal(computeCountUpValue(0, 55.4, 1, 1), 55.4);
    assert.equal(Object.is(computeCountUpValue(0, -100, 0.0001, 0), -0), false);
    assert.equal(computeCountUpValue(0, -100, 1, 0), -100);
    const chartMid = computeCountUpValue(0, 1, 0.5, 4, 'chart');
    assert.ok(chartMid > 0.5 && chartMid < 0.85, `Expected smooth chart draw midpoint, got ${chartMid}`);
    assert.equal(computeCountUpValue(0, 1, 1, 4, 'chart'), 1);
  });

  it('formats short weekday and month-day string cleanly', () => {
    assert.equal(formatShortDayDate(new Date(2026, 11, 26)), 'Sat, Dec 26');
    assert.equal(formatShortDayDate(new Date(2026, 11, 27)), 'Sun, Dec 27');
    assert.equal(formatShortDayDate(new Date(2027, 0, 27)), 'Wed, Jan 27');
  });

  it('returns time-synchronized morning, afternoon, and evening greetings', () => {
    assert.equal(getTimeOfDayGreeting(new Date(2026, 11, 27, 1, 40)), 'Good Morning');
    assert.equal(getTimeOfDayGreeting(new Date(2026, 11, 27, 11, 59)), 'Good Morning');
    assert.equal(getTimeOfDayGreeting(new Date(2026, 11, 27, 12, 0)), 'Good Afternoon');
    assert.equal(getTimeOfDayGreeting(new Date(2026, 11, 27, 16, 59)), 'Good Afternoon');
    assert.equal(getTimeOfDayGreeting(new Date(2026, 11, 27, 17, 0)), 'Good Evening');
    assert.equal(getTimeOfDayGreeting(new Date(2026, 11, 27, 23, 30)), 'Good Evening');
  });

  it('aggregates weekly P&L rows from calendar grid days accurately', () => {
    const sampleDays = [
      // Week 1: +250 + 650 + 750 - 300 + 600 = +1950 (5 trades across 5 days)
      { profitUSD: 250, pipsNum: 25, tradesCount: 1 },
      { profitUSD: 650, pipsNum: 65, tradesCount: 1 },
      { profitUSD: 750, pipsNum: 75, tradesCount: 2 },
      { profitUSD: -300, pipsNum: -30, tradesCount: 1 },
      { profitUSD: 600, pipsNum: 60, tradesCount: 1 },
      { profitUSD: 0, pipsNum: 0, tradesCount: 0 },
      { profitUSD: 0, pipsNum: 0, tradesCount: 0 },
      // Week 2: net losing week (-150)
      { profitUSD: -150, pipsNum: -15, tradesCount: 2 },
      { profitUSD: 0, pipsNum: 0, tradesCount: 0 },
      { profitUSD: 0, pipsNum: 0, tradesCount: 0 },
      { profitUSD: 0, pipsNum: 0, tradesCount: 0 },
      { profitUSD: 0, pipsNum: 0, tradesCount: 0 },
      { profitUSD: 0, pipsNum: 0, tradesCount: 0 },
      { profitUSD: 0, pipsNum: 0, tradesCount: 0 },
      // Week 3: empty week
      { profitUSD: 0, pipsNum: 0, tradesCount: 0 },
      { profitUSD: 0, pipsNum: 0, tradesCount: 0 },
      { profitUSD: 0, pipsNum: 0, tradesCount: 0 },
      { profitUSD: 0, pipsNum: 0, tradesCount: 0 },
      { profitUSD: 0, pipsNum: 0, tradesCount: 0 },
      { profitUSD: 0, pipsNum: 0, tradesCount: 0 },
      { profitUSD: 0, pipsNum: 0, tradesCount: 0 }
    ];

    const rows = buildCalendarWeekRows(sampleDays);
    assert.equal(rows.length, 3);
    assert.equal(rows[0].weekIndex, 1);
    assert.equal(rows[0].profitUSD, 1950);
    assert.equal(rows[0].tradesCount, 6);
    assert.equal(rows[0].status, 'win');

    assert.equal(rows[1].weekIndex, 2);
    assert.equal(rows[1].profitUSD, -150);
    assert.equal(rows[1].status, 'loss');

    assert.equal(rows[2].weekIndex, 3);
    assert.equal(rows[2].profitUSD, 0);
    assert.equal(rows[2].tradesCount, 0);
    assert.equal(rows[2].status, 'none');
  });

  it('summarizes monthly calendar metrics excluding out-of-month padding days', () => {
    const sampleMonthCells = [
      // Padding Nov 30 day (+250) MUST be excluded from December Monthly P&L & day counts
      { isOtherMonth: true, dayResult: 'win', profitUSD: 250, pipsNum: 25, tradesCount: 1 },
      { isOtherMonth: false, dayResult: 'win', profitUSD: 650, pipsNum: 65, tradesCount: 2 },
      { isOtherMonth: false, dayResult: 'win', profitUSD: 750, pipsNum: 75, tradesCount: 2 },
      { isOtherMonth: false, dayResult: 'loss', profitUSD: -300, pipsNum: -30, tradesCount: 1 },
      { isOtherMonth: false, dayResult: 'be', profitUSD: 0, pipsNum: 0, tradesCount: 1 },
      { isOtherMonth: false, dayResult: 'none', profitUSD: 0, pipsNum: 0, tradesCount: 0 }
    ];

    const summary = summarizeCalendarMonth(sampleMonthCells);
    assert.equal(summary.winDays, 2);
    assert.equal(summary.lossDays, 1);
    assert.equal(summary.beDays, 1);
    assert.equal(summary.totalActive, 4);
    assert.equal(summary.dayWinRate, 50);
    assert.equal(summary.monthlyProfitUSD, 1100);
    assert.equal(summary.monthlyPips, 110);
    assert.equal(summary.monthlyTradesCount, 6);
    assert.equal(summary.monthlyStatus, 'win');
  });

  it('persists and validates timeframe selections safely across mounts', () => {
    const store = new Map();
    const origWindow = globalThis.window;
    globalThis.window = {
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => { store.set(k, v); }
      }
    };
    try {
      assert.equal(readStoredOption('tf_key', ['1D', '7D', 'ALL'], 'ALL'), 'ALL');
      writeStoredOption('tf_key', '7D');
      assert.equal(readStoredOption('tf_key', ['1D', '7D', 'ALL'], 'ALL'), '7D');
      writeStoredOption('tf_key', 'INVALID');
      assert.equal(readStoredOption('tf_key', ['1D', '7D', 'ALL'], 'ALL'), 'ALL');
    } finally {
      globalThis.window = origWindow;
    }
  });

  it('filters trades and computes structured dropdown counts across all 5 categories', () => {
    assert.equal(LEDGER_FILTER_GROUPS.length, 5);
    assert.deepEqual(LEDGER_FILTER_GROUPS.map(g => g.key), ['timeframe', 'session', 'result', 'setupRating', 'emotion']);

    const sampleTrades = [
      { _id: '1', date: '2026-08-05', session: 'London', result: 'WIN', setupRating: 'A+', emotion: 'Calm', mistakes: ['None'] },
      { _id: '2', date: '2026-08-03', session: 'New York', result: 'LOSS', setupRating: 'B', emotion: 'FOMO', mistakes: ['FOMO'] },
      { _id: '3', date: '2026-08-01', session: 'Asian', result: 'BE', setupRating: 'C', emotion: 'Hesitant', mistakes: ['None'] },
      { _id: '4', date: '2026-02-10', session: 'London + New York', result: 'PENDING', setupRating: 'D', emotion: 'Fear', mistakes: ['Early Exit'] }
    ];

    const counts = computeStructuredFilterCounts(sampleTrades, '2026-08-05');
    assert.equal(counts.all, 4);
    assert.equal(counts.timeframe.today, 1);
    assert.equal(counts.timeframe.week, 2);
    assert.equal(counts.timeframe.month, 3);
    assert.equal(counts.timeframe.year, 4);
    assert.equal(counts.session.London, 1);
    assert.equal(counts.result.WIN, 1);
    assert.equal(counts.result.PENDING, 1);
    assert.equal(counts.setupRating.A, 1);
    assert.equal(counts.setupRating.D, 1);
    assert.equal(counts.emotion.EMOTIONAL_ALL, 3);

    const monthLondonWin = sampleTrades.filter(t => matchesStructuredTradeFilters(
      t,
      { timeframe: 'month', session: 'London', result: 'WIN', setupRating: 'A', emotion: '' },
      '2026-08-05'
    ));
    assert.equal(monthLondonWin.length, 1);
    assert.equal(monthLondonWin[0]._id, '1');

    const emotionalSub = sampleTrades.filter(t => matchesStructuredTradeFilters(
      t,
      { timeframe: '', session: '', result: '', setupRating: '', emotion: 'EMOTIONAL_ALL' },
      '2026-08-05'
    ));
    assert.equal(emotionalSub.length, 3);
  });

  it('reveals added calendar trades progressively day-by-day over 1000ms and masks unrevealed days cleanly', () => {
    assert.equal(computeCalendarRevealCount(0, 500, 1000), 0);
    assert.equal(computeCalendarRevealCount(10, 0, 1000), 0);
    assert.equal(computeCalendarRevealCount(10, 300, 1000), 3);
    assert.equal(computeCalendarRevealCount(10, 500, 1000), 5);
    assert.equal(computeCalendarRevealCount(10, 1000, 1000), 10);

    const sampleDays = [
      { id: 'd1', day: 1, isOtherMonth: false, isToday: false, dayResult: 'win', status: 'win', pipsNum: 40, pips: '+40', profitUSD: 250, profitText: '+$250', tradesCount: 1 },
      { id: 'd2', day: 2, isOtherMonth: false, isToday: false, dayResult: 'none', status: 'none', pipsNum: 0, pips: '+0', profitUSD: 0, profitText: null, tradesCount: 0 },
      { id: 'd3', day: 3, isOtherMonth: false, isToday: true, dayResult: 'loss', status: 'loss is-today', pipsNum: -20, pips: '-20', profitUSD: -120, profitText: '-$120', tradesCount: 2 }
    ];

    const step0 = maskCalendarDaysForReveal(sampleDays, 0);
    assert.equal(step0[0].status, 'none');
    assert.equal(step0[0].profitText, null);
    assert.equal(step0[0].tradesCount, 0);
    assert.equal(step0[2].status, 'none is-today');

    const step1 = maskCalendarDaysForReveal(sampleDays, 1);
    assert.equal(step1[0].status, 'win');
    assert.equal(step1[0].profitText, '+$250');
    assert.equal(step1[0].isRevealed, true);
    assert.equal(step1[2].status, 'none is-today');
    assert.equal(step1[2].isRevealed, false);

    const step2 = maskCalendarDaysForReveal(sampleDays, 2);
    assert.equal(step2[2].status, 'loss is-today');
    assert.equal(step2[2].profitText, '-$120');
    assert.equal(step2[2].isRevealed, true);
    assert.equal(summarizeCalendarMonth(step1).winDays, 1);
    assert.equal(summarizeCalendarMonth(step1).lossDays, 0);
    assert.equal(summarizeCalendarMonth(step2).lossDays, 1);
  });

  it('formats calendar date heading accurately and filters/sorts clicked-day trades chronologically without duplicates', () => {
    assert.equal(formatCalendarDateHeading('2026-12-28'), 'Mon, Dec 28, 2026');
    assert.equal(formatCalendarDateHeading('2026-11-30'), 'Mon, Nov 30, 2026');

    const dayTrades = filterAndSortTradesForDate([
      { _id: 'b', tradeName: 'gold281220261630', date: '2026-12-28', time: '16:30', instrument: 'XAUUSD', direction: 'Sell', result: 'LOSS', takeProfit: -80 },
      { _id: 'c', tradeName: 'eur271220260900', date: '2026-12-27', time: '09:00', instrument: 'EURUSD', direction: 'Buy', result: 'WIN', takeProfit: 120 },
      { _id: 'a', tradeName: 'gold281220260915', date: '2026-12-28', time: '09:15', instrument: 'XAUUSD', direction: 'Buy', result: 'WIN', takeProfit: 200 },
      { _id: 'a', tradeName: 'gold281220260915', date: '2026-12-28', time: '09:15', instrument: 'XAUUSD', direction: 'Buy', result: 'WIN', takeProfit: 200 }
    ], '2026-12-28');

    assert.equal(dayTrades.length, 2);
    assert.equal(dayTrades[0]._id, 'a');
    assert.equal(dayTrades[1]._id, 'b');
    assert.deepEqual(filterAndSortTradesForDate([], '2026-12-28'), []);
  });

  it('computes Win Rate card metrics and SVG donut segments accurately across all edge cases', () => {
    // 1. Standard 6W / 1L dataset
    const std = computeWinRateMetrics({ totalTrades: 7, winningTrades: 6, losingTrades: 1, breakEvenTrades: 0, winRate: 85.714 });
    assert.equal(std.total, 7);
    assert.equal(std.wins, 6);
    assert.equal(std.losses, 1);
    assert.equal(formatRatePercent(std.winRate), '85.7');
    assert.equal(formatRatePercent(std.winSharePct), '85.7');
    assert.equal(formatRatePercent(std.lossSharePct), '14.3');

    const segs = computeWinRateDonutSegments({
      wins: 6,
      losses: 1,
      total: 7,
      radius: 76,
      strokeWidth: 14,
      gapPx: 6,
      progress: 1
    });
    assert.equal(segs.length, 2);
    assert.equal(segs[0].key, 'win');
    assert.equal(segs[0].color, '#29DFAA');
    assert.equal(segs[1].key, 'loss');
    assert.equal(segs[1].color, '#FF6683');
    // Verify round-cap overhang + gap spacing leaves non-overlapping arc lengths inside circumference
    const circ = 2 * Math.PI * 76;
    assert.ok(segs[0].dashLength + segs[1].dashLength + 40 <= circ + 0.01);

    // 2. Zero trades edge case
    const zero = computeWinRateMetrics({ totalTrades: 0, winningTrades: 0, losingTrades: 0 });
    assert.equal(zero.total, 0);
    assert.equal(zero.winRate, 0);
    assert.equal(formatRatePercent(zero.winRate), '0');
    assert.deepEqual(computeWinRateDonutSegments({ wins: 0, losses: 0, total: 0 }), []);

    // 3. 100% Winning & 100% Losing trades edge cases
    const allWins = computeWinRateDonutSegments({ wins: 12, losses: 0, total: 12, radius: 76, strokeWidth: 14, progress: 1 });
    assert.equal(allWins.length, 1);
    assert.equal(allWins[0].isFullCircle, true);
    assert.equal(allWins[0].color, '#29DFAA');

    const allLosses = computeWinRateDonutSegments({ wins: 0, losses: 5, total: 5, radius: 76, strokeWidth: 14, progress: 1 });
    assert.equal(allLosses.length, 1);
    assert.equal(allLosses[0].isFullCircle, true);
    assert.equal(allLosses[0].color, '#FF6683');

    // 4. Break-even trades included in total denominator accurately
    const withBe = computeWinRateMetrics({ totalTrades: 10, winningTrades: 6, losingTrades: 1, breakEvenTrades: 3 });
    assert.equal(withBe.winRate, 60);
    assert.equal(withBe.winSharePct, 60);
    assert.equal(withBe.lossSharePct, 10);
    assert.equal(withBe.breakEvenSharePct, 30);

    // 5. Missing, NaN, Infinity, or negative inputs never produce NaN/Infinity/undefined
    const corrupt = computeWinRateMetrics({
      totalTrades: NaN,
      winningTrades: Infinity,
      losingTrades: -5,
      breakEvenTrades: undefined,
      winRate: NaN
    });
    assert.equal(corrupt.total, 0);
    assert.equal(corrupt.wins, 0);
    assert.equal(corrupt.losses, 0);
    assert.equal(corrupt.winRate, 0);
    assert.equal(formatRatePercent(Infinity), '0');
    assert.equal(formatRatePercent(NaN), '0');

    // 6. Large counts stay finite and clean
    const large = computeWinRateMetrics({ totalTrades: 100000, winningTrades: 64231, losingTrades: 35769 });
    assert.equal(large.total, 100000);
    assert.equal(large.winRate, 64.2);
  });

  it('computes Trades by Asset and Trade Direction distributions accurately across all edge cases', () => {
    // 1. Grouping >5 instruments into top 4 + Others with stable color tokens
    const dist = computeAssetDistribution({
      breakdowns: {
        instruments: [
          { instrument: 'EURUSD', count: 105 },
          { instrument: 'XAUUSD', count: 103 },
          { instrument: 'GBPUSD', count: 103 },
          { instrument: 'NAS100', count: 100 },
          { instrument: 'BTCUSD', count: 300 },
          { instrument: 'USDJPY', count: 289 }
        ]
      }
    });
    assert.equal(dist.total, 1000);
    assert.equal(dist.items.length, 5);
    assert.equal(dist.items[0].name, 'BTCUSD');
    assert.equal(dist.items[4].name, 'Others');
    assert.equal(dist.items[4].count, 203);
    assert.equal(dist.items[4].pct, 20.3);

    // Fixed tokens match spec CSS variables; extra tokens stay stable regardless of rank shift
    assert.equal(resolveAssetThemeTokens('EURUSD').colorVar, 'var(--dist-asset-eurusd)');
    assert.equal(resolveAssetThemeTokens('XAUUSD').colorVar, 'var(--dist-asset-xauusd)');
    assert.equal(resolveAssetThemeTokens('GBPUSD').colorVar, 'var(--dist-asset-gbpusd)');
    assert.equal(resolveAssetThemeTokens('NAS100').colorVar, 'var(--dist-asset-nas100)');
    assert.equal(resolveAssetThemeTokens('OTHERS').colorVar, 'var(--dist-asset-others)');
    assert.equal(resolveAssetThemeTokens('BTCUSD').colorVar, resolveAssetThemeTokens('BTCUSD').colorVar);

    // 2. Multi-segment circular donut geometry handles small segments, 100% single asset, and zero trades
    const arcs5 = computeMultiSegmentDonutArcs({ items: dist.items, total: dist.total, radius: 72, strokeWidth: 14, gapPx: 5, progress: 1 });
    assert.equal(arcs5.length, 5);
    assert.equal(arcs5.every((a) => !a.isFullCircle && a.dashLength > 0), true);

    const singleAsset = computeAssetDistribution({ trades: [{ instrument: 'XAUUSD', result: 'WIN' }] });
    assert.equal(singleAsset.total, 1);
    const singleArc = computeMultiSegmentDonutArcs({ items: singleAsset.items, total: singleAsset.total });
    assert.equal(singleArc.length, 1);
    assert.equal(singleArc[0].isFullCircle, true);

    const emptyAsset = computeAssetDistribution({ breakdowns: { instruments: [] }, trades: [] });
    assert.equal(emptyAsset.total, 0);
    assert.deepEqual(emptyAsset.items, []);
    assert.deepEqual(computeMultiSegmentDonutArcs({ items: [], total: 0 }), []);

    // 3. Trade Direction & Insight boundaries (>55% Buy, >55% Sell, 45%-55% Balanced, 100% Buy/Sell, 0 trades)
    const buyDom = computeDirectionDistribution({
      breakdowns: { directions: [{ direction: 'Buy', count: 625 }, { direction: 'Sell', count: 375 }] }
    });
    assert.equal(buyDom.total, 1000);
    assert.equal(buyDom.buyPct, 62.5);
    assert.equal(buyDom.sellPct, 37.5);
    assert.equal(buyDom.insight.label, 'Buy Dominant');

    const sellDom = computeDirectionDistribution({
      breakdowns: { directions: [{ direction: 'Buy', count: 40 }, { direction: 'Sell', count: 60 }] }
    });
    assert.equal(sellDom.insight.label, 'Sell Dominant');

    assert.equal(getDirectionInsight({ buyPct: 55, sellPct: 45, total: 100 }).label, 'Balanced Trading');
    assert.equal(getDirectionInsight({ buyPct: 45, sellPct: 55, total: 100 }).label, 'Balanced Trading');
    assert.equal(getDirectionInsight({ buyPct: 50, sellPct: 50, total: 2 }).label, 'Balanced Trading');
    assert.equal(getDirectionInsight({ buyPct: 0, sellPct: 0, total: 0 }), null);

    const fullBuy = computeDirectionDistribution({
      trades: [{ direction: 'Buy', result: 'WIN' }, { direction: 'Buy', result: 'LOSS' }]
    });
    assert.equal(fullBuy.total, 2);
    const fullBuyArc = computeMultiSegmentDonutArcs({ items: fullBuy.items, total: fullBuy.total });
    assert.equal(fullBuyArc.length, 1);
    assert.equal(fullBuyArc[0].isFullCircle, true);

    // 4. Tiny segment gap scaling + missing/NaN guards
    const tinyDist = computeAssetDistribution({
      breakdowns: {
        instruments: [
          { instrument: 'XAUUSD', count: 9980 },
          { instrument: 'EURUSD', count: 20 }
        ]
      }
    });
    const tinyArcs = computeMultiSegmentDonutArcs({ items: tinyDist.items, total: tinyDist.total, radius: 72, strokeWidth: 14, gapPx: 5, progress: 1 });
    assert.equal(tinyArcs.length, 2);
    assert.ok(tinyArcs[1].dashLength >= 1);

    assert.equal(formatDistCount(1000), '1,000');
    assert.equal(formatDistCount(NaN), '0');
    assert.equal(formatDistPercent(Infinity), '0');
    assert.equal(formatDistPercent(undefined), '0');

    // 5. Risk Per Trade bucket distribution (server buckets, client fallback, and zero trades)
    const serverRisk = computeRiskBucketDistribution({
      breakdowns: {
        riskBuckets: [
          { _id: '1.0 - 1.5 R', count: 18 },
          { _id: '1.5 - 2.5 R', count: 21 },
          { _id: '> 2.5 R', count: 1 }
        ]
      }
    });
    assert.deepEqual(
      serverRisk.map((b) => [b.label, b.pct, b.count]),
      [
        ['< 1.0 R', 0, 0],
        ['1.0 - 1.5 R', 45, 18],
        ['1.5 - 2.5 R', 52.5, 21],
        ['> 2.5 R', 2.5, 1]
      ]
    );

    const clientRisk = computeRiskBucketDistribution({
      trades: [
        { rr: 0.8 },
        { rr: 1.5 },
        { rResult: 2.2 },
        { rr: 3.1 }
      ]
    });
    assert.deepEqual(
      clientRisk.map((b) => b.pct),
      [25, 25, 25, 25]
    );

    const emptyRisk = computeRiskBucketDistribution({ breakdowns: { riskBuckets: [] }, trades: [] });
    assert.deepEqual(emptyRisk.map((b) => b.pct), [0, 0, 0, 0]);
  });

  it('computes all 7 Deep Analytics card models accurately without mutating source arrays', () => {
    const sampleBreakdowns = {
      setups: [
        { setup: 'C', count: 100, winRate: 0, totalProfit: -10000, avgProfit: -100, avgPips: -12 },
        { setup: 'A+', count: 300, winRate: 100, totalProfit: 68750, avgProfit: 229.17, avgPips: 34 },
        { setup: 'No Setup', count: 50, winRate: 0, totalProfit: -5000, avgProfit: -100, avgPips: -15 }
      ],
      sessions: [
        { session: 'London', count: 425, winRate: 82.4, totalProfit: 67575, avgProfit: 159, avgPips: 22 },
        { session: 'New York', count: 350, winRate: 42.9, totalProfit: 16100, avgProfit: 46, avgPips: 7 },
        { session: 'Asian', count: 100, winRate: 0, totalProfit: -10000, avgProfit: -100, avgPips: -10 }
      ],
      weekdays: [
        { weekday: 'Monday', count: 100, winRate: 60, totalProfit: 12400, avgProfit: 124, avgPips: 14 },
        { weekday: 'Wednesday', count: 217, winRate: 66.8, totalProfit: 24000, avgProfit: 110.6, avgPips: 19 },
        { weekday: 'Friday', count: 120, winRate: 45, totalProfit: -3200, avgProfit: -26.67, avgPips: -4 },
        { weekday: 'Sunday', count: 0, winRate: 0, totalProfit: 0, avgProfit: 0, avgPips: 0 }
      ],
      biases: [
        { bias: 'Bullish', count: 625, winRate: 70, totalProfit: 60000, avgProfit: 96 },
        { bias: 'Bearish', count: 350, winRate: 62, totalProfit: 22000, avgProfit: 62.86 },
        { bias: 'Neutral', count: 25, winRate: 40, totalProfit: -2000, avgProfit: -80 }
      ],
      emotions: [
        { emotion: 'Focused', count: 400, winRate: 80, totalProfit: 50000, avgProfit: 125 },
        { emotion: 'FOMO', count: 80, winRate: 15, totalProfit: -9000, avgProfit: -112.5 },
        { emotion: 'Bored', count: 20, winRate: 50, totalProfit: 400, avgProfit: 20 }
      ],
      mistakes: [
        { mistake: 'Early Entry', count: 120, winRate: 30, totalProfit: -5000, avgProfit: -41.67 },
        { mistake: 'FOMO', count: 75, winRate: 10, totalProfit: -7500, avgProfit: -100 }
      ],
      riskBuckets: [
        { _id: '< 1.0 R', count: 0 },
        { _id: '1.0 - 1.5 R', count: 450 },
        { _id: '1.5 - 2.5 R', count: 525 },
        { _id: '> 2.5 R', count: 25 }
      ]
    };

    const summary = computeDeepAnalyticsSummary({
      stats: { totalTrades: 1000, totalProfit: 80000 },
      breakdowns: sampleBreakdowns
    });
    assert.deepEqual(summary, { totalTrades: 1000, netProfit: 80000 });

    const setupBest = computeSetupQualityRows({ breakdowns: sampleBreakdowns, sortMode: 'profit' });
    assert.deepEqual(setupBest.map((s) => s.setup), ['A', 'D', 'C']);
    const setupAZ = computeSetupQualityRows({ breakdowns: sampleBreakdowns, sortMode: 'az' });
    assert.deepEqual(setupAZ.map((s) => s.setup), ['A', 'C', 'D']);
    assert.equal(sampleBreakdowns.setups[0].setup, 'C'); // Original untouched
    assert.equal(getSetupBadgeTone('A'), 'emerald');
    assert.equal(getSetupBadgeTone('D'), 'red');
    assert.equal(getSetupBadgeTone('A+'), 'emerald');
    assert.equal(getSetupBadgeTone('No Setup'), 'red');

    const sessions = computeSessionPerformanceRows({ breakdowns: sampleBreakdowns });
    assert.equal(sessions[0].session, 'London');
    assert.equal(Number(sessions[0].tradeSharePct.toFixed(1)), 48.6);
    assert.equal(sessions[0].totalProfit, 67575);

    const wdayChrono = computeWeekdayPerformance({ breakdowns: sampleBreakdowns, metricMode: 'netProfit', sortMode: 'day' });
    assert.deepEqual(wdayChrono.rows.map((w) => w.shortLabel), ['Mon', 'Wed', 'Fri']); // Excludes 0-trade Sunday
    assert.equal(wdayChrono.bestWeekdayKey, 'Wednesday');
    const wdayBestWR = computeWeekdayPerformance({ breakdowns: sampleBreakdowns, metricMode: 'winRate', sortMode: 'best' });
    assert.equal(wdayBestWR.rows[0].weekday, 'Wednesday');

    const bias = computeMarketBiasData({ breakdowns: sampleBreakdowns });
    assert.equal(bias.totalTrades, 1000);
    assert.equal(bias.distribution[0].sharePct, 62.5);
    assert.equal(bias.rows.find((b) => b.bias === 'Bearish').totalProfit, 22000);

    const emotionsBest = computeEmotionalStateRows({ breakdowns: sampleBreakdowns, sortMode: 'best' });
    assert.equal(emotionsBest[0].emotion, 'Focused');
    const emotionsWorst = computeEmotionalStateRows({ breakdowns: sampleBreakdowns, sortMode: 'worst' });
    assert.equal(emotionsWorst[0].emotion, 'FOMO');

    const mistakesCost = computeMistakeCostRows({ breakdowns: sampleBreakdowns, sortMode: 'cost' });
    assert.equal(mistakesCost[0].mistake, 'FOMO');
    assert.equal(mistakesCost[0].relativeCostPct, 100);
    assert.ok(Math.abs(mistakesCost[1].relativeCostPct - 66.666) < 1);
    const mistakesCount = computeMistakeCostRows({ breakdowns: sampleBreakdowns, sortMode: 'count' });
    assert.equal(mistakesCount[0].mistake, 'Early Entry');
    assert.equal(mistakesCount[0].relativeCountPct, 100);
    assert.equal(mistakesCount[1].mistake, 'FOMO');
    assert.equal(mistakesCount[1].relativeCountPct, 62.5);

    const risk = computeRiskPerTradeDistribution({ breakdowns: sampleBreakdowns });
    assert.equal(risk.eligibleTrades, 1000);
    assert.deepEqual(risk.categories.map((c) => [c.label, c.count, c.pct]), [
      ['Below 1.0 R', 0, 0],
      ['1.0–1.5 R', 450, 45],
      ['1.5–2.5 R', 525, 52.5],
      ['Above 2.5 R', 25, 2.5]
    ]);

    // Excludes PENDING / DRAFT trades strictly in client-side fallback aggregations
    const mixedTrades = [
      { date: '2026-11-02', setupRating: 'A+', session: 'London', bias: 'Bullish', emotion: 'Focused', mistakes: ['None'], result: 'WIN', rr: 2.0, takeProfit: 200, pips: 25 },
      { date: '2026-11-03', setupRating: 'A+', session: 'London', bias: 'Bullish', emotion: 'Fear', mistakes: ['FOMO'], result: 'LOSS', rr: 1.2, takeProfit: 100, pips: -12 },
      { date: '2026-11-04', setupRating: 'D', session: 'Asian', bias: 'Bearish', emotion: 'Revenge', mistakes: ['Overtrading'], result: 'PENDING', rr: 0.5, takeProfit: 500, pips: 50 },
      { date: '2026-11-05', setupRating: 'C', session: 'New York', bias: 'Neutral', emotion: 'Bored', mistakes: ['Late Entry'], journalStatus: 'draft', result: '', rr: 3.5, takeProfit: 300, pips: 30 }
    ];
    const fbSummary = computeDeepAnalyticsSummary({ trades: mixedTrades });
    assert.deepEqual(fbSummary, { totalTrades: 2, netProfit: 100 });
    const fbSetup = computeSetupQualityRows({ trades: mixedTrades, sortMode: 'profit' });
    assert.equal(fbSetup.length, 1);
    assert.equal(fbSetup[0].count, 2);
    assert.equal(fbSetup[0].winRate, 50);
    assert.equal(fbSetup[0].totalProfit, 100);
    const fbMistakes = computeMistakeCostRows({ trades: mixedTrades, sortMode: 'cost' });
    assert.deepEqual(fbMistakes.map((m) => m.mistake), ['FOMO']);
    const fbRisk = computeRiskPerTradeDistribution({ trades: mixedTrades });
    assert.equal(fbRisk.eligibleTrades, 2);
    assert.deepEqual(fbRisk.categories.map((c) => c.count), [0, 1, 1, 0]);
  });

  it('computes rolling review periods, date ranges, multi-weakness expansion, and highlight states consistently', () => {
    const todayStr = '2026-12-28';
    assert.deepEqual(computePeriodDateWindow('daily', todayStr), {
      startDate: '2026-12-28',
      endDate: '2026-12-28'
    });
    assert.deepEqual(computePeriodDateWindow('weekly', todayStr), {
      startDate: '2026-12-21',
      endDate: '2026-12-28'
    });
    assert.deepEqual(computePeriodDateWindow('monthly', todayStr), {
      startDate: '2026-11-28',
      endDate: '2026-12-28'
    });
    assert.deepEqual(computePeriodDateWindow('yearly', todayStr), {
      startDate: '2025-12-28',
      endDate: '2026-12-28'
    });

    assert.equal(formatReviewDateRange('2026-12-28', '2026-12-28', 'daily'), '28 Dec 2026');
    assert.equal(formatReviewDateRange('2026-12-21', '2026-12-28', 'weekly'), '21 Dec – 28 Dec 2026');
    assert.equal(formatReviewDateRange('2025-12-28', '2026-12-28', 'yearly'), '28 Dec 2025 – 28 Dec 2026');

    const sampleTrades = [
      { _id: '1', date: '2026-12-28', session: 'London', setupRating: 'A+', instrument: 'EURUSD', result: 'WIN', takeProfit: 500, rr: 2.5, rResult: 2.5, disciplineScore: 95, mistakes: ['None'], reasonEarlyExit: 'None' },
      { _id: '2', date: '2026-12-26', session: 'London', setupRating: 'A', instrument: 'GBPUSD', result: 'BE', takeProfit: 0, rResult: 0, disciplineScore: 90, mistakes: ['None'], reasonEarlyExit: 'None' },
      { _id: '3', date: '2026-12-22', session: 'Asian', setupRating: 'C', instrument: 'BTCUSD', result: 'LOSS', takeProfit: 200, rResult: -1, disciplineScore: 60, mistakes: ['FOMO'], reasonEarlyExit: 'Fear' },
      { _id: '4', date: '2026-12-10', session: 'New York', setupRating: 'D', instrument: 'XAUUSD', result: 'LOSS', takeProfit: 350, rResult: -1, disciplineScore: 55, mistakes: ['Revenge Trading'], reasonEarlyExit: 'None' },
      { _id: '5', date: '2026-12-28', session: 'London', setupRating: 'A+', instrument: 'EURUSD', result: 'PENDING', takeProfit: 900, rResult: 4 }
    ];

    // Daily excludes future/older trades AND fallback review ignores PENDING
    const dailyFiltered = filterTradesForReviewPeriod(sampleTrades, 'daily', todayStr);
    assert.equal(dailyFiltered.length, 2);

    const dailyReview = buildFallbackPeriodReview(sampleTrades, 'daily', todayStr);
    assert.equal(dailyReview.hasData, true);
    assert.equal(dailyReview.tradeCount, 1);
    assert.equal(dailyReview.wins, 1);
    assert.equal(dailyReview.losses, 0);
    assert.equal(dailyReview.hasLosses, false);
    assert.equal(dailyReview.totalProfitUSD, 500);
    assert.equal(dailyReview.bestTrade._id, '1');
    assert.equal(dailyReview.worstTrade, null);

    // Weekly includes 21 Dec..28 Dec -> 3 completed (WIN 500, BE 0, LOSS -200)
    const weeklyReview = buildFallbackPeriodReview(sampleTrades, 'weekly', todayStr);
    assert.equal(weeklyReview.tradeCount, 3);
    assert.equal(weeklyReview.wins, 1);
    assert.equal(weeklyReview.losses, 1);
    assert.equal(weeklyReview.be, 1);
    assert.equal(weeklyReview.totalProfitUSD, 300);
    assert.equal(weeklyReview.bestTrade._id, '1');
    assert.equal(weeklyReview.worstTrade._id, '3');

    // All-losses period never returns a LOSS as bestTrade
    const allLossReview = buildFallbackPeriodReview([sampleTrades[2], sampleTrades[3]], 'monthly', todayStr);
    assert.equal(allLossReview.tradeCount, 2);
    assert.equal(allLossReview.bestTrade, null);
    assert.equal(allLossReview.worstTrade._id, '4');

    // Zero-trade period returns hasData=false cleanly
    const emptyReview = buildFallbackPeriodReview(sampleTrades, 'daily', '2026-01-01');
    assert.equal(emptyReview.hasData, false);
    assert.equal(emptyReview.tradeCount, 0);

    // Multi-weakness expansion + 3-state resolution
    const fullMatrices = computeReviewMatrices(sampleTrades.slice(0, 4));
    assert.equal(fullMatrices.avoidance.allSessions.length, 2);
    assert.equal(fullMatrices.avoidance.allSessions[0].name, 'New York');
    assert.equal(fullMatrices.avoidance.allSessions[1].name, 'Asian');
    assert.equal(fullMatrices.avoidance.disciplineLeak.rankedMistakes.length, 2);

    assert.equal(
      resolveWeaknessCategoryState({ hasAudits: false, hasAvoid: false, allPositive: false }).status,
      'insufficient'
    );
    assert.equal(
      resolveWeaknessCategoryState({ hasAudits: true, hasAvoid: false, allPositive: false }).status,
      'insufficient'
    );
    assert.equal(
      resolveWeaknessCategoryState({ hasAudits: true, hasAvoid: false, allPositive: true }).status,
      'clear'
    );
    assert.equal(
      resolveWeaknessCategoryState({
        hasAudits: true,
        hasAvoid: true,
        primaryItem: fullMatrices.avoidance.session,
        allItems: fullMatrices.avoidance.allSessions
      }).items.length,
      2
    );
  });
});
