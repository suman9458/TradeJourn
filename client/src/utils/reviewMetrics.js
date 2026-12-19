/**
 * Pure quantitative performance, strength-edge, and avoidance-risk calculations
 * shared by Performance Reviews and unit tests.
 */

export const normalizeTradeResult = (trade) => {
  if (!trade) return 'BE';
  const raw = String(trade.result || '').trim().toUpperCase();
  if (raw === 'WIN') return 'WIN';
  if (raw === 'LOSS') return 'LOSS';
  if (raw === 'BE' || raw === 'BREAKEVEN') return 'BE';

  const tp = Number(trade.takeProfit ?? trade.takeProfitUSD ?? 0);
  if (!Number.isNaN(tp) && tp > 0) return 'WIN';
  if (!Number.isNaN(tp) && tp < 0) return 'LOSS';
  return 'BE';
};

export const getTradeProfitUSD = (trade) => {
  if (!trade) return 0;
  const result = normalizeTradeResult(trade);

  let rawTp =
    trade.takeProfit !== undefined && trade.takeProfit !== null && trade.takeProfit !== ''
      ? trade.takeProfit
      : trade.takeProfitUSD !== undefined && trade.takeProfitUSD !== null && trade.takeProfitUSD !== ''
        ? trade.takeProfitUSD
        : null;

  if ((rawTp === null || Number(rawTp) === 0) && typeof localStorage !== 'undefined') {
    try {
      const overrides = JSON.parse(localStorage.getItem('tradejourn_tp_overrides') || '{}');
      if (trade._id && overrides[trade._id] !== undefined) {
        rawTp = overrides[trade._id];
      }
    } catch {
      // Ignore storage read errors
    }
  }

  if (rawTp !== null && rawTp !== undefined && rawTp !== '') {
    const tp = Number(rawTp);
    if (!Number.isNaN(tp) && tp !== 0) {
      if (result === 'WIN') return Math.abs(tp);
      if (result === 'LOSS') return -Math.abs(tp);
      if (result === 'BE') return 0;
      return tp;
    }
  }

  const pips = Number(trade.pips || 0);
  if (!Number.isNaN(pips) && pips !== 0) {
    if (result === 'LOSS') return -Math.abs(pips);
    if (result === 'WIN') return Math.abs(pips);
    if (result === 'BE') return 0;
    return pips;
  }

  const rFallback = getTradeR(trade);
  return Math.round(rFallback * 100);
};

export const getTradeR = (trade) => {
  if (!trade) return 0;
  const result = normalizeTradeResult(trade);
  if (result === 'BE') return 0;

  if (
    trade.rResult !== undefined &&
    trade.rResult !== null &&
    trade.rResult !== '' &&
    !Number.isNaN(Number(trade.rResult))
  ) {
    const r = Number(trade.rResult);
    if (result === 'LOSS') return -Math.abs(r);
    if (result === 'WIN') return Math.abs(r);
    return r;
  }

  const rr = Number(trade.rr);
  const absRR = !Number.isNaN(rr) && rr > 0 ? rr : 1;
  if (result === 'WIN') return absRR;
  if (result === 'LOSS') return -1;
  return 0;
};

export const getTradeDisciplineScore = (trade) => {
  if (!trade || trade.disciplineScore === undefined || trade.disciplineScore === null || trade.disciplineScore === '') {
    return 100;
  }
  const num = Number(trade.disciplineScore);
  return Number.isNaN(num) ? 100 : num;
};

export const isEarlyExitTrade = (trade) => {
  if (!trade) return false;
  return trade.earlyExitFlag === 1 || (Boolean(trade.reasonEarlyExit) && trade.reasonEarlyExit !== 'None');
};

export const isMistakeFreeTrade = (trade) => {
  if (!trade || !Array.isArray(trade.mistakes) || trade.mistakes.length === 0) return true;
  const realMistakes = trade.mistakes.filter(m => m && m !== 'None');
  return realMistakes.length === 0;
};

/**
 * Aggregates trades into quantitative performance buckets (Session, Day, Setup, Instrument)
 * with profit factor, win/loss rates, expectancy ($), and avg R-multiple.
 */
