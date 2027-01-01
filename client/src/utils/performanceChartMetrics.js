import {
  isCompletedTrade,
  isWinningTrade,
  isLosingTrade,
  getTradeProfitUSD,
  getTradePips,
  getTradeR
} from './tradeClassification.js';

export const PERF_MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const toSafeNum = (val, fallback = 0) => {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
};

/**
 * Computes ISO-8601 week number and week-owning ISO year strictly in local calendar coordinates.
 */
export const getISOWeekDetails = (dateStr) => {
  try {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr || ''));
    if (!m) return null;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (isNaN(d.getTime())) return null;
    d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
    const week1 = new Date(d.getFullYear(), 0, 4);
    const weekNo =
      1 +
      Math.round(
        ((d.getTime() - week1.getTime()) / 86400000 - 3 + ((week1.getDay() + 6) % 7)) / 7
      );
    return { week: weekNo, year: d.getFullYear() };
  } catch {
    return null;
  }
};

/**
 * Sums audited P&L, pips, R-multiple, and trade count across all years strictly
 * preceding `selectedYear` so a new year's chart carries forward prior ending balance.
 */
export const computePriorYearsCarryForward = ({
  breakdowns = null,
  effectiveBreakdowns = null,
  allTrades = [],
  selectedYear
} = {}) => {
  const targetYear = String(selectedYear || '').slice(0, 4);
  if (!/^\d{4}$/.test(targetYear)) {
    return { profitUSD: 0, pips: 0, rTotal: 0, tradesCount: 0 };
  }

  const yearlyList = Array.isArray(breakdowns?.yearly)
    ? breakdowns.yearly
    : Array.isArray(effectiveBreakdowns?.yearly)
      ? effectiveBreakdowns.yearly
      : null;

  if (yearlyList) {
    return yearlyList.reduce(
      (acc, item) => {
        const yr = String(item?._id || '').slice(0, 4);
        if (/^\d{4}$/.test(yr) && yr < targetYear) {
          acc.profitUSD += toSafeNum(item.totalProfitUSD);
          acc.pips += toSafeNum(item.totalPips);
          acc.rTotal += toSafeNum(item.totalR);
          acc.tradesCount += toSafeNum(item.count);
        }
        return acc;
      },
      { profitUSD: 0, pips: 0, rTotal: 0, tradesCount: 0 }
    );
  }

  const monthlyList = Array.isArray(breakdowns?.monthly)
    ? breakdowns.monthly
    : Array.isArray(effectiveBreakdowns?.monthly)
      ? effectiveBreakdowns.monthly
      : null;

  if (monthlyList) {
    return monthlyList.reduce(
      (acc, item) => {
        const yr = String(item?._id || '').slice(0, 4);
        if (/^\d{4}$/.test(yr) && yr < targetYear) {
          acc.profitUSD += toSafeNum(item.totalProfitUSD);
          acc.pips += toSafeNum(item.totalPips);
          acc.rTotal += toSafeNum(item.totalR);
          acc.tradesCount += toSafeNum(item.count);
        }
        return acc;
      },
      { profitUSD: 0, pips: 0, rTotal: 0, tradesCount: 0 }
    );
  }

  return (Array.isArray(allTrades) ? allTrades : []).reduce(
    (acc, trade) => {
      if (!trade || !isCompletedTrade(trade)) return acc;
      const yr = String(trade.date || '').slice(0, 4);
      if (/^\d{4}$/.test(yr) && yr < targetYear) {
        acc.profitUSD += toSafeNum(getTradeProfitUSD(trade));
        acc.pips += toSafeNum(getTradePips(trade));
        acc.rTotal += toSafeNum(getTradeR(trade));
        acc.tradesCount += 1;
      }
      return acc;
    },
    { profitUSD: 0, pips: 0, rTotal: 0, tradesCount: 0 }
  );
};

const defaultCompact = (val) => `${val >= 0 ? '+' : '-'}$${Math.round(Math.abs(val))}`;

/**
 * Builds the Daily cumulative carry-forward balance curve for `selectedYear`.
 */
