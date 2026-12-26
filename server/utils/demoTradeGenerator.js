const Trade = require('../models/Trade');
const {
  normalizeDirection,
  normalizeTradeResult,
  getEffectivePips,
  getEffectiveProfitUSD,
  isValidCalendarDate,
  buildBaseTradeIdentifier,
  isCanonicalTradeIdentifier,
  assignSequentialTradeIdentifiers
} = require('./tradeClassification');

const DEMO_TRADE_COUNT = 1000;

const EMOTIONAL_RISK_SET = new Set([
  'Fear',
  'Greed',
  'Impatient',
  'Revenge',
  'FOMO',
  'Frustrated',
  'Anxious',
  'Overconfident'
]);

const pad2 = (n) => String(n).padStart(2, '0');

const formatUtcDate = (utcDate) => (
  `${utcDate.getUTCFullYear()}-${pad2(utcDate.getUTCMonth() + 1)}-${pad2(utcDate.getUTCDate())}`
);

/**
 * Resolves Today's YYYY-MM-DD in server local calendar (or explicit YYYY-MM-DD reference)
 * and computes `n` active trading calendar dates going backwards.
 * Includes standard Mon-Fri sessions plus selective Saturday BTCUSD crypto sessions so
 * 250 trading days span ~12 calendar months with varied daily trade counts.
 */
function buildTradingDates(dayCount, referenceTodayStr = null) {
  let y;
  let m;
  let d;
  if (isValidCalendarDate(referenceTodayStr)) {
    [y, m, d] = referenceTodayStr.trim().split('-').map(Number);
  } else {
    const now = new Date();
    y = now.getFullYear();
    m = now.getMonth() + 1;
    d = now.getDate();
  }

  const cursor = new Date(Date.UTC(y, m - 1, d));
  const dates = [];
  let offset = 0;

  while (dates.length < dayCount && offset < dayCount * 3) {
    if (offset === 0) {
      dates.push(formatUtcDate(cursor));
    } else {
      const dow = cursor.getUTCDay(); // 0=Sun, 6=Sat
      const isWeekday = dow >= 1 && dow <= 5;
      // Include every 4th Saturday for Crypto weekend session diversity, skip ~1 weekday per 16 days for holidays
      const isSelectiveCryptoSat = dow === 6 && offset % 28 < 7;
      const isHolidaySkip = isWeekday && (offset % 19 === 0);
      if ((isWeekday && !isHolidaySkip) || isSelectiveCryptoSat) {
        dates.push(formatUtcDate(cursor));
      }
    }
    cursor.setUTCDate(cursor.getUTCDate() - 1);
    offset += 1;
  }

  return dates;
}

