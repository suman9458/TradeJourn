import {
  normalizeTradeResult,
  normalizeSetupRating,
  isCompletedTrade,
  getTradeProfitUSD,
  getTradePips,
  getTradeR,
  isWinningTrade
} from './tradeClassification.js';

const SETUP_GRADE_ORDER = ['A', 'B', 'C', 'D', 'Unassigned'];
const WEEKDAY_ORDER = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const WEEKDAY_SHORT = {
  Monday: 'Mon',
  Tuesday: 'Tue',
  Wednesday: 'Wed',
  Thursday: 'Thu',
  Friday: 'Fri',
  Saturday: 'Sat',
  Sunday: 'Sun'
};
const JS_DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const toSafeNum = (val, fallback = 0) => {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
};

export const clampPercent = (val) => {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, n));
};

export const formatPercentLabel = (val) => {
  const safe = clampPercent(val);
  return Number.isInteger(Number(safe.toFixed(1)))
    ? String(Math.round(safe))
    : safe.toFixed(1);
};

export const getSetupBadgeTone = (rating) => {
  const upper = normalizeSetupRating(rating, '').toUpperCase();
  if (upper === 'A') return 'emerald';
  if (upper === 'B') return 'blue';
  if (upper === 'C') return 'orange';
  if (upper === 'D' || String(rating || '').trim().toUpperCase() === 'UNASSIGNED') return 'red';
  return 'neutral';
};

export const getMarketBiasTone = (bias) => {
  const lower = String(bias || '').trim().toLowerCase();
  if (lower === 'bullish') return 'bullish';
  if (lower === 'bearish') return 'bearish';
  return 'neutral';
};

const normalizeServerStatRow = (row, labelField, defaultLabel) => {
  const count = Math.max(0, Math.round(toSafeNum(row?.count)));
  const safeCount = Math.max(1, count);
  const totalR = toSafeNum(row?.totalR);
  const hasTotalProfit = row?.totalProfit !== undefined && row?.totalProfit !== null && Number.isFinite(Number(row.totalProfit));
  const totalProfit = hasTotalProfit ? Number(row.totalProfit) : totalR * 100;
  const hasAvgProfit = row?.avgProfit !== undefined && row?.avgProfit !== null && Number.isFinite(Number(row.avgProfit));
  const avgProfit = hasAvgProfit ? Number(row.avgProfit) : (count > 0 ? totalProfit / safeCount : 0);
  const hasAvgPips = row?.avgPips !== undefined && row?.avgPips !== null && Number.isFinite(Number(row.avgPips));
  const hasTotalPips = row?.totalPips !== undefined && row?.totalPips !== null && Number.isFinite(Number(row.totalPips));
  const avgPips = hasAvgPips
    ? Math.round(Number(row.avgPips))
    : (hasTotalPips && count > 0 ? Math.round(Number(row.totalPips) / safeCount) : null);
  const hasAvgR = row?.avgR !== undefined && row?.avgR !== null && Number.isFinite(Number(row.avgR));
  const avgR = hasAvgR
    ? Number(row.avgR)
    : (count > 0 && row?.totalR !== undefined && row?.totalR !== null ? totalR / safeCount : null);

  return {
    [labelField]: row?.[labelField] ? String(row[labelField]) : defaultLabel,
    count,
    winRate: clampPercent(toSafeNum(row?.winRate)),
    avgPips,
    avgProfit,
    totalProfit,
    avgR,
    totalR
  };
};