export const buildBucketStats = (tradesList = [], getKeyFn) => {
  const map = {};
  for (const trade of tradesList) {
    const key = getKeyFn(trade);
    if (!key) continue;

    if (!map[key]) {
      map[key] = {
        name: key,
        count: 0,
        profit: 0,
        rSum: 0,
        grossProfit: 0,
        grossLoss: 0,
        wins: 0,
        losses: 0,
        be: 0
      };
    }

    const bucket = map[key];
    const profit = getTradeProfitUSD(trade);
    const result = normalizeTradeResult(trade);

    bucket.count += 1;
    bucket.profit += profit;
    bucket.rSum += getTradeR(trade);

    if (profit > 0) bucket.grossProfit += profit;
    else if (profit < 0) bucket.grossLoss += Math.abs(profit);

    if (result === 'WIN') bucket.wins += 1;
    else if (result === 'LOSS') bucket.losses += 1;
    else bucket.be += 1;
  }

  return Object.values(map).map((b) => ({
    ...b,
    winRate: b.count > 0 ? (b.wins / b.count) * 100 : 0,
    lossRate: b.count > 0 ? (b.losses / b.count) * 100 : 0,
    avgProfit: b.count > 0 ? b.profit / b.count : 0,
    avgR: b.count > 0 ? b.rSum / b.count : 0,
    profitFactor: b.grossLoss > 0 ? b.grossProfit / b.grossLoss : (b.grossProfit > 0 ? Infinity : 0)
  }));
};

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const getTradeWeekday = (trade) => {
  if (!trade?.date) return '';
  const dateOnly = String(trade.date).trim().slice(0, 10);
  const parts = dateOnly.split('-');
  if (parts.length !== 3) return '';
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  return Number.isNaN(d.getDay()) ? '' : WEEKDAY_NAMES[d.getDay()];
};

export const getTradeSessionKey = (trade) => {
  const raw = (trade?.session && trade.session.trim()) || 'Unassigned';
  return raw.replace(/\s+session$/i, '').trim() || 'Unassigned';
};

export const getTradeInstrumentKey = (trade) => {
  return (trade?.instrument && String(trade.instrument).trim().toUpperCase()) || '';
};

/**
 * Negative expectancy bucket: genuinely net losing or losing more often than winning without positive edge.
 * Profitable buckets (net profit > 0) are never flagged as "to avoid".
 */
export const isDraggingBucket = (bucket) =>
  Boolean(bucket && bucket.count > 0 && (bucket.profit < 0 || (bucket.losses > bucket.wins && bucket.profit <= 0)));

/**
 * Positive expectancy bucket: strictly net profitable (profit > 0).
 */
export const isWinningBucket = (bucket) => Boolean(bucket && bucket.count > 0 && bucket.profit > 0);

const sortWorstFirst = (a, b) =>
  a.profit - b.profit || b.lossRate - a.lossRate || b.count - a.count;

const sortBestFirst = (a, b) =>
  b.profit - a.profit || b.winRate - a.winRate || b.avgR - a.avgR || b.count - a.count;

export const formatProfitFactor = (pf) => {
  if (pf === Infinity) return '∞';
  if (!Number.isFinite(pf) || pf <= 0) return '0.00';
  return pf.toFixed(2);
};

/**
 * Computes complete Avoidance (negative capital drains) and Winning Strengths (positive edges + habits)
 * across the audited trade set.
 */