// 10-day, 40-trade repeating block:
// Exact totals per 40 trades: 22 WIN, 14 LOSS, 4 BE (55.0% WR, 35.0% Loss Rate, 10.0% BE)
// Exact day totals per 10 trading days: 7 Win Days, 2 Loss Days, 1 Break-Even Day ($0 net, 0 pips)
const SUPER_CYCLE_DAYS = [
  // Day 0 (Today on first cycle): 4 trades -> +$250, +41 pips -> WIN DAY (2W, 1L, 1BE)
  [
    { result: 'WIN', rr: 2.0, pips: 32, time: '08:30', session: 'London', setupRating: 'A+', entryType: 'Confirmation', confirmation: 'Yes', emotion: 'Calm', reasonEarlyExit: 'None', marketCondition: 'Trending', mistakes: ['None'], instrument: 'EURUSD', direction: 'Buy', bias: 'Bullish' },
    { result: 'WIN', rr: 1.5, pips: 27, time: '14:15', session: 'New York', setupRating: 'A', entryType: 'Breakout', confirmation: 'Yes', emotion: 'Confident', reasonEarlyExit: 'None', marketCondition: 'Volatile', mistakes: ['None'], instrument: 'XAUUSD', direction: 'Buy', bias: 'Bullish' },
    { result: 'LOSS', rr: 1.5, pips: -18, time: '15:40', session: 'New York', setupRating: 'C', entryType: 'Early Entry', confirmation: 'No', emotion: 'FOMO', reasonEarlyExit: 'None', marketCondition: 'Choppy', mistakes: ['Early Entry', 'FOMO'], instrument: 'GBPUSD', direction: 'Sell', bias: 'Bearish' },
    { result: 'BE', rr: 1.5, pips: 0, time: '16:20', session: 'London + New York', setupRating: 'B', entryType: 'Retest', confirmation: 'Partial', emotion: 'Hesitant', reasonEarlyExit: 'Moved SL', marketCondition: 'Ranging', mistakes: ['Moved SL'], instrument: 'NAS100', direction: 'Buy', bias: 'Bullish' }
  ],
  // Day 1: 4 trades -> +$650, +114 pips -> WIN DAY (3W, 1L, 0BE)
  [
    { result: 'WIN', rr: 3.0, pips: 60, time: '09:05', session: 'London', setupRating: 'A+', entryType: 'Liquidity Sweep', confirmation: 'Yes', emotion: 'Focused', reasonEarlyExit: 'None', marketCondition: 'Trending', mistakes: ['None'], instrument: 'NAS100', direction: 'Sell', bias: 'Bearish' },
    { result: 'LOSS', rr: 1.5, pips: -20, time: '11:10', session: 'London', setupRating: 'B', entryType: 'Breakout', confirmation: 'Partial', emotion: 'Impatient', reasonEarlyExit: 'None', marketCondition: 'Ranging', mistakes: ['Late Entry'], instrument: 'USDJPY', direction: 'Buy', bias: 'Bullish' },
    { result: 'WIN', rr: 2.0, pips: 32, time: '13:45', session: 'London + New York', setupRating: 'A+', entryType: 'Confirmation', confirmation: 'Yes', emotion: 'Calm', reasonEarlyExit: 'None', marketCondition: 'Trending', mistakes: ['None'], instrument: 'EURUSD', direction: 'Buy', bias: 'Bullish' },
    { result: 'WIN', rr: 2.5, pips: 42, time: '15:20', session: 'New York', setupRating: 'A', entryType: 'Retest', confirmation: 'Yes', emotion: 'Confident', reasonEarlyExit: 'None', marketCondition: 'Trending', mistakes: ['None'], instrument: 'XAUUSD', direction: 'Buy', bias: 'Bullish' }
  ],
  // Day 2: 3 trades -> -$50, -27 pips -> LOSS DAY (1W, 2L, 0BE)
  [
    { result: 'LOSS', rr: 1.5, pips: -22, time: '03:15', session: 'Asian', setupRating: 'D', entryType: 'Early Entry', confirmation: 'No', emotion: 'Impatient', reasonEarlyExit: 'None', marketCondition: 'Choppy', mistakes: ['Early Entry', 'Entered Without Setup'], instrument: 'USDJPY', direction: 'Sell', bias: 'Bullish' },
    { result: 'LOSS', rr: 2.0, pips: -25, time: '04:40', session: 'Asian', setupRating: 'No Setup', entryType: 'Other', confirmation: 'No', emotion: 'Revenge', reasonEarlyExit: 'None', marketCondition: 'Choppy', mistakes: ['Revenge Trading'], instrument: 'GBPUSD', direction: 'Buy', bias: 'Bearish' },
    { result: 'WIN', rr: 1.5, pips: 20, time: '09:30', session: 'London', setupRating: 'A', entryType: 'Confirmation', confirmation: 'Yes', emotion: 'Calm', reasonEarlyExit: 'None', marketCondition: 'Ranging', mistakes: ['None'], instrument: 'EURUSD', direction: 'Sell', bias: 'Bearish' }
  ],
  // Day 3: 5 trades -> +$400, +64 pips -> WIN DAY (3W, 2L, 0BE)
  [
    { result: 'WIN', rr: 2.0, pips: 36, time: '08:20', session: 'London', setupRating: 'A+', entryType: 'Liquidity Sweep', confirmation: 'Yes', emotion: 'Focused', reasonEarlyExit: 'None', marketCondition: 'Trending', mistakes: ['None'], instrument: 'EURUSD', direction: 'Buy', bias: 'Bullish' },
    { result: 'WIN', rr: 2.5, pips: 45, time: '10:05', session: 'London', setupRating: 'A+', entryType: 'Confirmation', confirmation: 'Yes', emotion: 'Calm', reasonEarlyExit: 'None', marketCondition: 'Trending', mistakes: ['None'], instrument: 'GBPUSD', direction: 'Buy', bias: 'Bullish' },
    { result: 'LOSS', rr: 1.5, pips: -19, time: '13:30', session: 'London + New York', setupRating: 'B', entryType: 'Breakout', confirmation: 'Partial', emotion: 'Anxious', reasonEarlyExit: 'Fear', marketCondition: 'Volatile', mistakes: ['Early Exit'], instrument: 'US30', direction: 'Sell', bias: 'Bearish' },
    { result: 'WIN', rr: 1.5, pips: 26, time: '14:50', session: 'New York', setupRating: 'A', entryType: 'Retest', confirmation: 'Yes', emotion: 'Confident', reasonEarlyExit: 'None', marketCondition: 'Trending', mistakes: ['None'], instrument: 'NIFTY50', direction: 'Buy', bias: 'Bullish' },
    { result: 'LOSS', rr: 1.5, pips: -24, time: '16:10', session: 'New York', setupRating: 'C', entryType: 'Early Entry', confirmation: 'No', emotion: 'FOMO', reasonEarlyExit: 'None', marketCondition: 'Choppy', mistakes: ['FOMO'], instrument: 'BTCUSD', direction: 'Buy', bias: 'Bullish' }
  ],
  // Day 4: 4 trades -> +$250, +39 pips -> WIN DAY (2W, 1L, 1BE)
  [
    { result: 'WIN', rr: 2.0, pips: 34, time: '08:45', session: 'London', setupRating: 'A+', entryType: 'Confirmation', confirmation: 'Yes', emotion: 'Calm', reasonEarlyExit: 'None', marketCondition: 'Trending', mistakes: ['None'], instrument: 'GBPUSD', direction: 'Sell', bias: 'Bearish' },
    { result: 'WIN', rr: 1.5, pips: 25, time: '11:30', session: 'London', setupRating: 'B+', entryType: 'Retest', confirmation: 'Yes', emotion: 'Focused', reasonEarlyExit: 'None', marketCondition: 'Trending', mistakes: ['None'], instrument: 'BANKNIFTY', direction: 'Buy', bias: 'Bullish' },
    { result: 'LOSS', rr: 1.5, pips: -20, time: '14:00', session: 'New York', setupRating: 'D', entryType: 'Other', confirmation: 'No', emotion: 'Overconfident', reasonEarlyExit: 'None', marketCondition: 'Volatile', mistakes: ['Oversized Lot'], instrument: 'XAUUSD', direction: 'Sell', bias: 'Bullish' },
    { result: 'BE', rr: 1.5, pips: 0, time: '15:35', session: 'New York', setupRating: 'B+', entryType: 'Breakout', confirmation: 'Yes', emotion: 'Hesitant', reasonEarlyExit: 'Moved SL', marketCondition: 'Ranging', mistakes: ['Moved SL'], instrument: 'EURUSD', direction: 'Buy', bias: 'Bullish' }
  ],
  // Day 5: 4 trades -> $0 net, 0 pips -> BREAK-EVEN DAY (1W +$200/+30p, 2L -$100/-15p each, 1BE $0/0p)
  [
    { result: 'WIN', rr: 2.0, pips: 30, time: '08:15', session: 'London', setupRating: 'A', entryType: 'Confirmation', confirmation: 'Yes', emotion: 'Calm', reasonEarlyExit: 'None', marketCondition: 'Trending', mistakes: ['None'], instrument: 'EURUSD', direction: 'Buy', bias: 'Bullish' },
    { result: 'LOSS', rr: 1.5, pips: -15, time: '10:30', session: 'London', setupRating: 'C', entryType: 'Early Entry', confirmation: 'No', emotion: 'Impatient', reasonEarlyExit: 'None', marketCondition: 'Ranging', mistakes: ['Early Entry'], instrument: 'USDJPY', direction: 'Sell', bias: 'Bearish' },
    { result: 'LOSS', rr: 1.5, pips: -15, time: '14:15', session: 'New York', setupRating: 'B', entryType: 'Breakout', confirmation: 'Partial', emotion: 'Fear', reasonEarlyExit: 'Fear', marketCondition: 'Choppy', mistakes: ['Early Exit'], instrument: 'XAUUSD', direction: 'Buy', bias: 'Bullish' },
    { result: 'BE', rr: 1.5, pips: 0, time: '15:45', session: 'New York', setupRating: 'B+', entryType: 'Retest', confirmation: 'Yes', emotion: 'Calm', reasonEarlyExit: 'Moved SL', marketCondition: 'Ranging', mistakes: ['None'], instrument: 'GBPUSD', direction: 'Sell', bias: 'Bearish' }
  ],
  // Day 6: 4 trades -> +$600, +98 pips -> WIN DAY (3W, 1L, 0BE)
  [
    { result: 'WIN', rr: 2.5, pips: 48, time: '08:50', session: 'London', setupRating: 'A+', entryType: 'Liquidity Sweep', confirmation: 'Yes', emotion: 'Focused', reasonEarlyExit: 'None', marketCondition: 'Trending', mistakes: ['None'], instrument: 'XAUUSD', direction: 'Buy', bias: 'Bullish' },
    { result: 'WIN', rr: 2.5, pips: 44, time: '10:40', session: 'London', setupRating: 'A+', entryType: 'Confirmation', confirmation: 'Yes', emotion: 'Calm', reasonEarlyExit: 'None', marketCondition: 'Trending', mistakes: ['None'], instrument: 'NAS100', direction: 'Buy', bias: 'Bullish' },
    { result: 'LOSS', rr: 2.0, pips: -22, time: '13:15', session: 'London + New York', setupRating: 'A', entryType: 'Retest', confirmation: 'Yes', emotion: 'Calm', reasonEarlyExit: 'None', marketCondition: 'Volatile', mistakes: ['None'], instrument: 'EURUSD', direction: 'Sell', bias: 'Bearish' },
    { result: 'WIN', rr: 2.0, pips: 28, time: '15:00', session: 'New York', setupRating: 'A', entryType: 'Breakout', confirmation: 'Yes', emotion: 'Confident', reasonEarlyExit: 'None', marketCondition: 'Trending', mistakes: ['None'], instrument: 'US30', direction: 'Buy', bias: 'Bullish' }
  ],
  // Day 7: 3 trades -> -$300, -68 pips -> LOSS DAY (0W, 3L, 0BE)
  [
    { result: 'LOSS', rr: 1.5, pips: -22, time: '02:30', session: 'Asian', setupRating: 'D', entryType: 'Early Entry', confirmation: 'No', emotion: 'Bored', reasonEarlyExit: 'None', marketCondition: 'Low Volatility', mistakes: ['Overtrading'], instrument: 'USDJPY', direction: 'Buy', bias: 'Neutral' },
    { result: 'LOSS', rr: 1.5, pips: -24, time: '04:10', session: 'Asian', setupRating: 'No Setup', entryType: 'Other', confirmation: 'No', emotion: 'Revenge', reasonEarlyExit: 'None', marketCondition: 'Choppy', mistakes: ['Revenge Trading', 'FOMO'], instrument: 'XAUUSD', direction: 'Sell', bias: 'Bullish' },
    { result: 'LOSS', rr: 2.0, pips: -22, time: '09:15', session: 'London', setupRating: 'C', entryType: 'Breakout', confirmation: 'No', emotion: 'Frustrated', reasonEarlyExit: 'None', marketCondition: 'Choppy', mistakes: ['Entered Without Setup'], instrument: 'GBPUSD', direction: 'Buy', bias: 'Bearish' }
  ],
  // Day 8: 5 trades -> +$750, +131 pips -> WIN DAY (4W, 1L, 0BE)
  [
    { result: 'WIN', rr: 2.0, pips: 35, time: '08:25', session: 'London', setupRating: 'A+', entryType: 'Confirmation', confirmation: 'Yes', emotion: 'Focused', reasonEarlyExit: 'None', marketCondition: 'Trending', mistakes: ['None'], instrument: 'EURUSD', direction: 'Sell', bias: 'Bearish' },
    { result: 'WIN', rr: 2.0, pips: 32, time: '09:50', session: 'London', setupRating: 'A', entryType: 'Retest', confirmation: 'Yes', emotion: 'Calm', reasonEarlyExit: 'None', marketCondition: 'Trending', mistakes: ['None'], instrument: 'GBPUSD', direction: 'Sell', bias: 'Bearish' },
    { result: 'WIN', rr: 2.5, pips: 52, time: '13:40', session: 'London + New York', setupRating: 'A+', entryType: 'Liquidity Sweep', confirmation: 'Yes', emotion: 'Confident', reasonEarlyExit: 'None', marketCondition: 'Trending', mistakes: ['None'], instrument: 'XAUUSD', direction: 'Sell', bias: 'Bearish' },
    { result: 'LOSS', rr: 2.0, pips: -18, time: '14:55', session: 'New York', setupRating: 'B', entryType: 'Breakout', confirmation: 'Partial', emotion: 'FOMO', reasonEarlyExit: 'None', marketCondition: 'Volatile', mistakes: ['Late Entry'], instrument: 'NAS100', direction: 'Buy', bias: 'Bullish' },
    { result: 'WIN', rr: 2.0, pips: 30, time: '16:05', session: 'New York', setupRating: 'A', entryType: 'Confirmation', confirmation: 'Yes', emotion: 'Calm', reasonEarlyExit: 'None', marketCondition: 'Trending', mistakes: ['None'], instrument: 'BTCUSD', direction: 'Buy', bias: 'Bullish' }
  ],
  // Day 9: 4 trades -> +$650, +115 pips -> WIN DAY (3W, 0L, 1BE)
  [
    { result: 'WIN', rr: 2.5, pips: 46, time: '08:10', session: 'London', setupRating: 'A+', entryType: 'Liquidity Sweep', confirmation: 'Yes', emotion: 'Calm', reasonEarlyExit: 'None', marketCondition: 'Trending', mistakes: ['None'], instrument: 'EURUSD', direction: 'Buy', bias: 'Bullish' },
    { result: 'WIN', rr: 2.0, pips: 35, time: '10:15', session: 'London', setupRating: 'A', entryType: 'Confirmation', confirmation: 'Yes', emotion: 'Focused', reasonEarlyExit: 'None', marketCondition: 'Trending', mistakes: ['None'], instrument: 'US30', direction: 'Buy', bias: 'Bullish' },
    { result: 'WIN', rr: 2.0, pips: 34, time: '14:20', session: 'New York', setupRating: 'A+', entryType: 'Retest', confirmation: 'Yes', emotion: 'Confident', reasonEarlyExit: 'None', marketCondition: 'Trending', mistakes: ['None'], instrument: 'GOLD', direction: 'Buy', bias: 'Bullish' },
    { result: 'BE', rr: 1.5, pips: 0, time: '15:50', session: 'New York', setupRating: 'B+', entryType: 'Breakout', confirmation: 'Yes', emotion: 'Calm', reasonEarlyExit: 'Moved SL', marketCondition: 'Ranging', mistakes: ['None'], instrument: 'NIFTY50', direction: 'Sell', bias: 'Bearish' }
  ]
];

