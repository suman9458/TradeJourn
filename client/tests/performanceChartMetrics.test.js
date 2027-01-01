import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computePriorYearsCarryForward,
  buildDailyPerformanceSeries,
  buildWeeklyPerformanceSeries,
  buildMonthlyPerformanceSeries,
  buildYearlyPerformanceSeries,
  resolveActivePerformancePointIndex
} from '../src/utils/performanceChartMetrics.js';

const SAMPLE_BREAKDOWNS_2027 = {
  availableYears: ['2026', '2027'],
  yearly: [
    { _id: '2026', count: 3, wins: 2, losses: 1, totalPips: 245, totalR: 2.5, totalProfitUSD: 245 }
  ],
  monthly: [
    { _id: '2026-12', count: 3, wins: 2, losses: 1, totalPips: 245, totalR: 2.5, totalProfitUSD: 245 }
  ],
  daily: []
};

test('carries forward 2026 ending balance (+$245) into 2027 across Monthly, Daily, Weekly, and Yearly', () => {
  const prior2027 = computePriorYearsCarryForward({
    breakdowns: SAMPLE_BREAKDOWNS_2027,
    selectedYear: '2027'
  });
  assert.equal(prior2027.profitUSD, 245);
  assert.equal(prior2027.pips, 245);
  assert.equal(prior2027.tradesCount, 3);

  const prior2026 = computePriorYearsCarryForward({
    breakdowns: SAMPLE_BREAKDOWNS_2027,
    selectedYear: '2026'
  });
  assert.equal(prior2026.profitUSD, 0);
  assert.equal(prior2026.tradesCount, 0);

  // Monthly 2027: all 12 months start at +$245 instead of resetting to 0
  const monthly2027 = buildMonthlyPerformanceSeries({
    breakdowns: SAMPLE_BREAKDOWNS_2027,
    selectedYear: '2027'
  });
  assert.equal(monthly2027.length, 12);
  assert.equal(monthly2027[0].profitUSD, 245);
  assert.equal(monthly2027[0].periodProfitUSD, 0);
  assert.equal(monthly2027[0].carriedForward, true);
  assert.equal(monthly2027[11].profitUSD, 245);

  // Monthly 2026: Jan-Nov stay 0, Dec rises to +$245
  const monthly2026 = buildMonthlyPerformanceSeries({
    breakdowns: SAMPLE_BREAKDOWNS_2027,
    selectedYear: '2026'
  });
  assert.equal(monthly2026[0].profitUSD, 0);
  assert.equal(monthly2026[10].profitUSD, 0);
  assert.equal(monthly2026[11].profitUSD, 245);
  assert.equal(monthly2026[11].periodProfitUSD, 245);
  assert.equal(monthly2026[11].tradesCount, 3);

  // Daily 2027 (no 2027 trades yet): Mon-Sun preserve +$245 carried balance
  const daily2027 = buildDailyPerformanceSeries({
    effectiveBreakdowns: SAMPLE_BREAKDOWNS_2027,
    breakdowns: SAMPLE_BREAKDOWNS_2027,
    selectedYear: '2027'
  });
  assert.equal(daily2027.length, 7);
  assert.ok(daily2027.every((d) => d.profitUSD === 245 && d.pips === 245 && d.carriedForward));

  // Weekly 2027 (no 2027 trades yet): W1-W5 preserve +$245 carried balance
  const weekly2027 = buildWeeklyPerformanceSeries({
    effectiveBreakdowns: SAMPLE_BREAKDOWNS_2027,
    breakdowns: SAMPLE_BREAKDOWNS_2027,
    selectedYear: '2027'
  });
  assert.equal(weekly2027.length, 5);
  assert.ok(weekly2027.every((w) => w.profitUSD === 245 && w.pips === 245 && w.carriedForward));

  // Yearly: 2026 = +$245, 2027 carries forward +$245 (never drops to 0)
  const yearly = buildYearlyPerformanceSeries({
    breakdowns: SAMPLE_BREAKDOWNS_2027,
    availableYears: ['2027', '2026']
  });
  assert.deepEqual(
    yearly.map((y) => ({ year: y.year, balance: y.profitUSD, period: y.periodProfitUSD })),
    [
      { year: '2026', balance: 245, period: 245 },
      { year: '2027', balance: 245, period: 0 }
    ]
  );
});