export const computeReviewMatrices = (allTradesList = []) => {
  const trades = Array.isArray(allTradesList) ? allTradesList : [];
  const totalCount = trades.length;

  const sessionBuckets = buildBucketStats(trades, getTradeSessionKey);
  const dayBuckets = buildBucketStats(trades, getTradeWeekday);
  const setupBuckets = buildBucketStats(trades, (t) => (t?.setupRating && t.setupRating.trim()) || 'Unrated');
  const instrumentBuckets = buildBucketStats(trades, getTradeInstrumentKey);

  const pickAvoidAndStrength = (buckets, sortAvoid = sortWorstFirst) => {
    const dragging = buckets.filter(isDraggingBucket).sort(sortAvoid);
    const winning = buckets.filter(isWinningBucket).sort(sortBestFirst);
    return {
      hasAvoid: dragging.length > 0,
      avoid: dragging[0] || null,
      hasStrength: winning.length > 0,
      best: winning[0] || null
    };
  };

  // Prefer flagging lower-tier setups when setup losses are tied cleanly
  const sortSetupAvoid = (a, b) => {
    if ((a.profit < 0) !== (b.profit < 0)) return a.profit < 0 ? -1 : 1;
    if (a.profit !== b.profit) return a.profit - b.profit;
    const aHigh = a.name === 'A+' || a.name === 'A';
    const bHigh = b.name === 'A+' || b.name === 'A';
    if (aHigh !== bHigh) return aHigh ? 1 : -1;
    return b.lossRate - a.lossRate || b.count - a.count;
  };

  const session = pickAvoidAndStrength(sessionBuckets);
  const day = pickAvoidAndStrength(dayBuckets);
  const setup = pickAvoidAndStrength(setupBuckets, sortSetupAvoid);
  const instrument = pickAvoidAndStrength(instrumentBuckets);

  // Portfolio-wide quantitative edge & execution discipline
  let grossProfit = 0;
  let grossLoss = 0;
  let winTradeCount = 0;
  let lossTradeCount = 0;
  let profitWinCount = 0;
  let profitLossCount = 0;
  let totalR = 0;
  let disciplineSum = 0;
  let mistakeFreeCount = 0;
  let planHoldCount = 0;

  for (const t of trades) {
    const profit = getTradeProfitUSD(t);
    const result = normalizeTradeResult(t);
    if (profit > 0) {
      grossProfit += profit;
      profitWinCount += 1;
    } else if (profit < 0) {
      grossLoss += Math.abs(profit);
      profitLossCount += 1;
    }

    if (result === 'WIN') winTradeCount += 1;
    else if (result === 'LOSS') lossTradeCount += 1;

    totalR += getTradeR(t);
    disciplineSum += getTradeDisciplineScore(t);
    if (isMistakeFreeTrade(t)) mistakeFreeCount += 1;
    if (!isEarlyExitTrade(t)) planHoldCount += 1;
  }

  const netProfit = grossProfit - grossLoss;
  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : (grossProfit > 0 ? Infinity : 0);
  const avgWin = profitWinCount > 0 ? grossProfit / profitWinCount : 0;
  const avgLoss = profitLossCount > 0 ? grossLoss / profitLossCount : 0;
  const payoffRatio = avgLoss > 0 ? avgWin / avgLoss : (avgWin > 0 ? Infinity : 0);
  const expectancyUSD = totalCount > 0 ? netProfit / totalCount : 0;
  const avgR = totalCount > 0 ? totalR / totalCount : 0;
  const winRate = totalCount > 0 ? (winTradeCount / totalCount) * 100 : 0;

  const avgDiscipline = totalCount > 0 ? Math.round(disciplineSum / totalCount) : 0;
  const mistakeFreePct = totalCount > 0 ? (mistakeFreeCount / totalCount) * 100 : 0;
  const planHoldPct = totalCount > 0 ? (planHoldCount / totalCount) * 100 : 0;

  return {
    totalCount,
    hasAudits: totalCount > 0,
    avoidance: {
      session: session.avoid,
      hasSessionToAvoid: session.hasAvoid,
      allSessionsPositive: sessionBuckets.length > 0 && sessionBuckets.every(b => b.profit > 0),
      day: day.avoid,
      hasDayToAvoid: day.hasAvoid,
      allDaysPositive: dayBuckets.length > 0 && dayBuckets.every(b => b.profit > 0),
      setup: setup.avoid,
      hasSetupToAvoid: setup.hasAvoid,
      allSetupsPositive: setupBuckets.length > 0 && setupBuckets.every(b => b.profit > 0),
      hasAnyRisk: session.hasAvoid || day.hasAvoid || setup.hasAvoid
    },
    strengths: {
      session: session.best,
      hasBestSession: session.hasStrength,
      day: day.best,
      hasBestDay: day.hasStrength,
      setup: setup.best,
      hasBestSetup: setup.hasStrength,
      instrument: instrument.best,
      hasBestInstrument: instrument.hasStrength,
      edge: {
        grossProfit,
        grossLoss,
        netProfit,
        profitFactor,
        payoffRatio,
        expectancyUSD,
        avgR,
        winRate,
        hasPositiveEdge: netProfit > 0 || payoffRatio >= 1.25 || winRate >= 50
      },
      habits: {
        avgDiscipline,
        mistakeFreePct,
        planHoldPct,
        mistakeFreeCount,
        planHoldCount,
        hasStrongHabits: totalCount > 0 && (avgDiscipline >= 75 || mistakeFreePct >= 75 || planHoldPct >= 75)
      }
    }
  };
};
