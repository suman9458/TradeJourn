import { isCompletedTrade, getTradeDisplaySide } from './tradeClassification.js';

const FIXED_ASSET_STYLE_MAP = {
  EURUSD: {
    colorVar: 'var(--dist-asset-eurusd)',
    tintVar: 'var(--dist-tint-eurusd)'
  },
  XAUUSD: {
    colorVar: 'var(--dist-asset-xauusd)',
    tintVar: 'var(--dist-tint-xauusd)'
  },
  GBPUSD: {
    colorVar: 'var(--dist-asset-gbpusd)',
    tintVar: 'var(--dist-tint-gbpusd)'
  },
  NAS100: {
    colorVar: 'var(--dist-asset-nas100)',
    tintVar: 'var(--dist-tint-nas100)'
  },
  OTHERS: {
    colorVar: 'var(--dist-asset-others)',
    tintVar: 'var(--dist-tint-others)'
  }
};

const KNOWN_EXTRA_SLOTS = {
  USDJPY: 0,
  BTCUSD: 1,
  US30: 2,
  GBPJPY: 3,
  ETHUSD: 4,
  AUDUSD: 5,
  SPX500: 6,
  USDCAD: 7,
  NZDUSD: 0,
  USDCHF: 2,
  XAGUSD: 4,
  GER40: 6,
  SOLUSD: 1
};

const EXTRA_SLOT_COUNT = 8;

const toSafeCount = (val) => {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num);
};

export const formatDistPercent = (pct) => {
  const num = Number(pct);
  if (!Number.isFinite(num) || num <= 0) return '0';
  const clamped = Math.min(100, num);
  const rounded = Number(clamped.toFixed(1));
  if (!Number.isFinite(rounded) || rounded <= 0) return '0';
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
};

export const formatDistCount = (count) => {
  const safe = toSafeCount(count);
  return safe.toLocaleString('en-US');
};

function hashSymbolToSlot(symbol) {
  const str = String(symbol || '').toUpperCase();
  if (Object.prototype.hasOwnProperty.call(KNOWN_EXTRA_SLOTS, str)) {
    return KNOWN_EXTRA_SLOTS[str];
  }
  let hash = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash) % EXTRA_SLOT_COUNT;
}

/**
 * Resolves deterministic theme-aware CSS variables for an asset symbol so
 * colors remain identical across filter switches and page reloads.
 */
export function resolveAssetThemeTokens(rawName, usedExtraSlots = null) {
  const cleanName = String(rawName || '').trim().toUpperCase();
  if (Object.prototype.hasOwnProperty.call(FIXED_ASSET_STYLE_MAP, cleanName)) {
    return FIXED_ASSET_STYLE_MAP[cleanName];
  }

  let slot = hashSymbolToSlot(cleanName || 'UNASSIGNED');
  if (usedExtraSlots instanceof Set) {
    let attempts = 0;
    while (usedExtraSlots.has(slot) && attempts < EXTRA_SLOT_COUNT) {
      slot = (slot + 1) % EXTRA_SLOT_COUNT;
      attempts += 1;
    }
    usedExtraSlots.add(slot);
  }

  return {
    colorVar: `var(--dist-asset-extra-${slot})`,
    tintVar: `var(--dist-tint-extra-${slot})`
  };
}

/**
 * Groups completed/valid trades by instrument into up to 4 top instruments + Others
 * (matching existing server/client grouping rules without altering calculations).
 */