const aggregateTradesByField = (trades, labelField, extractor, defaultLabel) => {
  const safeTrades = Array.isArray(trades) ? trades.filter((t) => t && isCompletedTrade(t)) : [];
  if (safeTrades.length === 0) return [];

  const map = new Map();
  for (const t of safeTrades) {
    const rawKey = extractor(t);
    const label = rawKey && String(rawKey).trim() ? String(rawKey).trim() : defaultLabel;
    if (!map.has(label)) {
      map.set(label, { label, count: 0, wins: 0, totalPips: 0, totalProfit: 0, totalR: 0 });
    }
    const acc = map.get(label);
    acc.count += 1;
    if (isWinningTrade(t)) acc.wins += 1;
    acc.totalPips += getTradePips(t);
    acc.totalProfit += getTradeProfitUSD(t);
    acc.totalR += getTradeR(t);
  }

  return Array.from(map.values()).map((entry) => ({
    [labelField]: entry.label,
    count: entry.count,
    winRate: entry.count > 0 ? clampPercent((entry.wins / entry.count) * 100) : 0,
    avgPips: entry.count > 0 ? Math.round(entry.totalPips / entry.count) : 0,
    avgProfit: entry.count > 0 ? entry.totalProfit / entry.count : 0,
    totalProfit: entry.totalProfit,
    avgR: entry.count > 0 ? entry.totalR / entry.count : 0,
    totalR: entry.totalR
  }));
};

/**
 * Computes top-level Deep Analytics summary (total trades & net P&L) without double-counting.
 */
export function computeDeepAnalyticsSummary({ stats = null, breakdowns = null, trades = [] } = {}) {
  if (stats && stats.totalTrades !== undefined && stats.totalProfit !== undefined) {
    return {
      totalTrades: Math.max(0, Math.round(toSafeNum(stats.totalTrades))),
      netProfit: toSafeNum(stats.totalProfit)
    };
  }

  const sessionRows = Array.isArray(breakdowns?.sessions) ? breakdowns.sessions : null;
  if (sessionRows && sessionRows.length > 0) {
    return {
      totalTrades: sessionRows.reduce((sum, s) => sum + Math.max(0, Math.round(toSafeNum(s?.count))), 0),
      netProfit: sessionRows.reduce((sum, s) => sum + toSafeNum(s?.totalProfit), 0)
    };
  }

  const setupRows = Array.isArray(breakdowns?.setups) ? breakdowns.setups : null;
  if (setupRows && setupRows.length > 0) {
    return {
      totalTrades: setupRows.reduce((sum, s) => sum + Math.max(0, Math.round(toSafeNum(s?.count))), 0),
      netProfit: setupRows.reduce((sum, s) => sum + toSafeNum(s?.totalProfit), 0)
    };
  }

  const safeTrades = Array.isArray(trades) ? trades.filter((t) => t && isCompletedTrade(t)) : [];
  return {
    totalTrades: safeTrades.length,
    netProfit: safeTrades.reduce((sum, t) => sum + getTradeProfitUSD(t), 0)
  };
}

/**
 * Setup Quality & Expectancy rows sorted by Best P&L or Grade Hierarchy (A-Z).
 */