export const buildDailyPerformanceSeries = ({
  effectiveBreakdowns = null,
  breakdowns = null,
  allTrades = [],
  selectedYear,
  formatCompact = defaultCompact
} = {}) => {
  const yearStr = String(selectedYear || '').slice(0, 4);
  const prior = computePriorYearsCarryForward({ breakdowns, effectiveBreakdowns, allTrades, selectedYear: yearStr });
  const hasCarry = prior.tradesCount > 0;

  let yearDays = [];
  if (Array.isArray(effectiveBreakdowns?.daily)) {
    yearDays = effectiveBreakdowns.daily
      .filter((item) => item?._id && String(item._id).startsWith(yearStr))
      .sort((a, b) => String(a._id).localeCompare(String(b._id)))
      .map((item) => ({
        date: String(item._id),
        pips: toSafeNum(item.pips),
        profitUSD: toSafeNum(item.profitUSD),
        rTotal: toSafeNum(item.rTotal),
        count: toSafeNum(item.count),
        wins: toSafeNum(item.wins),
        losses: toSafeNum(item.losses)
      }));
  } else {
    const dayMap = {};
    (Array.isArray(allTrades) ? allTrades : []).forEach((t) => {
      if (!t || !isCompletedTrade(t)) return;
      const d = String(t.date || '').slice(0, 10);
      if (!d || !d.startsWith(yearStr)) return;
      if (!dayMap[d]) {
        dayMap[d] = { date: d, pips: 0, rTotal: 0, profitUSD: 0, count: 0, wins: 0, losses: 0 };
      }
      dayMap[d].pips += toSafeNum(getTradePips(t));
      dayMap[d].rTotal += toSafeNum(getTradeR(t));
      dayMap[d].profitUSD += toSafeNum(getTradeProfitUSD(t));
      dayMap[d].count += 1;
      if (isWinningTrade(t)) dayMap[d].wins += 1;
      if (isLosingTrade(t)) dayMap[d].losses += 1;
    });
    yearDays = Object.keys(dayMap)
      .sort()
      .map((k) => dayMap[k]);
  }

  if (yearDays.length > 0) {
    const splitIdx = yearDays.length > 14 ? yearDays.length - 14 : 0;
    let runningProfit = prior.profitUSD;
    let runningPips = prior.pips;
    let runningR = prior.rTotal;

    for (let i = 0; i < splitIdx; i++) {
      runningProfit += yearDays[i].profitUSD;
      runningPips += yearDays[i].pips;
      runningR += yearDays[i].rTotal;
    }

    const displayDays = yearDays.slice(splitIdx);
    const series = [];

    if (displayDays.length === 1 && yearDays.length === 1) {
      const openingProfit = Math.round(runningProfit);
      const openingPips = Math.round(runningPips);
      series.push({
        id: `${yearStr}-opening`,
        label: 'Start',
        fullTitle: `Opening ${yearStr}`,
        date: null,
        pips: openingPips,
        periodPips: 0,
        profitUSD: openingProfit,
        periodProfitUSD: 0,
        profitText: formatCompact(openingProfit),
        rTotal: Number(runningR.toFixed(1)),
        periodR: 0,
        tradesCount: 0,
        wins: 0,
        losses: 0,
        carriedForward: hasCarry,
        isCarryBaseline: true
      });
    }

    displayDays.forEach((item) => {
      runningProfit += item.profitUSD;
      runningPips += item.pips;
      runningR += item.rTotal;

      const parts = item.date.split('-');
      const monthNum = parseInt(parts[1], 10) - 1;
      const monthName = PERF_MONTH_NAMES[monthNum] || parts[1] || '';
      const dayNum = parseInt(parts[2], 10) || 1;
      const balUSD = Math.round(runningProfit);

      series.push({
        id: item.date,
        label: `${dayNum}`,
        fullTitle: `${dayNum} ${monthName} ${parts[0] || ''}`.trim(),
        date: item.date,
        pips: Math.round(runningPips),
        periodPips: Math.round(item.pips),
        profitUSD: balUSD,
        periodProfitUSD: Math.round(item.profitUSD),
        profitText: formatCompact(balUSD),
        rTotal: Number(runningR.toFixed(1)),
        periodR: Number(item.rTotal.toFixed(1)),
        tradesCount: item.count,
        wins: item.wins,
        losses: item.losses,
        carriedForward: hasCarry
      });
    });

    return series;
  }

  const baseProfit = Math.round(prior.profitUSD);
  const basePips = Math.round(prior.pips);
  const baseR = Number(prior.rTotal.toFixed(1));
  const daysOfWeek = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return daysOfWeek.map((d, i) => ({
    id: `day-${i}`,
    label: d,
    fullTitle: hasCarry ? `${d} (${yearStr})` : `${d} (No Trades)`,
    pips: basePips,
    periodPips: 0,
    profitUSD: baseProfit,
    periodProfitUSD: 0,
    profitText: hasCarry ? formatCompact(baseProfit) : null,
    rTotal: baseR,
    periodR: 0,
    tradesCount: 0,
    wins: 0,
    losses: 0,
    carriedForward: hasCarry
  }));
};