export function computeAssetDistribution({ breakdowns = null, trades = [] } = {}) {
  let sortedPairs = [];

  if (Array.isArray(breakdowns?.instruments)) {
    sortedPairs = breakdowns.instruments
      .filter((item) => item && toSafeCount(item.count) > 0)
      .map((item) => ({
        name: String(item.instrument || '').trim() || 'Unassigned',
        count: toSafeCount(item.count)
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  } else if (Array.isArray(trades) && trades.length > 0) {
    const completed = trades.filter(isCompletedTrade);
    const sourceTrades = completed.length > 0 ? completed : trades.filter(Boolean);
    const countsMap = new Map();

    for (const trade of sourceTrades) {
      const rawInst = String(trade?.instrument || '').trim();
      const sym = rawInst ? rawInst.toUpperCase() : 'Unassigned';
      countsMap.set(sym, (countsMap.get(sym) || 0) + 1);
    }

    sortedPairs = Array.from(countsMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }

  const total = sortedPairs.reduce((sum, item) => sum + item.count, 0);
  if (total === 0) {
    return { total: 0, items: [] };
  }

  const grouped = sortedPairs.length <= 5
    ? sortedPairs
    : [
        ...sortedPairs.slice(0, 4),
        {
          name: 'Others',
          count: sortedPairs.slice(4).reduce((sum, item) => sum + item.count, 0)
        }
      ];

  const usedExtraSlots = new Set();
  const items = grouped.map((entry) => {
    const upper = entry.name.toUpperCase();
    const tokens = resolveAssetThemeTokens(upper, usedExtraSlots);
    const pct = Number(((entry.count / total) * 100).toFixed(1));
    return {
      key: upper === 'OTHERS' ? 'OTHERS' : upper,
      name: entry.name,
      count: entry.count,
      pct: Number.isFinite(pct) ? pct : 0,
      color: tokens.colorVar,
      tint: tokens.tintVar
    };
  });

  return { total, items };
}

/**
 * Computes Buy vs Sell trade distribution from server breakdowns or client trade array.
 */
export function computeDirectionDistribution({ breakdowns = null, trades = [] } = {}) {
  let buyCount = 0;
  let sellCount = 0;

  if (Array.isArray(breakdowns?.directions)) {
    const buyRow = breakdowns.directions.find((d) => String(d?.direction || '').toLowerCase() === 'buy');
    const sellRow = breakdowns.directions.find((d) => String(d?.direction || '').toLowerCase() === 'sell');
    buyCount = toSafeCount(buyRow?.count);
    sellCount = toSafeCount(sellRow?.count);
  } else if (Array.isArray(trades) && trades.length > 0) {
    const completed = trades.filter(isCompletedTrade);
    const sourceTrades = completed.length > 0 ? completed : trades.filter(Boolean);
    for (const trade of sourceTrades) {
      if (getTradeDisplaySide(trade) === 'Sell') sellCount += 1;
      else buyCount += 1;
    }
  }

  const total = buyCount + sellCount;
  if (total === 0) {
    return { total: 0, items: [], insight: null };
  }

  const buyPct = Number(((buyCount / total) * 100).toFixed(1));
  const sellPct = Number(((sellCount / total) * 100).toFixed(1));

  const items = [
    {
      key: 'Buy',
      name: 'Buy',
      count: buyCount,
      pct: Number.isFinite(buyPct) ? buyPct : 0,
      color: 'var(--dist-dir-buy)',
      tint: 'var(--dist-tint-buy)'
    },
    {
      key: 'Sell',
      name: 'Sell',
      count: sellCount,
      pct: Number.isFinite(sellPct) ? sellPct : 0,
      color: 'var(--dist-dir-sell)',
      tint: 'var(--dist-tint-sell)'
    }
  ].filter((item) => item.count > 0 || total > 0);

  return {
    total,
    items,
    buyCount,
    sellCount,
    buyPct,
    sellPct,
    insight: getDirectionInsight({ buyPct, sellPct, total })
  };
}

/**
 * Classifies historical Buy vs Sell dominance strictly for distribution insight display.
 */
export function getDirectionInsight({ buyPct = 0, sellPct = 0, total = 0 } = {}) {
  const safeTotal = toSafeCount(total);
  if (safeTotal === 0) return null;

  const safeBuy = Number.isFinite(Number(buyPct)) ? Number(buyPct) : 0;
  const safeSell = Number.isFinite(Number(sellPct)) ? Number(sellPct) : 0;

  if (safeBuy > 55) {
    return { key: 'buy-dominant', label: 'Buy Dominant', tone: 'buy' };
  }
  if (safeSell > 55) {
    return { key: 'sell-dominant', label: 'Sell Dominant', tone: 'sell' };
  }
  return { key: 'balanced', label: 'Balanced Trading', tone: 'neutral' };
}

/**
 * Builds proportional circular SVG dash segments with dynamic round-cap gap compensation
 * so adjacent segments maintain clean visible spacing without overlapping or hiding tiny slices.
 */
export function computeMultiSegmentDonutArcs({
  items = [],
  total = 0,
  radius = 72,
  strokeWidth = 14,
  gapPx = 5,
  progress = 1
} = {}) {
  const safeTotal = toSafeCount(total);
  const activeItems = Array.isArray(items)
    ? items.filter((it) => it && toSafeCount(it.count) > 0)
    : [];

  if (safeTotal === 0 || activeItems.length === 0) {
    return [];
  }

  const circumference = 2 * Math.PI * radius;
  const eased = Math.max(0, Math.min(1, Number.isFinite(Number(progress)) ? Number(progress) : 1));
  if (eased <= 0.002) {
    return [];
  }

  if (activeItems.length === 1) {
    const only = activeItems[0];
    const drawnLen = circumference * eased;
    return [{
      ...only,
      isFullCircle: true,
      dashLength: drawnLen,
      dashArray: `${drawnLen} ${circumference}`,
      dashOffset: 0
    }];
  }

  // With strokeLinecap="round", each endpoint overhangs visually by strokeWidth / 2 (strokeWidth total).
  const countSum = activeItems.reduce((sum, it) => sum + toSafeCount(it.count), 0) || safeTotal;
  const ratios = activeItems.map((it) => toSafeCount(it.count) / countSum);
  const minRatio = Math.min(...ratios);
  const nominalSmallest = minRatio * circumference;

  // Dynamically adapt gap and cap overhang if there is a very small segment
  const desiredCenterGap = strokeWidth + gapPx;
  const maxSafeGapPerSegment = Math.max(strokeWidth * 0.45, Math.min(desiredCenterGap, nominalSmallest * 0.72 + strokeWidth * 0.6));
  let perBoundaryCenterGap = nominalSmallest >= desiredCenterGap + 2 ? desiredCenterGap : maxSafeGapPerSegment;

  // Keep total boundary spacing under 35% of circumference so segments remain visually dominant
  const maxAllowedTotalGaps = circumference * 0.35;
  if (activeItems.length * perBoundaryCenterGap > maxAllowedTotalGaps) {
    perBoundaryCenterGap = maxAllowedTotalGaps / activeItems.length;
  }

  const usableArc = Math.max(1, circumference - (activeItems.length * perBoundaryCenterGap));
  const minDash = 1.5;

  let targetLengths = ratios.map((r) => Math.max(minDash, r * usableArc));
  const lenSum = targetLengths.reduce((sum, l) => sum + l, 0);
  if (lenSum > usableArc && lenSum > 0) {
    const scale = usableArc / lenSum;
    targetLengths = targetLengths.map((l) => Math.max(0.5, l * scale));
  }

  let cursor = perBoundaryCenterGap / 2;
  return activeItems.map((item, idx) => {
    const targetLen = targetLengths[idx];
    const drawnLen = targetLen * eased;
    const offset = -cursor;
    cursor += targetLen + perBoundaryCenterGap;

    return {
      ...item,
      isFullCircle: false,
      dashLength: drawnLen,
      dashArray: `${drawnLen} ${circumference}`,
      dashOffset: offset
    };
  });
}

/**
 * Computes R:R bucket percentages and counts for the Risk Per Trade breakdown.
 * Prefers server-aggregated riskBuckets (full history) and falls back to client trades.
 */
export function computeRiskBucketDistribution({ breakdowns = null, trades = [] } = {}) {
  const bucketDefs = [
    { label: '< 1.0 R', color: '#ff7b00' },
    { label: '1.0 - 1.5 R', color: '#00a8ff' },
    { label: '1.5 - 2.5 R', color: '#00f59b' },
    { label: '> 2.5 R', color: '#8c52ff' }
  ];

  if (Array.isArray(breakdowns?.riskBuckets)) {
    const countMap = {};
    breakdowns.riskBuckets.forEach((b) => {
      if (b?._id) countMap[b._id] = toSafeCount(b.count);
    });
    const total = Object.values(countMap).reduce((sum, c) => sum + c, 0);
    if (total === 0) {
      return bucketDefs.map((def) => ({ ...def, pct: 0, count: 0 }));
    }
    return bucketDefs.map((def) => {
      const count = countMap[def.label] || 0;
      return {
        ...def,
        pct: Number(((count / total) * 100).toFixed(1)),
        count
      };
    });
  }

  const safeTrades = Array.isArray(trades) ? trades.filter(Boolean) : [];
  if (safeTrades.length === 0) {
    return bucketDefs.map((def) => ({ ...def, pct: 0, count: 0 }));
  }

  let under1 = 0;
  let r1to15 = 0;
  let r15to25 = 0;
  let over25 = 0;

  safeTrades.forEach((t) => {
    const rr = Number(t.rr || t.rResult || 1.5);
    if (!Number.isFinite(rr) || rr < 1.0) under1 += 1;
    else if (rr <= 1.5) r1to15 += 1;
    else if (rr <= 2.5) r15to25 += 1;
    else over25 += 1;
  });

  const total = safeTrades.length;
  return [
    { label: '< 1.0 R', pct: Number(((under1 / total) * 100).toFixed(1)), color: '#ff7b00', count: under1 },
    { label: '1.0 - 1.5 R', pct: Number(((r1to15 / total) * 100).toFixed(1)), color: '#00a8ff', count: r1to15 },
    { label: '1.5 - 2.5 R', pct: Number(((r15to25 / total) * 100).toFixed(1)), color: '#00f59b', count: r15to25 },
    { label: '> 2.5 R', pct: Number(((over25 / total) * 100).toFixed(1)), color: '#8c52ff', count: over25 }
  ];
}