export function computeSetupQualityRows({ breakdowns = null, trades = [], sortMode = 'profit' } = {}) {
  const hasServer = Boolean(breakdowns && Array.isArray(breakdowns.setups));
  let rawRows;
  if (hasServer) {
    const mergedMap = new Map();
    for (const row of breakdowns.setups.filter(Boolean)) {
      const norm = normalizeServerStatRow(row, 'setup', 'Unassigned');
      if (norm.count <= 0) continue;
      const key = normalizeSetupRating(norm.setup, 'Unassigned') || 'Unassigned';
      const existing = mergedMap.get(key);
      if (!existing) {
        mergedMap.set(key, {
          ...norm,
          setup: key,
          _wins: (norm.winRate / 100) * norm.count,
          _pipsSum: (norm.avgPips || 0) * norm.count,
          _hasPips: norm.avgPips !== null
        });
      } else {
        existing.count += norm.count;
        existing._wins += (norm.winRate / 100) * norm.count;
        existing.totalProfit += norm.totalProfit;
        existing.totalR += norm.totalR;
        if (norm.avgPips !== null) {
          existing._pipsSum += norm.avgPips * norm.count;
          existing._hasPips = true;
        }
      }
    }
    rawRows = Array.from(mergedMap.values()).map((entry) => ({
      setup: entry.setup,
      count: entry.count,
      winRate: entry.count > 0 ? clampPercent((entry._wins / entry.count) * 100) : 0,
      avgPips: entry._hasPips && entry.count > 0 ? Math.round(entry._pipsSum / entry.count) : null,
      avgProfit: entry.count > 0 ? entry.totalProfit / entry.count : 0,
      totalProfit: entry.totalProfit,
      avgR: entry.count > 0 ? entry.totalR / entry.count : null,
      totalR: entry.totalR
    }));
  } else {
    rawRows = aggregateTradesByField(
      trades,
      'setup',
      (t) => normalizeSetupRating(t.setupRating, 'Unassigned'),
      'Unassigned'
    );
  }

  const rows = rawRows.filter((r) => r.count > 0);
  if (sortMode === 'az') {
    return [...rows].sort((a, b) => {
      const idxA = SETUP_GRADE_ORDER.indexOf(a.setup);
      const idxB = SETUP_GRADE_ORDER.indexOf(b.setup);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.setup.localeCompare(b.setup, undefined, { sensitivity: 'base' });
    });
  }

  return [...rows].sort((a, b) => {
    if (b.totalProfit !== a.totalProfit) return b.totalProfit - a.totalProfit;
    if (b.winRate !== a.winRate) return b.winRate - a.winRate;
    return b.count - a.count;
  });
}

/**
 * Session Liquidity & Performance rows with exact trade share and win rate metrics.
 */
export function computeSessionPerformanceRows({ breakdowns = null, trades = [] } = {}) {
  const hasServer = Boolean(breakdowns && Array.isArray(breakdowns.sessions));
  const rawRows = hasServer
    ? breakdowns.sessions.filter(Boolean).map((row) => normalizeServerStatRow(row, 'session', 'Other'))
    : aggregateTradesByField(trades, 'session', (t) => t.session, 'Other');

  const activeRows = rawRows.filter((r) => r.count > 0);
  const totalEligibleTrades = activeRows.reduce((sum, r) => sum + r.count, 0);

  return [...activeRows]
    .map((r) => ({
      ...r,
      tradeSharePct: totalEligibleTrades > 0 ? clampPercent((r.count / totalEligibleTrades) * 100) : 0
    }))
    .sort((a, b) => {
      if (b.winRate !== a.winRate) return b.winRate - a.winRate;
      if (b.totalProfit !== a.totalProfit) return b.totalProfit - a.totalProfit;
      return b.count - a.count;
    });
}

/**
 * Weekday Performance data containing only days with actual recorded trades.
 */