/**
 * Builds the Weekly cumulative carry-forward balance curve for `selectedYear`.
 */
export const buildWeeklyPerformanceSeries = ({
  effectiveBreakdowns = null,
  breakdowns = null,
  allTrades = [],
  selectedYear,
  formatCompact = defaultCompact
} = {}) => {
  const yearStr = String(selectedYear || '').slice(0, 4);
  const prior = computePriorYearsCarryForward({ breakdowns, effectiveBreakdowns, allTrades, selectedYear: yearStr });
  const hasCarry = prior.tradesCount > 0;

  const weekMap = {};
  const addDayToWeek = (dateStr, item) => {
    const wk = getISOWeekDetails(dateStr);
    if (!wk) return;
    const key = `${wk.year}-W${String(wk.week).padStart(2, '0')}`;
    if (!weekMap[key]) {
      weekMap[key] = {
        key,
        weekNum: wk.week,
        minDate: dateStr,
        pips: 0,
        rTotal: 0,
        profitUSD: 0,
        tradesCount: 0,
        wins: 0,
        losses: 0
      };
    }
    if (dateStr < weekMap[key].minDate) {
      weekMap[key].minDate = dateStr;
    }
    weekMap[key].pips += toSafeNum(item.pips);
    weekMap[key].rTotal += toSafeNum(item.rTotal);
    weekMap[key].profitUSD += toSafeNum(item.profitUSD);
    weekMap[key].tradesCount += toSafeNum(item.count);
    weekMap[key].wins += toSafeNum(item.wins);
    weekMap[key].losses += toSafeNum(item.losses);
  };

  if (Array.isArray(effectiveBreakdowns?.daily)) {
    effectiveBreakdowns.daily
      .filter((item) => item?._id && String(item._id).startsWith(yearStr))
      .forEach((item) => {
        addDayToWeek(String(item._id), item);
      });
  } else {
    (Array.isArray(allTrades) ? allTrades : []).forEach((t) => {
      if (!t || !isCompletedTrade(t)) return;
      const d = String(t.date || '').slice(0, 10);
      if (!d || !d.startsWith(yearStr)) return;
      addDayToWeek(d, {
        pips: getTradePips(t),
        rTotal: getTradeR(t),
        profitUSD: getTradeProfitUSD(t),
        count: 1,
        wins: isWinningTrade(t) ? 1 : 0,
        losses: isLosingTrade(t) ? 1 : 0
      });
    });
  }

  const orderedWeeks = Object.values(weekMap).sort((a, b) => a.minDate.localeCompare(b.minDate));

  if (orderedWeeks.length > 0) {
    const splitIdx = orderedWeeks.length > 12 ? orderedWeeks.length - 12 : 0;
    let runningProfit = prior.profitUSD;
    let runningPips = prior.pips;
    let runningR = prior.rTotal;

    for (let i = 0; i < splitIdx; i++) {
      runningProfit += orderedWeeks[i].profitUSD;
      runningPips += orderedWeeks[i].pips;
      runningR += orderedWeeks[i].rTotal;
    }

    const displayWeeks = orderedWeeks.slice(splitIdx);
    const series = [];

    if (displayWeeks.length === 1 && orderedWeeks.length === 1) {
      const openingProfit = Math.round(runningProfit);
      const openingPips = Math.round(runningPips);
      series.push({
        id: `${yearStr}-week-opening`,
        label: 'Start',
        fullTitle: `Opening ${yearStr}`,
        pips: openingPips,
        periodPips: 0,
        profitUSD: openingProfit,
        periodProfitUSD: 0,
        profitText: formatCompact(openingProfit),
        rTotal: Number(runningR.toFixed(1)),
        periodR: 0,
        tradesCount: 0,
        wins: 0,
        losses: 0,
        carriedForward: hasCarry,
        isCarryBaseline: true
      });
    }

    displayWeeks.forEach((item) => {
      runningProfit += item.profitUSD;
      runningPips += item.pips;
      runningR += item.rTotal;

      let subStr = '';
      if (item.minDate) {
        const parts = item.minDate.split('-');
        const mIdx = parseInt(parts[1], 10) - 1;
        subStr = ` (${PERF_MONTH_NAMES[mIdx] || ''})`;
      }
      const balUSD = Math.round(runningProfit);

      series.push({
        id: item.key,
        label: `${item.weekNum}`,
        fullTitle: `Week ${item.weekNum}${subStr} ${yearStr}`,
        pips: Math.round(runningPips),
        periodPips: Math.round(item.pips),
        profitUSD: balUSD,
        periodProfitUSD: Math.round(item.profitUSD),
        profitText: formatCompact(balUSD),
        rTotal: Number(runningR.toFixed(1)),
        periodR: Number(item.rTotal.toFixed(1)),
        tradesCount: item.tradesCount,
        wins: item.wins,
        losses: item.losses,
        carriedForward: hasCarry
      });
    });

    return series;
  }

  const baseProfit = Math.round(prior.profitUSD);
  const basePips = Math.round(prior.pips);
  const baseR = Number(prior.rTotal.toFixed(1));
  return [1, 2, 3, 4, 5].map((num) => ({
    id: `W${num}`,
    label: String(num),
    fullTitle: hasCarry ? `Week ${num} (${yearStr})` : `Week ${num}`,
    pips: basePips,
    periodPips: 0,
    profitUSD: baseProfit,
    periodProfitUSD: 0,
    profitText: hasCarry ? formatCompact(baseProfit) : null,
    rTotal: baseR,
    periodR: 0,
    tradesCount: 0,
    wins: 0,
    losses: 0,
    carriedForward: hasCarry
  }));
};