const INSTRUMENT_ROTATION = [
  'EURUSD', 'XAUUSD', 'GBPUSD', 'NAS100', 'USDJPY', 'US30', 'BTCUSD', 'NIFTY50', 'BANKNIFTY', 'GOLD'
];

const LEVELS_BY_INSTRUMENT = {
  EURUSD: ['Previous Day Low Sweep', '1.0850 Demand Zone', 'London Open FVG', '1.0920 Supply Block'],
  XAUUSD: ['Daily Resistance 2640', 'Asian High Sweep', 'H4 Order Block', '2615 Psychological Level'],
  GBPUSD: ['Tokyo High Sweep', '1.2740 Order Block', 'London Equilibrium', '1.2680 Support'],
  NAS100: ['Opening Range High', 'H4 Fair Value Gap', '20,450 Liquidity Pool', 'NY VWAP Retest'],
  USDJPY: ['152.00 Psychological Level', 'Daily Pivot Support', '151.40 Breaker Block', 'Tokyo Open High'],
  US30: ['42,100 Supply Zone', 'NY Opening Range', 'H1 Demand Block', 'Previous Week High'],
  BTCUSD: ['Weekend Range High', 'Daily FVG Fill', '92,500 Support', 'Perp Liquidation Sweep'],
  NIFTY50: ['Day High Breakout', '24,350 Demand Zone', 'ORB 15m Retest', 'VWAP Support'],
  BANKNIFTY: ['52,000 Round Number', 'Opening Drive Pullback', 'PDH Liquidity Sweep', 'H1 Support'],
  GOLD: ['COMEX Open Breakout', 'Daily Value Area High', '2630 Midline Retest', 'London Fix Sweep']
};