test('accumulates new 2027 trades smoothly on top of carried 2026 balance and keeps ISO week Jan 1 sorted first', () => {
  const mixedBreakdowns = {
    availableYears: ['2026', '2027'],
    yearly: [
      { _id: '2026', count: 3, wins: 2, losses: 1, totalPips: 245, totalR: 2.5, totalProfitUSD: 245 },
      { _id: '2027', count: 2, wins: 1, losses: 1, totalPips: 35, totalR: 0.4, totalProfitUSD: 55 }
    ],
    monthly: [
      { _id: '2026-12', count: 3, wins: 2, losses: 1, totalPips: 245, totalR: 2.5, totalProfitUSD: 245 },
      { _id: '2027-01', count: 2, wins: 1, losses: 1, totalPips: 35, totalR: 0.4, totalProfitUSD: 55 }
    ],
    daily: [
      // 2027-01-01 is ISO Week 53 of 2026; 2027-01-05 is ISO Week 1 of 2027
      { _id: '2027-01-01', count: 1, wins: 1, losses: 0, pips: 80, rTotal: 1.0, profitUSD: 100 },
      { _id: '2027-01-05', count: 1, wins: 0, losses: 1, pips: -45, rTotal: -0.6, profitUSD: -45 }
    ]
  };

  const daily = buildDailyPerformanceSeries({
    effectiveBreakdowns: mixedBreakdowns,
    breakdowns: mixedBreakdowns,
    selectedYear: '2027'
  });
  assert.deepEqual(
    daily.map((d) => ({ date: d.date, balance: d.profitUSD, period: d.periodProfitUSD })),
    [
      { date: '2027-01-01', balance: 345, period: 100 },
      { date: '2027-01-05', balance: 300, period: -45 }
    ]
  );

  // Weekly must put 2027-01-01 (Week 53) chronologically BEFORE 2027-01-05 (Week 1)
  const weekly = buildWeeklyPerformanceSeries({
    effectiveBreakdowns: mixedBreakdowns,
    breakdowns: mixedBreakdowns,
    selectedYear: '2027'
  });
  assert.deepEqual(
    weekly.map((w) => ({ id: w.id, balance: w.profitUSD, period: w.periodProfitUSD })),
    [
      { id: '2026-W53', balance: 345, period: 100 },
      { id: '2027-W01', balance: 300, period: -45 }
    ]
  );

  const monthly = buildMonthlyPerformanceSeries({
    breakdowns: mixedBreakdowns,
    selectedYear: '2027'
  });
  assert.equal(monthly[0].profitUSD, 300);
  assert.equal(monthly[0].periodProfitUSD, 55);
  assert.equal(monthly[11].profitUSD, 300);

  const yearly = buildYearlyPerformanceSeries({
    breakdowns: mixedBreakdowns,
    availableYears: ['2026', '2027']
  });
  assert.deepEqual(
    yearly.map((y) => y.profitUSD),
    [245, 300]
  );
});

test('falls back to completed trades when breakdowns is null and preserves pre-window cumulative sums when slicing >14 days', () => {
  const trades = [];
  // 2026 prior balance: +$200 (PENDING ignored)
  trades.push({ date: '2026-12-10', result: 'WIN', takeProfit: 200, pips: 40, rr: 2 });
  trades.push({ date: '2026-12-11', result: 'PENDING', takeProfit: 999, pips: 99, rr: 5 });
  // 16 distinct trading days in Jan 2027 of +$10 each -> total +$160 in 2027, +$360 overall
  for (let d = 1; d <= 16; d++) {
    const dayStr = String(d).padStart(2, '0');
    trades.push({ date: `2027-01-${dayStr}`, result: 'WIN', takeProfit: 10, pips: 5, rr: 1 });
  }

  const daily = buildDailyPerformanceSeries({
    effectiveBreakdowns: null,
    breakdowns: null,
    allTrades: trades,
    selectedYear: '2027'
  });
  assert.equal(daily.length, 14);
  // First shown day is Jan 3: prior 200 + Jan1 (10) + Jan2 (10) + Jan3 (10) = 230
  assert.equal(daily[0].date, '2027-01-03');
  assert.equal(daily[0].profitUSD, 230);
  // Last shown day is Jan 16: 200 + 160 = 360
  assert.equal(daily[13].date, '2027-01-16');
  assert.equal(daily[13].profitUSD, 360);
});

test('anchors live pulsing dot on current calendar month in empty current year instead of December', () => {
  const monthly2027Empty = buildMonthlyPerformanceSeries({
    breakdowns: SAMPLE_BREAKDOWNS_2027,
    selectedYear: '2027'
  });

  // On 2027-01-01 with no 2027 trades yet, anchor to index 0 (Jan), not 11 (Dec)
  assert.equal(
    resolveActivePerformancePointIndex(monthly2027Empty, {
      performancePeriod: 'monthly',
      selectedYear: '2027',
      todayStr: '2027-01-01'
    }),
    0
  );

  // In 2026 where Dec has trades, anchor to Dec (11)
  const monthly2026 = buildMonthlyPerformanceSeries({
    breakdowns: SAMPLE_BREAKDOWNS_2027,
    selectedYear: '2026'
  });
  assert.equal(
    resolveActivePerformancePointIndex(monthly2026, {
      performancePeriod: 'monthly',
      selectedYear: '2026',
      todayStr: '2027-01-01'
    }),
    11
  );
});