/**
 * Builds the Monthly (Jan-Dec) cumulative carry-forward balance curve for `selectedYear`.
 */
export const buildMonthlyPerformanceSeries = ({
  breakdowns = null,
  allTrades = [],
  selectedYear,
  formatCompact = defaultCompact
} = {}) => {
  const yearStr = String(selectedYear || '').slice(0, 4);
  const prior = computePriorYearsCarryForward({ breakdowns, allTrades, selectedYear: yearStr });
  const hasCarry = prior.tradesCount > 0;
  const serverMonthly = Array.isArray(breakdowns?.monthly) ? breakdowns.monthly : null;

  let runningProfit = prior.profitUSD;
  let runningPips = prior.pips;
  let runningR = prior.rTotal;

  return PERF_MONTH_NAMES.map((monthName, idx) => {
    const mStr = String(idx + 1).padStart(2, '0');
    const prefix = `${yearStr}-${mStr}`;

    let count = 0;
    let periodPips = 0;
    let periodProfitUSD = 0;
    let periodR = 0;
    let wins = 0;
    let losses = 0;

    if (serverMonthly) {
      const mItem = serverMonthly.find((m) => m?._id === prefix);
      count = toSafeNum(mItem?.count);
      periodPips = toSafeNum(mItem?.totalPips);
      periodProfitUSD = toSafeNum(mItem?.totalProfitUSD);
      periodR = toSafeNum(mItem?.totalR);
      wins = toSafeNum(mItem?.wins);
      losses = toSafeNum(mItem?.losses);
    } else {
      const monthTrades = (Array.isArray(allTrades) ? allTrades : []).filter(
        (t) => t && isCompletedTrade(t) && String(t.date || '').startsWith(prefix)
      );
      count = monthTrades.length;
      periodPips = monthTrades.reduce((sum, t) => sum + toSafeNum(getTradePips(t)), 0);
      periodProfitUSD = monthTrades.reduce((sum, t) => sum + toSafeNum(getTradeProfitUSD(t)), 0);
      periodR = monthTrades.reduce((sum, t) => sum + toSafeNum(getTradeR(t)), 0);
      wins = monthTrades.filter(isWinningTrade).length;
      losses = monthTrades.filter(isLosingTrade).length;
    }

    runningProfit += periodProfitUSD;
    runningPips += periodPips;
    runningR += periodR;

    const balUSD = Math.round(runningProfit);
    return {
      id: monthName,
      label: monthName,
      fullTitle: `${monthName} ${yearStr}`,
      month: monthName,
      monthNum: idx + 1,
      pips: Math.round(runningPips),
      periodPips: Math.round(periodPips),
      profitUSD: balUSD,
      periodProfitUSD: Math.round(periodProfitUSD),
      profitText: count > 0 || hasCarry ? formatCompact(balUSD) : null,
      rTotal: Number(runningR.toFixed(1)),
      periodR: Number(periodR.toFixed(1)),
      tradesCount: count,
      wins,
      losses,
      carriedForward: hasCarry
    };
  });
};