/**
 * Generates `count` deterministic, mathematically verifiable institutional sample trades (default 1,000).
 * For count = 1,000 (250 days): 550 WIN, 350 LOSS, 100 BE; 175 Win Days, 50 Loss Days, 25 BE Days.
 */
function generateDemoTrades(count = DEMO_TRADE_COUNT, referenceTodayStr = null) {
  const safeCount = Math.max(1, Math.min(5000, Math.floor(Number(count) || DEMO_TRADE_COUNT)));
  const maxDaysNeeded = Math.ceil(safeCount / 3) + 10;
  const tradingDates = buildTradingDates(maxDaysNeeded, referenceTodayStr);

  const trades = [];
  let dayIdx = 0;

  while (trades.length < safeCount) {
    const cycleDayIdx = dayIdx % SUPER_CYCLE_DAYS.length;
    const templates = SUPER_CYCLE_DAYS[cycleDayIdx];
    const dateStr = tradingDates[dayIdx] || tradingDates[tradingDates.length - 1];
    const superCycleNum = Math.floor(dayIdx / SUPER_CYCLE_DAYS.length);

    for (let slot = 0; slot < templates.length && trades.length < safeCount; slot += 1) {
      const tpl = templates[slot];
      const idx = trades.length;
      const rotateInstrument = superCycleNum > 0
        ? INSTRUMENT_ROTATION[(idx + superCycleNum) % INSTRUMENT_ROTATION.length]
        : tpl.instrument;
      const levelList = LEVELS_BY_INSTRUMENT[rotateInstrument] || LEVELS_BY_INSTRUMENT.EURUSD;
      const levelTraded = levelList[(idx + slot) % levelList.length];

      const tradeName = buildBaseTradeIdentifier(rotateInstrument, dateStr, tpl.time);
      const takeProfitUSD = tpl.result === 'WIN'
        ? Math.round(tpl.rr * 100)
        : (tpl.result === 'LOSS' ? -100 : 0);

      trades.push({
        tradeName,
        date: dateStr,
        time: tpl.time,
        instrument: rotateInstrument,
        levelTraded,
        session: tpl.session,
        direction: tpl.direction,
        bias: tpl.bias,
        result: tpl.result,
        rr: tpl.rr,
        pips: tpl.pips,
        takeProfit: takeProfitUSD,
        takeProfitUSD,
        setupRating: tpl.setupRating,
        entryType: tpl.entryType,
        confirmation: tpl.confirmation,
        emotion: tpl.emotion,
        reasonEarlyExit: tpl.reasonEarlyExit,
        marketCondition: tpl.marketCondition,
        isPropTrade: true,
        mistakes: [...tpl.mistakes],
        notes: `Demo audit execution #${idx + 1}: ${tpl.entryType} off ${levelTraded} (${tpl.result}).`,
        clientRequestId: `demo_seed_v1_${String(idx + 1).padStart(4, '0')}`
      });
    }

    dayIdx += 1;
  }

  return assignSequentialTradeIdentifiers(trades);
}