export function computeWeekdayPerformance({
  breakdowns = null,
  trades = [],
  metricMode = 'netProfit',
  sortMode = 'day'
} = {}) {
  const hasServer = Boolean(breakdowns && Array.isArray(breakdowns.weekdays));
  let baseRows = [];

  if (hasServer) {
    baseRows = breakdowns.weekdays
      .filter((w) => w && w.weekday && toSafeNum(w.count) > 0)
      .map((w) => {
        const name = String(w.weekday);
        const count = Math.round(toSafeNum(w.count));
        const orderIdx = WEEKDAY_ORDER.indexOf(name);
        return {
          weekday: name,
          shortLabel: WEEKDAY_SHORT[name] || name.slice(0, 3),
          order: orderIdx !== -1 ? orderIdx : 99,
          count,
          winRate: clampPercent(toSafeNum(w.winRate)),
          avgPips: Math.round(toSafeNum(w.avgPips)),
          avgProfit: w.avgProfit !== undefined && w.avgProfit !== null
            ? Number(w.avgProfit)
            : (count > 0 ? toSafeNum(w.totalProfit) / count : 0),
          totalProfit: toSafeNum(w.totalProfit)
        };
      });
  } else {
    const safeTrades = Array.isArray(trades) ? trades.filter((t) => t && isCompletedTrade(t)) : [];
    const map = new Map();
    for (const t of safeTrades) {
      if (!t.date) continue;
      const parts = String(t.date).slice(0, 10).split('-');
      if (parts.length !== 3) continue;
      const [y, m, d] = parts.map(Number);
      if (!y || !m || !d) continue;
      const dateObj = new Date(y, m - 1, d);
      if (Number.isNaN(dateObj.getTime())) continue;
      const dayName = JS_DAY_NAMES[dateObj.getDay()];
      if (!map.has(dayName)) {
        const orderIdx = WEEKDAY_ORDER.indexOf(dayName);
        map.set(dayName, {
          weekday: dayName,
          shortLabel: WEEKDAY_SHORT[dayName] || dayName.slice(0, 3),
          order: orderIdx !== -1 ? orderIdx : 99,
          count: 0,
          wins: 0,
          totalPips: 0,
          totalProfit: 0
        });
      }
      const acc = map.get(dayName);
      acc.count += 1;
      if (normalizeTradeResult(t) === 'WIN') acc.wins += 1;
      acc.totalPips += getTradePips(t);
      acc.totalProfit += getTradeProfitUSD(t);
    }

    baseRows = Array.from(map.values())
      .filter((r) => r.count > 0)
      .map((r) => ({
        weekday: r.weekday,
        shortLabel: r.shortLabel,
        order: r.order,
        count: r.count,
        winRate: r.count > 0 ? clampPercent((r.wins / r.count) * 100) : 0,
        avgPips: r.count > 0 ? Math.round(r.totalPips / r.count) : 0,
        avgProfit: r.count > 0 ? r.totalProfit / r.count : 0,
        totalProfit: r.totalProfit
      }));
  }

  if (baseRows.length === 0) {
    return { rows: [], bestWeekdayKey: null };
  }

  const bestRow = [...baseRows].sort((a, b) => {
    if (metricMode === 'winRate') {
      if (b.winRate !== a.winRate) return b.winRate - a.winRate;
      return b.totalProfit - a.totalProfit;
    }
    if (b.totalProfit !== a.totalProfit) return b.totalProfit - a.totalProfit;
    return b.winRate - a.winRate;
  })[0];

  const sortedRows = sortMode === 'best'
    ? [...baseRows].sort((a, b) => {
        if (metricMode === 'winRate') {
          if (b.winRate !== a.winRate) return b.winRate - a.winRate;
          if (b.totalProfit !== a.totalProfit) return b.totalProfit - a.totalProfit;
          return a.order - b.order;
        }
        if (b.totalProfit !== a.totalProfit) return b.totalProfit - a.totalProfit;
        if (b.winRate !== a.winRate) return b.winRate - a.winRate;
        return a.order - b.order;
      })
    : [...baseRows].sort((a, b) => a.order - b.order);

  return {
    rows: sortedRows,
    bestWeekdayKey: bestRow ? bestRow.weekday : null
  };
}

/**
 * Market Bias Execution distribution and table rows.
 */
export function computeMarketBiasData({ breakdowns = null, trades = [] } = {}) {
  const hasServer = Boolean(breakdowns && Array.isArray(breakdowns.biases));
  const rawRows = hasServer
    ? breakdowns.biases.filter(Boolean).map((row) => normalizeServerStatRow(row, 'bias', 'Neutral'))
    : aggregateTradesByField(trades, 'bias', (t) => t.bias, 'Neutral');

  const activeRows = rawRows.filter((r) => r.count > 0);
  const totalTrades = activeRows.reduce((sum, r) => sum + r.count, 0);

  const BIAS_ORDER = ['Bullish', 'Bearish', 'Neutral'];
  const rows = [...activeRows]
    .map((r) => ({
      ...r,
      tone: getMarketBiasTone(r.bias),
      sharePct: totalTrades > 0 ? clampPercent((r.count / totalTrades) * 100) : 0
    }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return b.totalProfit - a.totalProfit;
    });

  const distribution = [...rows].sort((a, b) => {
    const idxA = BIAS_ORDER.indexOf(a.bias);
    const idxB = BIAS_ORDER.indexOf(b.bias);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return b.count - a.count;
  });

  return {
    totalTrades,
    rows,
    distribution
  };
}