/**
 * Builds the Yearly cumulative carry-forward balance curve across all tracked years.
 */
export const buildYearlyPerformanceSeries = ({
  breakdowns = null,
  allTrades = [],
  availableYears = [],
  formatCompact = defaultCompact
} = {}) => {
  const sortedYears = [...availableYears].map(String).sort();
  const serverYearly = Array.isArray(breakdowns?.yearly) ? breakdowns.yearly : null;

  let runningProfit = 0;
  let runningPips = 0;
  let runningR = 0;
  let anyPriorTrades = false;

  return sortedYears.map((y) => {
    let count = 0;
    let periodPips = 0;
    let periodProfitUSD = 0;
    let periodR = 0;
    let wins = 0;
    let losses = 0;

    if (serverYearly) {
      const yItem = serverYearly.find((item) => item?._id === y);
      count = toSafeNum(yItem?.count);
      periodPips = toSafeNum(yItem?.totalPips);
      periodProfitUSD = toSafeNum(yItem?.totalProfitUSD);
      periodR = toSafeNum(yItem?.totalR);
      wins = toSafeNum(yItem?.wins);
      losses = toSafeNum(yItem?.losses);
    } else {
      const yearTrades = (Array.isArray(allTrades) ? allTrades : []).filter(
        (t) => t && isCompletedTrade(t) && String(t.date || '').startsWith(y)
      );
      count = yearTrades.length;
      periodPips = yearTrades.reduce((sum, t) => sum + toSafeNum(getTradePips(t)), 0);
      periodProfitUSD = yearTrades.reduce((sum, t) => sum + toSafeNum(getTradeProfitUSD(t)), 0);
      periodR = yearTrades.reduce((sum, t) => sum + toSafeNum(getTradeR(t)), 0);
      wins = yearTrades.filter(isWinningTrade).length;
      losses = yearTrades.filter(isLosingTrade).length;
    }

    const hadCarryBefore = anyPriorTrades;
    if (count > 0) anyPriorTrades = true;

    runningProfit += periodProfitUSD;
    runningPips += periodPips;
    runningR += periodR;

    const balUSD = Math.round(runningProfit);
    return {
      id: y,
      label: y,
      fullTitle: `Year ${y}`,
      year: y,
      pips: Math.round(runningPips),
      periodPips: Math.round(periodPips),
      profitUSD: balUSD,
      periodProfitUSD: Math.round(periodProfitUSD),
      profitText: count > 0 || hadCarryBefore ? formatCompact(balUSD) : null,
      rTotal: Number(runningR.toFixed(1)),
      periodR: Number(periodR.toFixed(1)),
      tradesCount: count,
      wins,
      losses,
      carriedForward: hadCarryBefore
    };
  });
};

/**
 * Selects the active live pulsing point index cleanly so an empty new year
 * (such as Jan 2027) anchors to the current calendar month/start rather than Dec.
 */
export const resolveActivePerformancePointIndex = (
  points = [],
  { performancePeriod = 'monthly', selectedYear, todayStr } = {}
) => {
  if (!Array.isArray(points) || points.length === 0) return 0;

  for (let k = points.length - 1; k >= 0; k--) {
    if ((points[k]?.tradesCount || 0) > 0) {
      return k;
    }
  }

  const today = String(todayStr || new Date().toISOString().slice(0, 10));
  const currentYear = today.slice(0, 4);
  const currentMonthIdx = Math.max(0, Math.min(11, (parseInt(today.slice(5, 7), 10) || 1) - 1));
  const targetYear = String(selectedYear || currentYear).slice(0, 4);

  if (performancePeriod === 'monthly') {
    if (targetYear === currentYear) {
      return Math.min(points.length - 1, currentMonthIdx);
    }
    if (targetYear > currentYear) return 0;
    return points.length - 1;
  }

  if (performancePeriod === 'yearly') {
    return points.length - 1;
  }

  return 0;
};
