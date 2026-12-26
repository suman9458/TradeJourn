import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getTradeProfitUSD,
  getTradeR,
  formatProfitFactor,
  computeReviewMatrices
} from '../src/utils/reviewMetrics.js';
import {
  getLocalTodayDateString,
  getLocalCurrentTimeString,
  filterInstrumentSymbols,
  buildBaseTradeIdentifier,
  isCanonicalTradeIdentifier,
  hasNonCanonicalTradeIdentifiers,
  compareTradesChronologicalAsc,
  compareTradesChronologicalDesc
} from '../src/utils/tradeClassification.js';
import { createSmoothPathD } from '../src/utils/smoothPath.js';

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
    assert.equal(res.strengths.setup.name, 'A+');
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
});