/**
 * Applies the exact canonical TradeSchema pre-validate + pre-save derivations
 * so bulk `Trade.insertMany` matches `trade.save()` invariants in one fast database write.
 */
function buildTradeDocumentsForInsert(userId, rawTrades) {
  const now = new Date();
  return rawTrades.map((raw) => {
    const direction = normalizeDirection(raw.direction) || (raw.bias === 'Bearish' ? 'Sell' : 'Buy');
    const result = normalizeTradeResult(raw);
    const setupRating = raw.setupRating || 'No Setup';
    const emotion = raw.emotion || 'Calm';
    const confirmation = raw.confirmation || 'No';
    const mistakes = Array.isArray(raw.mistakes) && raw.mistakes.length > 0 ? raw.mistakes : ['None'];
    const reasonEarlyExit = raw.reasonEarlyExit || 'None';

    const winFlag = result === 'WIN' ? 1 : 0;
    const lossFlag = result === 'LOSS' ? 1 : 0;
    const earlyExitFlag = reasonEarlyExit && reasonEarlyExit !== 'None' ? 1 : 0;
    const emotionalTradeFlag = EMOTIONAL_RISK_SET.has(emotion) ? 1 : 0;

    let rResult = 0;
    let pips = 0;
    let signedProfit = 0;

    if (result === 'WIN') {
      const rrNum = Number(raw.rr || 0);
      rResult = Number((rrNum >= 0 ? rrNum : Math.abs(rrNum)).toFixed(4));
      pips = getEffectivePips({ ...raw, result });
      signedProfit = getEffectiveProfitUSD({ ...raw, result, rResult, pips });
    } else if (result === 'LOSS') {
      rResult = -1;
      pips = getEffectivePips({ ...raw, result });
      signedProfit = getEffectiveProfitUSD({ ...raw, result, rResult, pips });
    }

    const setupScore = ['A+', 'A', 'B+', 'B'].includes(setupRating) ? 25 : 0;
    const confirmationScore = confirmation === 'Yes' ? 25 : confirmation === 'Partial' ? 12.5 : 0;
    const emotionalScore = emotionalTradeFlag === 0 ? 25 : 0;
    const mistakeScore = mistakes.length === 0 || mistakes.includes('None') ? 25 : 0;
    const disciplineScore = Math.min(100, setupScore + confirmationScore + emotionalScore + mistakeScore);

    let tradeGrade = 'Needs Improvement';
    if (disciplineScore >= 90) tradeGrade = 'Elite';
    else if (disciplineScore >= 75) tradeGrade = 'Good';
    else if (disciplineScore >= 60) tradeGrade = 'Average';

    const images = Array.isArray(raw.images) ? raw.images.filter(Boolean).slice(0, 3) : [];
    const primaryImg = images[0] || '';

    return {
      userId,
      tradeName: raw.tradeName,
      date: raw.date,
      time: raw.time || '00:00',
      instrument: raw.instrument || 'EURUSD',
      levelTraded: raw.levelTraded || 'Support',
      session: raw.session || 'London',
      direction,
      bias: raw.bias || 'Bullish',
      result,
      rr: Number(raw.rr || 1.5),
      rResult,
      pips,
      takeProfit: signedProfit,
      takeProfitUSD: signedProfit,
      setupRating,
      entryType: raw.entryType || 'Confirmation',
      confirmation,
      emotion,
      reasonEarlyExit,
      marketCondition: raw.marketCondition || 'Trending',
      isPropTrade: raw.isPropTrade !== false,
      mistakes,
      notes: raw.notes || '',
      images,
      screenshotUrl: primaryImg,
      imageUrl: primaryImg,
      disciplineScore,
      tradeGrade,
      winFlag,
      lossFlag,
      earlyExitFlag,
      emotionalTradeFlag,
      journalStatus: 'completed',
      isFromMT5: false,
      clientRequestId: raw.clientRequestId,
      createdAt: now,
      updatedAt: now
    };
  });
}

