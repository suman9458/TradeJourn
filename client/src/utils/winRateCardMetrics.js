/**
 * Pure metrics normalization & circular SVG arc geometry helpers for WinRateCard.
 * Guarantees finite non-negative numbers and accurate round-cap gap spacing.
 */

const toFiniteNonNeg = (val) => {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return num;
};

const clampPct = (val) => {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(100, num);
};

export const formatRatePercent = (pct) => {
  const safe = clampPct(pct);
  const rounded = Number(safe.toFixed(1));
  if (!Number.isFinite(rounded) || rounded <= 0) return '0';
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
};

/**
 * Computes sanitized Win/Loss counts and percentages from existing dashboard KPIs.
 * Preserves existing denominator semantics (completedTrades = wins + losses + BE).
 */
export const computeWinRateMetrics = ({
  totalTrades = 0,
  winningTrades = 0,
  losingTrades = 0,
  breakEvenTrades = 0,
  winRate = null
} = {}) => {
  const wins = Math.round(toFiniteNonNeg(winningTrades));
  const losses = Math.round(toFiniteNonNeg(losingTrades));
  const breakEven = Math.round(toFiniteNonNeg(breakEvenTrades));
  const derivedTotal = wins + losses + breakEven;
  const rawTotal = Math.round(toFiniteNonNeg(totalTrades));
  const total = Math.max(rawTotal, derivedTotal);

  if (total === 0) {
    return {
      total: 0,
      wins: 0,
      losses: 0,
      breakEven: 0,
      winRate: 0,
      winSharePct: 0,
      lossSharePct: 0,
      breakEvenSharePct: 0
    };
  }

  const computedWinRate = winRate !== null && winRate !== undefined && Number.isFinite(Number(winRate))
    ? clampPct(Number(winRate))
    : clampPct((wins / total) * 100);

  const winSharePct = clampPct((wins / total) * 100);
  const lossSharePct = clampPct((losses / total) * 100);
  const breakEvenSharePct = clampPct(Math.max(0, 100 - winSharePct - lossSharePct));

  return {
    total,
    wins,
    losses,
    breakEven,
    winRate: Number(computedWinRate.toFixed(1)),
    winSharePct: Number(winSharePct.toFixed(1)),
    lossSharePct: Number(lossSharePct.toFixed(1)),
    breakEvenSharePct: Number(breakEvenSharePct.toFixed(1))
  };
};

/**
 * Computes accurate circular SVG dasharray/dashoffset values for Win & Loss segments
 * while compensating for `strokeLinecap="round"` cap overhang so adjacent arcs have a
 * crisp visual gap without overlapping.
 */
export const computeWinRateDonutSegments = ({
  wins = 0,
  losses = 0,
  total = 0,
  radius = 76,
  strokeWidth = 14,
  gapPx = 6,
  progress = 1
} = {}) => {
  const safeTotal = Math.round(toFiniteNonNeg(total));
  const safeWins = Math.round(toFiniteNonNeg(wins));
  const safeLosses = Math.round(toFiniteNonNeg(losses));
  const circumference = 2 * Math.PI * radius;
  const eased = Math.max(0, Math.min(1, Number.isFinite(Number(progress)) ? Number(progress) : 1));

  if (safeTotal === 0 || (safeWins === 0 && safeLosses === 0)) {
    return [];
  }

  const rawSegments = [];
  if (safeWins > 0) {
    rawSegments.push({
      key: 'win',
      label: 'Winning Trades',
      count: safeWins,
      ratio: Math.min(1, safeWins / safeTotal),
      pct: Number(((safeWins / safeTotal) * 100).toFixed(1)),
      color: '#29DFAA'
    });
  }
  if (safeLosses > 0) {
    rawSegments.push({
      key: 'loss',
      label: 'Losing Trades',
      count: safeLosses,
      ratio: Math.min(1, safeLosses / safeTotal),
      pct: Number(((safeLosses / safeTotal) * 100).toFixed(1)),
      color: '#FF6683'
    });
  }

  const hasBreakEvenRemainder = safeWins + safeLosses < safeTotal;
  const singleFullCircle = rawSegments.length === 1 && !hasBreakEvenRemainder && rawSegments[0].ratio >= 0.9999;

  if (singleFullCircle) {
    const seg = rawSegments[0];
    const animatedLen = circumference * eased;
    return [{
      ...seg,
      isFullCircle: true,
      dashLength: animatedLen,
      dashArray: `${animatedLen} ${circumference}`,
      dashOffset: 0,
      startAngleDeg: -90
    }];
  }

  // With strokeLinecap="round", each endpoint adds strokeWidth / 2 visually.
  // Total center-line spacing between adjacent arcs = strokeWidth + gapPx.
  const activeCount = rawSegments.length;
  const totalBoundaryGaps = hasBreakEvenRemainder
    ? activeCount
    : (activeCount > 1 ? activeCount : 0);

  const perBoundaryCenterGap = totalBoundaryGaps > 0 ? (strokeWidth + gapPx) : 0;
  const usableArcLength = Math.max(0, circumference - (totalBoundaryGaps * perBoundaryCenterGap));
  const totalRatio = rawSegments.reduce((sum, s) => sum + s.ratio, 0) || 1;
  const minVisibleDash = 1.5;

  let lengths = rawSegments.map((s) => {
    const share = hasBreakEvenRemainder ? s.ratio : (s.ratio / totalRatio);
    return Math.max(minVisibleDash, share * usableArcLength);
  });

  // Re-normalize slightly if minVisibleDash pushed sum past usableArcLength
  const lenSum = lengths.reduce((sum, l) => sum + l, 0);
  if (lenSum > usableArcLength && lenSum > 0) {
    const scale = usableArcLength / lenSum;
    lengths = lengths.map((l) => Math.max(0.5, l * scale));
  }

  let cursor = perBoundaryCenterGap / 2;
  return rawSegments.map((seg, idx) => {
    const targetLen = lengths[idx];
    const drawnLen = targetLen * eased;
    const offset = -cursor;
    cursor += targetLen + perBoundaryCenterGap;

    return {
      ...seg,
      isFullCircle: false,
      dashLength: drawnLen,
      dashArray: `${drawnLen} ${circumference}`,
      dashOffset: offset,
      startAngleDeg: -90
    };
  });
};