/**
 * Trader Emotional State rows supporting Best (highest net profit) or Worst (lowest net profit).
 */
export function computeEmotionalStateRows({ breakdowns = null, trades = [], sortMode = 'best' } = {}) {
  const hasServer = Boolean(breakdowns && Array.isArray(breakdowns.emotions));
  const rawRows = hasServer
    ? breakdowns.emotions.filter(Boolean).map((row) => normalizeServerStatRow(row, 'emotion', 'Calm'))
    : aggregateTradesByField(trades, 'emotion', (t) => t.emotion, 'Calm');

  const activeRows = rawRows.filter((r) => r.count > 0);
  return [...activeRows].sort((a, b) => {
    if (sortMode === 'worst') {
      if (a.totalProfit !== b.totalProfit) return a.totalProfit - b.totalProfit;
      if (a.winRate !== b.winRate) return a.winRate - b.winRate;
      return b.count - a.count;
    }
    if (b.totalProfit !== a.totalProfit) return b.totalProfit - a.totalProfit;
    if (b.winRate !== a.winRate) return b.winRate - a.winRate;
    return b.count - a.count;
  });
}

/**
 * Capital Drain / Cost of Mistakes rows sorted by financial loss ('cost') or occurrence ('count').
 */
export function computeMistakeCostRows({ breakdowns = null, trades = [], sortMode = 'cost' } = {}) {
  const hasServer = Boolean(breakdowns && Array.isArray(breakdowns.mistakes));
  let rawRows = [];

  if (hasServer) {
    rawRows = breakdowns.mistakes
      .filter((m) => m && m.mistake && m.mistake !== 'None')
      .map((row) => normalizeServerStatRow(row, 'mistake', 'Unspecified'));
  } else {
    const safeTrades = Array.isArray(trades) ? trades.filter((t) => t && isCompletedTrade(t)) : [];
    const map = new Map();
    for (const t of safeTrades) {
      const list = Array.isArray(t.mistakes) ? t.mistakes : (t.mistakes ? [t.mistakes] : []);
      for (const rawM of list) {
        if (!rawM || rawM === 'None') continue;
        const m = String(rawM).trim();
        if (!m) continue;
        if (!map.has(m)) {
          map.set(m, { mistake: m, count: 0, wins: 0, totalPips: 0, totalProfit: 0, totalR: 0 });
        }
        const acc = map.get(m);
        acc.count += 1;
        if (isWinningTrade(t)) acc.wins += 1;
        acc.totalPips += getTradePips(t);
        acc.totalProfit += getTradeProfitUSD(t);
        acc.totalR += getTradeR(t);
      }
    }
    rawRows = Array.from(map.values()).map((entry) => ({
      mistake: entry.mistake,
      count: entry.count,
      winRate: entry.count > 0 ? clampPercent((entry.wins / entry.count) * 100) : 0,
      avgPips: entry.count > 0 ? Math.round(entry.totalPips / entry.count) : 0,
      avgProfit: entry.count > 0 ? entry.totalProfit / entry.count : 0,
      totalProfit: entry.totalProfit,
      avgR: entry.count > 0 ? entry.totalR / entry.count : 0,
      totalR: entry.totalR
    }));
  }

  const activeRows = rawRows.filter((r) => r.count > 0);
  if (activeRows.length === 0) return [];

  const maxLossMagnitude = activeRows.reduce((maxVal, r) => {
    const mag = r.totalProfit < 0 ? Math.abs(r.totalProfit) : 0;
    return mag > maxVal ? mag : maxVal;
  }, 0);
  const maxCount = activeRows.reduce((maxVal, r) => (r.count > maxVal ? r.count : maxVal), 0);

  const enriched = activeRows.map((r) => {
    const lossMagnitude = r.totalProfit < 0 ? Math.abs(r.totalProfit) : 0;
    return {
      ...r,
      lossMagnitude,
      relativeCostPct: maxLossMagnitude > 0 ? clampPercent((lossMagnitude / maxLossMagnitude) * 100) : 0,
      relativeCountPct: maxCount > 0 ? clampPercent((r.count / maxCount) * 100) : 0
    };
  });

  if (sortMode === 'count') {
    return [...enriched].sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.mistake.localeCompare(b.mistake, undefined, { sensitivity: 'base' });
    });
  }

  return [...enriched].sort((a, b) => {
    if (a.totalProfit !== b.totalProfit) return a.totalProfit - b.totalProfit;
    return b.count - a.count;
  });
}