const inFlightSeedByUser = new Map();

/**
 * Idempotently guarantees that the given user (`@protrader`) holds the complete
 * 1,000-trade sample dataset with Today represented. Safe for startup & demoLogin.
 */
async function ensureDemoAccount1000Trades(userId, count = DEMO_TRADE_COUNT) {
  if (!userId) return [];
  const key = String(userId);
  if (inFlightSeedByUser.has(key)) {
    return inFlightSeedByUser.get(key);
  }

  const run = (async () => {
    const todayStr = buildTradingDates(1)[0];
    const [existingCount, todayV1] = await Promise.all([
      Trade.countDocuments({ userId }),
      Trade.findOne({
        userId,
        date: todayStr,
        clientRequestId: 'demo_seed_v1_0001'
      }).select('_id tradeName instrument date time').lean()
    ]);

    if (
      existingCount === count &&
      todayV1 &&
      isCanonicalTradeIdentifier(todayV1.tradeName, todayV1.instrument, todayV1.date, todayV1.time)
    ) {
      return null; // Already up to date with full 1,000-trade dataset
    }

    await Trade.deleteMany({ userId });
    const rawTrades = generateDemoTrades(count, todayStr);
    const docs = buildTradeDocumentsForInsert(userId, rawTrades);
    const inserted = await Trade.insertMany(docs, { ordered: true });
    return inserted;
  })();

  inFlightSeedByUser.set(key, run);
  try {
    return await run;
  } finally {
    inFlightSeedByUser.delete(key);
  }
}

module.exports = {
  DEMO_TRADE_COUNT,
  buildTradingDates,
  generateDemoTrades,
  buildTradeDocumentsForInsert,
  ensureDemoAccount1000Trades
};