const RISK_BUCKET_META = [
  { key: '< 1.0 R', label: 'Below 1.0 R', tone: 'slate' },
  { key: '1.0 - 1.5 R', label: '1.0–1.5 R', tone: 'blue' },
  { key: '1.5 - 2.5 R', label: '1.5–2.5 R', tone: 'emerald' },
  { key: '> 2.5 R', label: 'Above 2.5 R', tone: 'purple' }
];

/**
 * Computes Risk Per Trade bucket counts & percentages while keeping exact underlying integer counts.
 */
export function computeRiskPerTradeDistribution({ breakdowns = null, trades = [] } = {}) {
  const counts = {
    '< 1.0 R': 0,
    '1.0 - 1.5 R': 0,
    '1.5 - 2.5 R': 0,
    '> 2.5 R': 0
  };

  if (Array.isArray(breakdowns?.riskBuckets)) {
    for (const bucket of breakdowns.riskBuckets) {
      const id = bucket?._id;
      if (id && Object.prototype.hasOwnProperty.call(counts, id)) {
        counts[id] = Math.max(0, Math.round(toSafeNum(bucket.count)));
      }
    }
  } else {
    const safeTrades = Array.isArray(trades) ? trades.filter(Boolean) : [];
    for (const t of safeTrades) {
      const hasResultField = t.result !== undefined && t.result !== null && String(t.result).trim() !== '';
      if (hasResultField && !isCompletedTrade(t)) continue;
      if (!hasResultField && ['pending', 'draft'].includes(String(t.journalStatus || '').trim().toLowerCase())) continue;

      const numRR = Number(t.rr);
      const numRResult = Number(t.rResult);
      const rr = (Number.isFinite(numRR) && numRR !== 0)
        ? numRR
        : (Number.isFinite(numRResult) && numRResult !== 0 ? Math.abs(numRResult) : Math.abs(getTradeR(t)));
      if (!Number.isFinite(rr) || rr < 1.0) counts['< 1.0 R'] += 1;
      else if (rr <= 1.5) counts['1.0 - 1.5 R'] += 1;
      else if (rr <= 2.5) counts['1.5 - 2.5 R'] += 1;
      else counts['> 2.5 R'] += 1;
    }
  }

  const eligibleTrades = Object.values(counts).reduce((sum, c) => sum + c, 0);
  const categories = RISK_BUCKET_META.map((meta) => {
    const count = counts[meta.key] || 0;
    const rawPct = eligibleTrades > 0 ? (count / eligibleTrades) * 100 : 0;
    return {
      key: meta.key,
      label: meta.label,
      tone: meta.tone,
      count,
      pct: Number(rawPct.toFixed(1)),
      exactPct: rawPct
    };
  });

  return {
    eligibleTrades,
    categories
  };
}
