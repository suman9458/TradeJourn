import React, { useState, useMemo } from 'react';
import {
  Calendar,
  CalendarDays,
  CalendarRange,
  CalendarCheck,
  ThumbsUp,
  ThumbsDown,
  Sparkles,
  AlertTriangle,
  BarChart3,
  TrendingUp,
  TrendingDown,
  DollarSign,
  Award,
  Clock,
  Compass,
  Target,
  ShieldCheck,
  ShieldAlert,
  AlertOctagon,
  Ban
} from 'lucide-react';
import { useCurrency } from '../context/CurrencyContext';

const getTradeProfitUSD = (t) => {
  if (!t) return 0;
  let rawTp = (t.takeProfit !== undefined && t.takeProfit !== null && t.takeProfit !== '')
    ? t.takeProfit
    : (t.takeProfitUSD !== undefined && t.takeProfitUSD !== null && t.takeProfitUSD !== '' ? t.takeProfitUSD : null);

  if (rawTp === null || Number(rawTp) === 0) {
    try {
      const overrides = JSON.parse(localStorage.getItem('tradejourn_tp_overrides') || '{}');
      if (t._id && overrides[t._id] !== undefined) {
        rawTp = overrides[t._id];
      }
    } catch (e) {}
  }

  if (rawTp !== null && rawTp !== undefined && rawTp !== '') {
    const tp = Number(rawTp);
    if (!isNaN(tp) && tp !== 0) {
      if (t.result === 'WIN') return Math.abs(tp);
      if (t.result === 'LOSS') return tp < 0 ? tp : -tp;
      if (t.result === 'BE') return 0;
      return tp;
    }
  }

  const pips = Number(t.pips || 0);
  if (pips !== 0) {
    if (t.result === 'LOSS' && pips > 0) return -pips;
    if (t.result === 'WIN' && pips < 0) return Math.abs(pips);
    if (t.result === 'BE') return 0;
    return pips;
  }

  const rResult = Number(t.rResult !== undefined ? t.rResult : (t.result === 'WIN' ? (t.rr || 1.5) : t.result === 'LOSS' ? -1 : 0));
  return Math.round(rResult * 100);
};

const formatUSD = (val) => {
  const num = Number(val || 0);
  const sign = num > 0 ? '+' : num < 0 ? '-' : '';
  const abs = Math.abs(num);
  return `${sign}$${abs.toLocaleString('en-US')}`;
};

const formatPipsStr = (t) => {
  if (!t) return '0 Pips';
  let pipsVal = Number(t.pips || 0);
  if (t.result === 'LOSS' && pipsVal > 0) pipsVal = -pipsVal;
  else if (t.result === 'WIN' && pipsVal < 0) pipsVal = Math.abs(pipsVal);
  else if (t.result === 'BE') pipsVal = 0;

  const sign = pipsVal > 0 ? '+' : pipsVal < 0 ? '-' : '';
  return `${sign}${Math.abs(pipsVal).toFixed(1)} Pips`;
};

const getLocalDateStr = (d = new Date()) => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getTradeDisciplineScore = (t) => {
  if (!t || t.disciplineScore === undefined || t.disciplineScore === null || t.disciplineScore === '') {
    return 100;
  }
  const num = Number(t.disciplineScore);
  return Number.isNaN(num) ? 100 : num;
};

const isEarlyExitTrade = (t) => {
  if (!t) return false;
  return t.earlyExitFlag === 1 || (Boolean(t.reasonEarlyExit) && t.reasonEarlyExit !== 'None');
};

// Intelligent Trade Analyzer for Point-Wise AI Edge Diagnosis & Risk Leakage Audit
const computeAiEdgeConclusion = (tradesList = [], allTradesList = [], formatFn = null, timeframeLabel = 'this period') => {
  const fmt = (v) => (formatFn ? formatFn(v) : formatUSD(v));
  const total = tradesList.length;

  const wins = tradesList.filter(t => t.result === 'WIN');
  const winRate = total > 0 ? (wins.length / total) * 100 : 0;

  const totalProfitUSD = total > 0
    ? tradesList.reduce((sum, t) => sum + getTradeProfitUSD(t), 0)
    : 0;

  const totalR = total > 0
    ? tradesList.reduce((sum, t) => sum + (Number(t.rResult) || (t.result === 'WIN' ? (t.rr || 1.5) : t.result === 'LOSS' ? -1 : 0)), 0)
    : 0;

  const avgProfitUSD = total > 0 ? (totalProfitUSD / total) : 0;
  const avgR = total > 0 ? (totalR / total) : 0;
  const tone = total === 0 ? 'neutral' : totalProfitUSD >= 0 ? 'positive' : 'negative';

  // 1. Session Breakdown (Decided by ALL-TIME audit data, ranked by Win Rate / Profit)
  const allTimeTrades = Array.isArray(allTradesList) ? allTradesList : tradesList;
  const hasAllTimeAudits = allTimeTrades.length > 0;
  const allTimeSessionMap = {};
  allTimeTrades.forEach(t => {
    const raw = (t.session && t.session.trim()) || 'Unassigned';
    const s = raw.replace(/\s+session$/i, '').trim() || 'Unassigned';
    if (!allTimeSessionMap[s]) {
      allTimeSessionMap[s] = { name: s, count: 0, profit: 0, wins: 0, losses: 0, be: 0 };
    }
    allTimeSessionMap[s].count++;
    allTimeSessionMap[s].profit += getTradeProfitUSD(t);
    if (t.result === 'WIN') allTimeSessionMap[s].wins++;
    else if (t.result === 'LOSS') allTimeSessionMap[s].losses++;
    else if (t.result === 'BE') allTimeSessionMap[s].be++;
  });

  const allTimeSessionList = Object.values(allTimeSessionMap).map(item => ({
    ...item,
    winRate: item.count > 0 ? (item.wins / item.count) * 100 : 0,
    lossRate: item.count > 0 ? (item.losses / item.count) * 100 : 0
  }));

  // Period session breakdown (for Dominant Session in period)
  const periodSessionMap = {};
  tradesList.forEach(t => {
    const raw = (t.session && t.session.trim()) || 'Unassigned';
    const s = raw.replace(/\s+session$/i, '').trim() || 'Unassigned';
    if (!periodSessionMap[s]) periodSessionMap[s] = { name: s, count: 0, profit: 0, wins: 0, losses: 0, be: 0 };
    periodSessionMap[s].count++;
    periodSessionMap[s].profit += getTradeProfitUSD(t);
    if (t.result === 'WIN') periodSessionMap[s].wins++;
    else if (t.result === 'LOSS') periodSessionMap[s].losses++;
    else if (t.result === 'BE') periodSessionMap[s].be++;
  });
  const sortedPeriodSessions = Object.values(periodSessionMap).sort((a, b) => b.profit - a.profit || b.wins - a.wins);
  const bestSessionEntry = sortedPeriodSessions[0] || (allTimeSessionList.length > 0 ? [...allTimeSessionList].sort((a, b) => b.profit - a.profit || b.wins - a.wins)[0] : null);
  const bestSessionName = bestSessionEntry ? bestSessionEntry.name : null;
  const bestSessionProfit = bestSessionEntry ? bestSessionEntry.profit : 0;
  const bestSessionCount = bestSessionEntry ? bestSessionEntry.count : 0;
  const bestSessionWinRate = bestSessionEntry && bestSessionEntry.count > 0
    ? ((bestSessionEntry.wins / bestSessionEntry.count) * 100).toFixed(1)
    : '0.0';

  // Worst performing session by loss rate & net profit (decided by ALL-TIME audit data)
  const sortedSessionsByWrAsc = [...allTimeSessionList].sort((a, b) => {
    if ((a.profit < 0) !== (b.profit < 0)) {
      return a.profit < 0 ? -1 : 1;
    }
    if (a.lossRate !== b.lossRate) {
      return b.lossRate - a.lossRate;
    }
    if (a.profit !== b.profit) {
      return a.profit - b.profit;
    }
    return b.count - a.count;
  });

  const worstSessionEntry = sortedSessionsByWrAsc[0] || null;
  const worstSessionName = worstSessionEntry ? worstSessionEntry.name : 'None';
  const worstSessionProfit = worstSessionEntry ? worstSessionEntry.profit : 0;
  const worstSessionCount = worstSessionEntry ? worstSessionEntry.count : 0;
  const worstSessionLossRate = worstSessionEntry ? worstSessionEntry.lossRate.toFixed(1) : '0.0';

  // 2. Setup Breakdown (strictly from real audited trades — zero fake defaults)
  const allTimeAPlusTrades = allTimeTrades.filter(t => t.setupRating === 'A+');
  const aPlusCount = allTimeAPlusTrades.length;
  const aPlusWins = allTimeAPlusTrades.filter(t => t.result === 'WIN').length;
  const aPlusWinRate = aPlusCount > 0 ? ((aPlusWins / aPlusCount) * 100).toFixed(1) : '0.0';

  const allTimeSetupMap = {};
  allTimeTrades.forEach(t => {
    const s = t.setupRating || 'Unrated';
    if (!allTimeSetupMap[s]) allTimeSetupMap[s] = { name: s, count: 0, profit: 0, wins: 0, losses: 0, be: 0 };
    allTimeSetupMap[s].count++;
    allTimeSetupMap[s].profit += getTradeProfitUSD(t);
    if (t.result === 'WIN') allTimeSetupMap[s].wins++;
    else if (t.result === 'LOSS') allTimeSetupMap[s].losses++;
    else if (t.result === 'BE') allTimeSetupMap[s].be++;
  });

  const allTimeSetupList = Object.values(allTimeSetupMap).map(item => ({
    ...item,
    winRate: item.count > 0 ? (item.wins / item.count) * 100 : 0,
    lossRate: item.count > 0 ? (item.losses / item.count) * 100 : 0
  }));

  const topSetupEntry = allTimeSetupList.length > 0
    ? [...allTimeSetupList].sort((a, b) => b.profit - a.profit || b.winRate - a.winRate)[0]
    : null;

  const benchmarkSetupLabel = aPlusCount > 0 ? 'A+' : (topSetupEntry ? topSetupEntry.name : 'A+');
  const benchmarkSetupCount = aPlusCount > 0 ? aPlusCount : (topSetupEntry ? topSetupEntry.count : 0);
  const benchmarkSetupWinRate = aPlusCount > 0 ? aPlusWinRate : (topSetupEntry ? topSetupEntry.winRate.toFixed(1) : '0.0');

  // A setup qualifies as a SETUP TO AVOID ONLY if it has an actual negative expectancy drag
  const draggingSetups = allTimeSetupList.filter(s => s.profit < 0 || s.lossRate >= 50 || s.winRate < 50 || s.losses > s.wins);
  const hasSetupToAvoid = draggingSetups.length > 0;

  const sortedSetupsByLossRateAsc = [...(hasSetupToAvoid ? draggingSetups : allTimeSetupList)].sort((a, b) => {
    const aIsHighTier = a.name === 'A+' || a.name === 'A';
    const bIsHighTier = b.name === 'A+' || b.name === 'A';
    if (aIsHighTier !== bIsHighTier) return aIsHighTier ? 1 : -1;
    if ((a.profit < 0) !== (b.profit < 0)) return a.profit < 0 ? -1 : 1;
    if (a.lossRate !== b.lossRate) return b.lossRate - a.lossRate;
    if (a.profit !== b.profit) return a.profit - b.profit;
    return b.count - a.count;
  });

  const worstSetupEntry = hasSetupToAvoid ? sortedSetupsByLossRateAsc[0] : (sortedSetupsByLossRateAsc[0] || null);
  const worstSetupName = worstSetupEntry ? worstSetupEntry.name : 'None Detected';
  const worstSetupProfit = worstSetupEntry ? worstSetupEntry.profit : 0;
  const worstSetupCount = worstSetupEntry ? worstSetupEntry.count : 0;
  const worstSetupLossRate = worstSetupEntry ? worstSetupEntry.lossRate.toFixed(1) : '0.0';

  // 3. Day of Week Breakdown (Decided strictly by ALL-TIME audit data)
  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const allTimeDayMap = {};
  allTimeTrades.forEach(t => {
    if (t.date) {
      const parts = t.date.split('-');
      if (parts.length === 3) {
        const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
        if (!isNaN(d.getDay())) {
          const dayName = dayNames[d.getDay()];
          if (!allTimeDayMap[dayName]) {
            allTimeDayMap[dayName] = { name: dayName, count: 0, profit: 0, wins: 0, losses: 0, be: 0 };
          }
          allTimeDayMap[dayName].count++;
          allTimeDayMap[dayName].profit += getTradeProfitUSD(t);
          if (t.result === 'WIN') allTimeDayMap[dayName].wins++;
          else if (t.result === 'LOSS') allTimeDayMap[dayName].losses++;
          else if (t.result === 'BE') allTimeDayMap[dayName].be++;
        }
      }
    }
  });

  const allTimeDayList = Object.values(allTimeDayMap).map(item => ({
    ...item,
    winRate: item.count > 0 ? (item.wins / item.count) * 100 : 0,
    lossRate: item.count > 0 ? (item.losses / item.count) * 100 : 0
  }));

  const sortedDaysByWrAsc = [...allTimeDayList].sort((a, b) => {
    if ((a.profit < 0) !== (b.profit < 0)) {
      return a.profit < 0 ? -1 : 1;
    }
    if (a.lossRate !== b.lossRate) return b.lossRate - a.lossRate;
    if (a.profit !== b.profit) return a.profit - b.profit;
    return b.count - a.count;
  });

  const draggingDays = sortedDaysByWrAsc.filter(d => d.profit < 0 || d.lossRate >= 50 || d.winRate < 50 || d.losses > d.wins);
  const hasDayToAvoid = draggingDays.length > 0;

  const worstDayEntry = hasDayToAvoid
    ? draggingDays[0]
    : (sortedDaysByWrAsc[0] || null);

  const worstDayName = worstDayEntry ? worstDayEntry.name : 'None';
  const worstDayCount = worstDayEntry ? worstDayEntry.count : 0;
  const worstDayLossRate = worstDayEntry ? worstDayEntry.lossRate.toFixed(1) : '0.0';

  // 4. Discipline & Bad Behaviour (strictly computed from real trades — zero static numbers)
  const highDisciplineCount = tradesList.filter(t => getTradeDisciplineScore(t) >= 75).length;
  const disciplineDisplayCount = total > 0 ? highDisciplineCount : 0;
  const disciplinePct = total > 0 ? Math.round((highDisciplineCount / total) * 100) : 0;
  const avgDiscipline = total > 0
    ? Math.round(tradesList.reduce((sum, t) => sum + getTradeDisciplineScore(t), 0) / total)
    : 0;

  const lowDisciplineTrades = tradesList.filter(t => getTradeDisciplineScore(t) < 75);
  const lowDisciplineCount = lowDisciplineTrades.length;
  const lowDisciplinePct = total > 0 ? Math.round((lowDisciplineCount / total) * 100) : 0;
  const earlyExitCount = tradesList.filter(isEarlyExitTrade).length;

  const triggerMap = {};
  tradesList.forEach(t => {
    if (['FOMO', 'Revenge', 'Fear', 'Greed', 'Impatient', 'Frustrated', 'Overconfident', 'Anxious'].includes(t.emotion)) {
      triggerMap[t.emotion] = (triggerMap[t.emotion] || 0) + 1;
    }
    if (Array.isArray(t.mistakes)) {
      t.mistakes.filter(m => m && m !== 'None').forEach(m => {
        triggerMap[m] = (triggerMap[m] || 0) + 1;
      });
    }
  });
  const topNegativeEmotion = Object.entries(triggerMap).sort((a, b) => b[1] - a[1])[0]?.[0] || 'None';

  // PART 1: 4 Dedicated Topic Boxes (Real-Time Expectancy, Session, Setup, Discipline)
  const points = [
    {
      num: 1,
      title: 'Mathematical Expectancy & Win Density',
      tag: total > 0 ? `Quant Audit • ${total} Execution${total === 1 ? '' : 's'}` : '0 Executions Logged',
      Icon: BarChart3,
      metrics: [
        { label: 'Realized Win Rate', val: `${winRate.toFixed(1)}%`, color: total === 0 ? undefined : (winRate >= 50 ? 'var(--profit)' : 'var(--loss)') },
        { label: 'Net Realized P&L', val: fmt(totalProfitUSD), color: total === 0 ? undefined : (totalProfitUSD >= 0 ? 'var(--profit)' : 'var(--loss)') },
        { label: 'Expectancy / Trade', val: fmt(avgProfitUSD) },
        { label: 'Net R-Yield', val: `${totalR >= 0 ? '+' : ''}${totalR.toFixed(2)}R` }
      ],
      desc: total === 0 ? (
        <>No trades audited in {timeframeLabel}. Once executions are logged, realized win rate, expectancy per trade, and net R-yield will compute automatically from your live data.</>
      ) : totalProfitUSD > 0 ? (
        <>
          Audited sequence of <strong>{total} market execution{total === 1 ? '' : 's'}</strong> shows positive expectancy of{' '}
          <strong style={{ color: 'var(--profit)' }}>{fmt(avgProfitUSD)}/trade</strong> across a{' '}
          <strong style={{ color: winRate >= 50 ? 'var(--profit)' : 'var(--loss)' }}>{winRate.toFixed(1)}% win rate</strong>. Maintain current setup selectivity and risk sizing without over-leveraging.
        </>
      ) : totalProfitUSD === 0 ? (
        <>
          Across <strong>{total} execution{total === 1 ? '' : 's'}</strong>, performance is currently flat at breakeven ({fmt(0)}). Tighten entry selectivity around your highest-win-rate setups to unlock positive expectancy.
        </>
      ) : (
        <>
          Negative expectancy alert: across <strong>{total} execution{total === 1 ? '' : 's'}</strong>, average payoff is{' '}
          <strong style={{ color: 'var(--loss)' }}>{fmt(avgProfitUSD)}/trade</strong> at a{' '}
          <strong style={{ color: 'var(--loss)' }}>{winRate.toFixed(1)}% win rate</strong>. Reduce risk per trade to 0.5%–1% and pause suboptimal setups until positive edge resumes.
        </>
      )
    },
    {
      num: 2,
      title: 'Dominant Session Performance',
      tag: bestSessionName ? `Top Session: ${bestSessionName}` : 'No Session Audits',
      Icon: Compass,
      metrics: [
        { label: 'Session Net Profit', val: fmt(bestSessionProfit), color: !bestSessionName ? undefined : (bestSessionProfit >= 0 ? 'var(--profit)' : 'var(--loss)') },
        { label: 'Optimal Window', val: bestSessionName ? `${bestSessionName} Session` : 'None' },
        { label: 'Session Win Rate', val: bestSessionName ? `${bestSessionWinRate}% (${bestSessionCount}T)` : 'N/A' }
      ],
      desc: !bestSessionName ? (
        <>No session audits available yet. Tag your execution session (London, New York, Asian) when adding or syncing trades to identify your highest-yielding window.</>
      ) : bestSessionProfit > 0 ? (
        <>
          <strong>{bestSessionName} session</strong> leads your audited performance with{' '}
          <strong style={{ color: 'var(--profit)' }}>{fmt(bestSessionProfit)}</strong> across {bestSessionCount} trade{bestSessionCount === 1 ? '' : 's'} ({bestSessionWinRate}% win rate). Focus primary execution capital during this window.
        </>
      ) : (
        <>
          <strong>{bestSessionName} session</strong> is your largest recorded window ({bestSessionCount} trade{bestSessionCount === 1 ? '' : 's'}), currently at{' '}
          <strong style={{ color: bestSessionProfit < 0 ? 'var(--loss)' : 'inherit' }}>{fmt(bestSessionProfit)}</strong> ({bestSessionWinRate}% win rate). Filter entries strictly for clean liquidity confirmation before scaling.
        </>
      )
    },
    {
      num: 3,
      title: 'High-Probability Setup Precision',
      tag: benchmarkSetupCount > 0 ? `Top Tier: ${benchmarkSetupLabel}` : 'No Setup Audits',
      Icon: Target,
      metrics: [
        { label: `${benchmarkSetupLabel} Hit Rate`, val: `${benchmarkSetupWinRate}%`, color: benchmarkSetupCount === 0 ? undefined : (Number(benchmarkSetupWinRate) >= 50 ? 'var(--profit)' : 'var(--loss)') },
        { label: 'Sample Volume', val: `${benchmarkSetupCount} Trade${benchmarkSetupCount === 1 ? '' : 's'}` },
        { label: 'Edge Conviction', val: benchmarkSetupCount === 0 ? 'Pending Data' : (Number(benchmarkSetupWinRate) >= 60 ? 'High Conviction' : Number(benchmarkSetupWinRate) >= 45 ? 'Developing Edge' : 'Needs Review') }
      ],
      desc: benchmarkSetupCount === 0 ? (
        <>No setup grades audited yet. Tag Setup Rating (A+, A, B, C) on trades in Quick Add Trade to measure which setup criteria deliver consistent expectancy.</>
      ) : (
        <>
          Your <strong>{benchmarkSetupLabel} rated executions</strong> achieved a{' '}
          <strong style={{ color: Number(benchmarkSetupWinRate) >= 50 ? 'var(--profit)' : 'var(--loss)' }}>{benchmarkSetupWinRate}% win rate</strong> across {benchmarkSetupCount} trade{benchmarkSetupCount === 1 ? '' : 's'}. Prioritize textbook alignment matching these verified setup conditions.
        </>
      )
    },
    {
      num: 4,
      title: 'Execution Discipline & Risk Governance',
      tag: total > 0 ? `${disciplinePct}% Process Compliance` : 'No Audit Data',
      Icon: ShieldCheck,
      metrics: [
        { label: 'Process Compliance', val: `${disciplinePct}%`, color: total === 0 ? undefined : (disciplinePct >= 75 ? 'var(--profit)' : 'var(--loss)') },
        { label: 'Period Avg Score', val: `${avgDiscipline}/100` },
        { label: 'Compliant Executions', val: `${disciplineDisplayCount} Trade${disciplineDisplayCount === 1 ? '' : 's'}` }
      ],
      desc: total === 0 ? (
        <>No trades logged in {timeframeLabel} to score execution discipline. Log entries with stop rules and emotion states to track real-time compliance.</>
      ) : disciplinePct >= 75 ? (
        <>
          <strong>{disciplineDisplayCount} of {total} trades ({disciplinePct}%)</strong> adhered to defined risk parameters (Score ≥ 75/100, average: <strong>{avgDiscipline}/100</strong>). Keep adhering strictly to predefined invalidations.
        </>
      ) : (
        <>
          Only <strong>{disciplineDisplayCount} of {total} trades ({disciplinePct}%)</strong> met the 75/100 process bar (average: <strong>{avgDiscipline}/100</strong>). Audit entry confirmation and pre-trade mistake tags before increasing lot sizes.
        </>
      )
    }
  ];

  // PART 2: Risk Leakage, Behavioral Friction & Avoidance Protocol (Strictly Real-Time Data)
  const riskPoints = [
    {
      num: 1,
      title: worstSessionProfit < 0 || Number(worstSessionLossRate) >= 50 ? 'Worst Performing Session Drag' : 'Highest Loss-Rate Session Audit',
      tag: worstSessionCount > 0 ? `${worstSessionName} Session ${worstSessionProfit < 0 ? 'Drag' : 'Audit'}` : 'No Session Audits',
      Icon: worstSessionProfit < 0 ? TrendingDown : Clock,
      risk: worstSessionCount > 0 && (worstSessionProfit < 0 || Number(worstSessionLossRate) >= 50),
      metrics: [
        {
          label: worstSessionProfit < 0 ? 'Session Net Drag' : 'Session Net P&L',
          val: fmt(worstSessionProfit),
          color: worstSessionCount === 0 ? undefined : (worstSessionProfit >= 0 ? 'var(--profit)' : 'var(--loss)')
        },
        {
          label: 'Realized Loss Rate',
          val: `${worstSessionLossRate}%`,
          color: worstSessionCount === 0 ? undefined : (Number(worstSessionLossRate) >= 50 ? 'var(--loss)' : 'var(--profit)')
        },
        {
          label: 'Executions Logged',
          val: `${worstSessionCount} Audit${worstSessionCount === 1 ? '' : 's'}`
        }
      ],
      desc: worstSessionCount === 0 ? (
        <>No trade audits logged yet in all-time data to identify session performance drag.</>
      ) : worstSessionProfit < 0 || Number(worstSessionLossRate) >= 50 ? (
        <>
          <strong>{worstSessionName} session</strong> shows the sharpest performance drag, generating{' '}
          <strong style={{ color: 'var(--loss)' }}>{fmt(worstSessionProfit)}</strong> with a{' '}
          <strong style={{ color: 'var(--loss)' }}>{worstSessionLossRate}% loss rate</strong> across {worstSessionCount} audit{worstSessionCount > 1 ? 's' : ''}. Tighten confirmation filters or skip this window until structure stabilizes.
        </>
      ) : (
        <>
          All-time audit ranks <strong>{worstSessionName} session</strong> at{' '}
          <strong style={{ color: 'var(--profit)' }}>{worstSessionLossRate}% loss rate</strong> across {worstSessionCount} audit{worstSessionCount > 1 ? 's' : ''} ({fmt(worstSessionProfit)}). No negative session drag detected.
        </>
      )
    },
    {
      num: 2,
      title: 'Setup Precision vs Low-Yield Drag',
      tag: !hasAllTimeAudits ? 'No Setup Audits' : hasSetupToAvoid ? `${worstSetupName} Drag` : 'Zero Setup Drag',
      Icon: Target,
      risk: hasAllTimeAudits && hasSetupToAvoid,
      metrics: [
        { label: 'Lowest Tier Loss Rate', val: `${worstSetupLossRate}%`, color: !hasAllTimeAudits ? undefined : (hasSetupToAvoid ? 'var(--loss)' : 'var(--profit)') },
        { label: 'Lowest Tier P&L', val: fmt(worstSetupProfit), color: !hasAllTimeAudits ? undefined : (worstSetupProfit < 0 ? 'var(--loss)' : 'var(--profit)') },
        { label: `${benchmarkSetupLabel} Hit Rate`, val: `${benchmarkSetupWinRate}%`, color: benchmarkSetupCount === 0 ? undefined : (Number(benchmarkSetupWinRate) >= 50 ? 'var(--profit)' : 'var(--loss)') }
      ],
      desc: !hasAllTimeAudits ? (
        <>No setup audits recorded yet to detect negative-expectancy setup drag.</>
      ) : hasSetupToAvoid ? (
        <>
          While <strong>{benchmarkSetupLabel} setups</strong> produced a <strong>{benchmarkSetupWinRate}% win rate</strong>, <strong>{worstSetupName} setups</strong> suffered a{' '}
          <strong style={{ color: 'var(--loss)' }}>{worstSetupLossRate}% loss rate</strong> ({fmt(worstSetupProfit)} across {worstSetupCount} trade{worstSetupCount === 1 ? '' : 's'}). Eliminate sub-optimal setups outside your A+ criteria.
        </>
      ) : (
        <>
          All recorded setup tiers currently show healthy expectancy with zero negative-expectancy drag ({benchmarkSetupLabel} hitting <strong>{benchmarkSetupWinRate}%</strong>). Keep filtering strictly for tested rules.
        </>
      )
    },
    {
      num: 3,
      title: 'Bad Behaviour, Mistakes & Process Compliance Leaks',
      tag: total === 0 ? '0 Audits' : `${lowDisciplineCount} Violation${lowDisciplineCount === 1 ? '' : 's'} Logged`,
      Icon: AlertOctagon,
      risk: total > 0 && (lowDisciplineCount > 0 || earlyExitCount > 0 || topNegativeEmotion !== 'None'),
      metrics: [
        { label: 'Violations Logged', val: `${lowDisciplineCount} (${lowDisciplinePct}%)`, color: total === 0 ? undefined : (lowDisciplineCount > 0 ? 'var(--loss)' : 'var(--profit)') },
        { label: 'Premature Exits', val: `${earlyExitCount} Execution${earlyExitCount === 1 ? '' : 's'}`, color: total === 0 ? undefined : (earlyExitCount > 0 ? 'var(--loss)' : 'var(--profit)') },
        { label: 'Primary Trigger', val: topNegativeEmotion }
      ],
      desc: total === 0 ? (
        <>No executions audited in {timeframeLabel} to detect mistakes or emotional triggers. Tag mistakes and emotions honestly in every trade audit.</>
      ) : (lowDisciplineCount === 0 && earlyExitCount === 0 && topNegativeEmotion === 'None') ? (
        <>
          Clean execution discipline across {total} trade{total === 1 ? '' : 's'}: zero process violations (&lt; 75 score) and zero premature exits recorded. Maintain strict rule adherence.
        </>
      ) : (
        <>
          <strong>{lowDisciplineCount} trade{lowDisciplineCount === 1 ? '' : 's'} ({lowDisciplinePct}%)</strong> scored below 75 execution discipline, alongside <strong>{earlyExitCount} premature exit{earlyExitCount === 1 ? '' : 's'}</strong>{topNegativeEmotion !== 'None' ? <> (top trigger: <strong>{topNegativeEmotion}</strong>)</> : null}. Enforce mandatory cool-downs before your next setup.
        </>
      )
    }
  ];

  const avoidanceProtocol = {
    title: 'Actionable AI Avoidance Protocol & Execution Matrix',
    tag: hasAllTimeAudits ? 'Live Capital Shield' : 'Awaiting Audits',
    Icon: ShieldAlert,
    risk: hasAllTimeAudits && (hasDayToAvoid || hasSetupToAvoid || worstSessionProfit < 0),
    fullWidth: true,
    desc: (
      <div style={{ display: 'grid', gap: '12px' }}>
        <div className="ai-avoidance-boxes-grid">
          <div className="ai-avoidance-pill session">
            <div className="ai-avoidance-pill-header">
              <span className="pill-badge">
                <Ban size={11} />
                SESSIONS TO AVOID
              </span>
            </div>
            <div className="ai-avoidance-pill-val">
              {worstSessionCount > 0 && (worstSessionProfit < 0 || Number(worstSessionLossRate) >= 50)
                ? (/session$/i.test(worstSessionName) ? worstSessionName : `${worstSessionName} Session`)
                : 'None Detected'}
            </div>
            <div className="ai-avoidance-pill-stat">
              {worstSessionCount === 0 ? (
                <span style={{ color: 'var(--text-muted)' }}>No audit data</span>
              ) : (worstSessionProfit < 0 || Number(worstSessionLossRate) >= 50) ? (
                <>
                  <span style={{ color: 'var(--loss)', fontWeight: '600' }}>
                    {worstSessionLossRate}% loss rate
                  </span>
                  <span className="ai-avoidance-pill-count">
                    ({worstSessionCount} Trade{worstSessionCount === 1 ? '' : 's'})
                  </span>
                </>
              ) : (
                <span style={{ color: 'var(--profit)', fontWeight: '600' }}>All sessions clean</span>
              )}
            </div>
          </div>

          <div className="ai-avoidance-pill day">
            <div className="ai-avoidance-pill-header">
              <span className="pill-badge">
                <Ban size={11} />
                DAYS TO AVOID
              </span>
            </div>
            <div className="ai-avoidance-pill-val">
              {worstDayCount === 0 ? (
                'None Detected'
              ) : hasDayToAvoid ? (
                `${worstDayName}s`
              ) : (
                'None Detected'
              )}
            </div>
            <div className="ai-avoidance-pill-stat">
              {worstDayCount === 0 ? (
                <span style={{ color: 'var(--text-muted)' }}>No audit data</span>
              ) : hasDayToAvoid ? (
                <>
                  <span style={{ color: 'var(--loss)', fontWeight: '600' }}>
                    {worstDayLossRate}% loss rate
                  </span>
                  <span className="ai-avoidance-pill-count">
                    ({worstDayCount} Trade{worstDayCount === 1 ? '' : 's'})
                  </span>
                </>
              ) : (
                <span style={{ color: 'var(--profit)', fontWeight: '600' }}>All days clean</span>
              )}
            </div>
          </div>

          <div className="ai-avoidance-pill setup">
            <div className="ai-avoidance-pill-header">
              <span className="pill-badge">
                <Ban size={11} />
                SETUPS TO AVOID
              </span>
            </div>
            <div className="ai-avoidance-pill-val">
              {worstSetupCount === 0 ? 'None Detected' : hasSetupToAvoid ? worstSetupName : 'None Detected'}
            </div>
            <div className="ai-avoidance-pill-stat">
              {worstSetupCount === 0 ? (
                <span style={{ color: 'var(--text-muted)' }}>No audit data</span>
              ) : hasSetupToAvoid ? (
                <>
                  <span style={{ color: 'var(--loss)', fontWeight: '600' }}>
                    {worstSetupLossRate}% loss rate
                  </span>
                  <span className="ai-avoidance-pill-count">
                    ({worstSetupCount} Trade{worstSetupCount === 1 ? '' : 's'})
                  </span>
                </>
              ) : (
                <span style={{ color: 'var(--profit)', fontWeight: '600' }}>
                  All setups profitable
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    )
  };

  return {
    totalTrades: total,
    hasAudits: total > 0,
    hasAllTimeAudits,
    winRate,
    totalProfitUSD,
    totalR,
    avgProfitUSD,
    avgR,
    tone,
    bestSessionName: bestSessionName || 'None',
    bestSessionProfit,
    worstSessionName,
    worstSessionProfit,
    worstSessionLossRate,
    worstDayLossRate,
    worstSetupLossRate,
    aPlusWinRate: benchmarkSetupWinRate,
    aPlusCount: benchmarkSetupCount,
    disciplineDisplayCount,
    disciplinePct,
    points,
    riskPoints,
    avoidanceProtocol
  };
};

export const ReviewsView = ({ reviews, trades = [] }) => {
  const { currency, symbol, convert, format } = useCurrency();
  const [subTab, setSubTab] = useState('daily');

  const formatUSD = (val) => {
    return format(val, { showSign: true, decimals: currency === 'JPY' ? 0 : 2 });
  };

  const timeframeLabel = useMemo(() => {
    if (subTab === 'daily') return 'today';
    if (subTab === 'weekly') return 'the last 7 days';
    if (subTab === 'monthly') return 'the last 30 days';
    return 'the last 365 days';
  }, [subTab]);

  // Strictly filter trades for the selected real-time audit timeframe
  const activePeriodTrades = useMemo(() => {
    if (!trades || !trades.length) return [];
    const todayStr = getLocalDateStr(new Date());
    const past7Str = getLocalDateStr(new Date(Date.now() - 7 * 24 * 60 * 60 * 1000));
    const past30Str = getLocalDateStr(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000));
    const past365Str = getLocalDateStr(new Date(Date.now() - 365 * 24 * 60 * 60 * 1000));

    if (subTab === 'daily') {
      return trades.filter(t => t.date === todayStr);
    }
    if (subTab === 'weekly') {
      return trades.filter(t => t.date >= past7Str);
    }
    if (subTab === 'monthly') {
      return trades.filter(t => t.date >= past30Str);
    }
    if (subTab === 'yearly') {
      return trades.filter(t => t.date >= past365Str);
    }
    return trades;
  }, [trades, subTab]);

  // Compute live dynamic analysis strictly from real-time period trades + all-time trades
  const analysisData = useMemo(() => {
    return computeAiEdgeConclusion(activePeriodTrades, trades, formatUSD, timeframeLabel);
  }, [activePeriodTrades, trades, formatUSD, timeframeLabel]);

  const fallbackReviewData = useMemo(() => {
    if (!activePeriodTrades || !activePeriodTrades.length) {
      return {
        hasData: false,
        tradeCount: 0,
        winRate: 0,
        totalProfitUSD: 0,
        avgProfitUSD: 0,
        avgDiscipline: 0,
        earlyExits: 0,
        earlyExitPct: 0
      };
    }
    const count = activePeriodTrades.length;
    const wins = activePeriodTrades.filter(t => t.result === 'WIN').length;
    const totalR = activePeriodTrades.reduce((sum, t) => sum + (Number(t.rResult) || (t.result === 'WIN' ? (t.rr || 1.5) : t.result === 'LOSS' ? -1 : 0)), 0);
    const avgR = totalR / count;
    const winRate = (wins / count) * 100;
    const earlyExits = activePeriodTrades.filter(isEarlyExitTrade).length;
    const avgDiscipline = activePeriodTrades.reduce((sum, t) => sum + getTradeDisciplineScore(t), 0) / count;
    const totalProfitUSD = activePeriodTrades.reduce((sum, t) => sum + getTradeProfitUSD(t), 0);
    const avgProfitUSD = count ? totalProfitUSD / count : 0;

    const winningTrades = activePeriodTrades.filter(t => t.result === 'WIN' || getTradeProfitUSD(t) > 0);
    const bestTrade = winningTrades.length > 0
      ? [...winningTrades].sort((a, b) => getTradeProfitUSD(b) - getTradeProfitUSD(a))[0]
      : (activePeriodTrades.length ? [...activePeriodTrades].sort((a, b) => getTradeProfitUSD(b) - getTradeProfitUSD(a))[0] : null);

    const losingTrades = activePeriodTrades.filter(t => t.result === 'LOSS' || getTradeProfitUSD(t) < 0 || (t.rResult !== undefined && t.rResult < 0));
    const worstTrade = losingTrades.length > 0
      ? [...losingTrades].sort((a, b) => getTradeProfitUSD(a) - getTradeProfitUSD(b))[0]
      : null;

    return {
      hasData: true,
      tradeCount: count,
      winRate,
      totalR,
      avgR,
      totalProfitUSD,
      avgProfitUSD,
      earlyExits,
      earlyExitPct: (earlyExits / count) * 100,
      avgDiscipline,
      bestTrade,
      worstTrade,
      hasLosses: losingTrades.length > 0
    };
  }, [activePeriodTrades]);

  const rawReviewData = reviews?.[subTab];
  const reviewData = fallbackReviewData.hasData
    ? fallbackReviewData
    : ((rawReviewData && rawReviewData.hasData && trades.length > 0) ? rawReviewData : fallbackReviewData);

  const totalProfitUSD = reviewData?.totalProfitUSD !== undefined
    ? reviewData.totalProfitUSD
    : (reviewData?.bestTrade && !reviewData?.worstTrade && reviewData?.tradeCount === 1
        ? getTradeProfitUSD(reviewData.bestTrade)
        : (reviewData?.totalR || 0) * 100);

  const avgProfitUSD = reviewData?.avgProfitUSD !== undefined
    ? reviewData.avgProfitUSD
    : (reviewData?.tradeCount ? totalProfitUSD / reviewData.tradeCount : 0);

  const hasLosingTrade = Boolean(
    reviewData?.worstTrade && (
      reviewData.worstTrade.result === 'LOSS' ||
      getTradeProfitUSD(reviewData.worstTrade) < 0 ||
      (reviewData.worstTrade.rResult !== undefined && reviewData.worstTrade.rResult < 0)
    )
  );

  const hasWinningTrade = Boolean(
    reviewData?.bestTrade && (
      reviewData.bestTrade.result === 'WIN' ||
      getTradeProfitUSD(reviewData.bestTrade) > 0 ||
      (reviewData.bestTrade.rResult !== undefined && reviewData.bestTrade.rResult > 0)
    )
  );

  const AvoidanceIcon = analysisData.avoidanceProtocol?.Icon || ShieldAlert;

  return (
    <div className="reviews-page" style={{ display: 'grid', gap: '22px' }}>
      {/* 1. Review Timeframe Switcher (Daily, Weekly, Monthly, 1 Year) */}
      <div className="reviews-timeframe-bar">
        <button
          type="button"
          className={subTab === 'daily' ? 'btn-primary' : 'btn-secondary'}
          onClick={() => setSubTab('daily')}
        >
          <Calendar size={14} />
          <span className="review-btn-full">Daily Performance Review</span>
          <span className="review-btn-short">Daily</span>
        </button>
        <button
          type="button"
          className={subTab === 'weekly' ? 'btn-primary' : 'btn-secondary'}
          onClick={() => setSubTab('weekly')}
        >
          <CalendarDays size={14} />
          <span className="review-btn-full">Weekly Rolling Audit (7 Days)</span>
          <span className="review-btn-short">Weekly (7D)</span>
        </button>
        <button
          type="button"
          className={subTab === 'monthly' ? 'btn-primary' : 'btn-secondary'}
          onClick={() => setSubTab('monthly')}
        >
          <CalendarRange size={14} />
          <span className="review-btn-full">Monthly Macro Audit (30 Days)</span>
          <span className="review-btn-short">Monthly (30D)</span>
        </button>
        <button
          type="button"
          className={subTab === 'yearly' ? 'btn-primary' : 'btn-secondary'}
          onClick={() => setSubTab('yearly')}
        >
          <CalendarCheck size={14} />
          <span className="review-btn-full">1 Year Macro Audit (365 Days)</span>
          <span className="review-btn-short">1 Year (365D)</span>
        </button>
      </div>

      <div style={{ display: 'grid', gap: '22px' }}>
        {/* 2. Top 5 KPI Cards (Responsive 2x2+1 grid on mobile) */}
        <div className="reviews-kpi-grid">
          <div className="kpi-card neutral">
            <div className="kpi-top">
              <span>Period Volume</span>
              <div className="kpi-icon"><BarChart3 size={15} /></div>
            </div>
            <div className="kpi-value">{reviewData.tradeCount || 0}</div>
            <p className="kpi-sub">Completed executions</p>
          </div>
          <div className={`kpi-card ${!reviewData.hasData ? 'neutral' : ((reviewData.winRate || 0) >= 50 ? 'positive' : 'negative')}`}>
            <div className="kpi-top">
              <span>Realized Win Rate</span>
              <div className="kpi-icon"><TrendingUp size={15} /></div>
            </div>
            <div className="kpi-value">{(reviewData.winRate || 0).toFixed(1)}%</div>
            <p className="kpi-sub">Target hit consistency</p>
          </div>
          <div className={`kpi-card ${!reviewData.hasData ? 'neutral' : (totalProfitUSD >= 0 ? 'positive' : 'negative')}`}>
            <div className="kpi-top">
              <span>Net Period Profit</span>
              <div className="kpi-icon"><DollarSign size={15} /></div>
            </div>
            <div className="kpi-value">{formatUSD(totalProfitUSD)}</div>
            <p className="kpi-sub">{formatUSD(avgProfitUSD)} avg / trade</p>
          </div>
          <div className={`kpi-card ${!reviewData.hasData ? 'neutral' : ((reviewData.avgDiscipline ?? 0) >= 75 ? 'positive' : 'warning')}`}>
            <div className="kpi-top">
              <span>Discipline Rating</span>
              <div className="kpi-icon"><Award size={15} /></div>
            </div>
            <div className="kpi-value">{reviewData.hasData ? `${Math.round(reviewData.avgDiscipline || 0)}/100` : '0/100'}</div>
            <p className="kpi-sub">Process compliance</p>
          </div>
          <div className={`kpi-card ${!reviewData.hasData ? 'neutral' : ((reviewData.earlyExits || 0) > 0 ? 'warning' : 'positive')}`}>
            <div className="kpi-top">
              <span>Early Exit Drag</span>
              <div className="kpi-icon"><Clock size={15} /></div>
            </div>
            <div className="kpi-value">{reviewData.earlyExits || 0} ({(reviewData.earlyExitPct || 0).toFixed(0)}%)</div>
            <p className="kpi-sub">Unrealized edge</p>
          </div>
        </div>

        {/* Empty State Banner when User Has Zero Trade Audits Yet */}
        {!analysisData.hasAllTimeAudits ? (
          <div className="dashboard-panel" style={{ textAlign: 'center', padding: '36px 24px', border: '1px dashed var(--border-medium)' }}>
            <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: 'rgba(100, 116, 139, 0.12)', display: 'grid', placeItems: 'center', margin: '0 auto 14px auto', color: 'var(--text-secondary)' }}>
              <BarChart3 size={22} />
            </div>
            <h4 style={{ margin: 0, fontSize: '1.08rem', fontWeight: '800' }}>No Trade Audits Logged Yet</h4>
          </div>
        ) : (
          <>
            {/* Actionable AI Avoidance Protocol & Execution Matrix (Directly below KPI cards) */}
            {analysisData.avoidanceProtocol && (
              <div className="ai-topic-box risk full-width">
                <div>
                  <div className="ai-box-header">
                    <div className="ai-box-badge-row">
                      <div className="ai-box-icon risk"><AvoidanceIcon size={16} /></div>
                      <h5 className="ai-box-title">{analysisData.avoidanceProtocol.title}</h5>
                    </div>
                    <span className="ai-box-tag risk">{analysisData.avoidanceProtocol.tag}</span>
                  </div>
                </div>

                <div className="ai-box-desc" style={{ marginTop: '6px' }}>
                  {analysisData.avoidanceProtocol.desc}
                </div>
              </div>
            )}

            {/* PART 1: AI Trading Edge Intelligence (Dedicated Topic Boxes) */}
            <div className="ai-section-container">
              <div className="ai-section-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div className="ai-pulse-icon">
                    <Sparkles size={17} />
                  </div>
                  <div>
                    <h4 className="ai-section-title">
                      AI Trading Edge Intelligence
                    </h4>
                    <span className="ai-section-subtitle">
                      Quantitative Performance Breakdown • Strategy &amp; Discipline Audit
                    </span>
                  </div>
                </div>
                <div className={`ai-expectancy-badge ${analysisData.tone === 'positive' ? 'positive' : analysisData.tone === 'neutral' ? 'neutral' : 'negative'}`}>
                  {analysisData.tone === 'positive' ? <TrendingUp size={13} /> : analysisData.tone === 'neutral' ? <Clock size={13} /> : <TrendingDown size={13} />}
                  <span>{analysisData.tone === 'positive' ? 'Positive Edge Audit' : analysisData.tone === 'neutral' ? 'No Period Audits' : 'Expectancy Review'}</span>
                </div>
              </div>

              {/* Dedicated Topic Boxes Grid */}
              <div className="ai-topics-grid cols-2">
                {analysisData.points.map((pt) => {
                  const BoxIcon = pt.Icon;
                  const colsClass = pt.metrics?.length === 4 || pt.metrics?.length === 2 ? 'cols-2' : 'cols-3';
                  return (
                    <div key={pt.num} className={`ai-topic-box ${pt.fullWidth ? 'full-width' : ''}`}>
                      <div>
                        <div className="ai-box-header">
                          <div className="ai-box-badge-row">
                            <div className="ai-box-icon"><BoxIcon size={16} /></div>
                            <h5 className="ai-box-title">{pt.title}</h5>
                          </div>
                          <span className="ai-box-tag">{pt.tag}</span>
                        </div>

                        {pt.metrics && pt.metrics.length > 0 && (
                          <div className={`ai-box-metrics-row ${colsClass}`} style={{ marginTop: '12px' }}>
                            {pt.metrics.map((m, idx) => (
                              <div key={idx} className="ai-box-metric-item">
                                <span className="label">{m.label}</span>
                                <span className="val" style={m.color ? { color: m.color } : {}}>
                                  {m.val}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="ai-box-desc" style={{ marginTop: '4px' }}>
                        {pt.desc}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* PART 2: Risk Leakage & Behavioral Friction Diagnostics (Dedicated Topic Boxes) */}
            <div className="ai-section-container">
              <div className="ai-section-header risk">
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div className="ai-pulse-icon risk">
                    <AlertTriangle size={17} />
                  </div>
                  <div>
                    <h4 className="ai-section-title">
                      Risk Leakage &amp; Behavioral Friction Diagnostics
                    </h4>
                    <span className="ai-section-subtitle risk">
                      <ShieldAlert size={13} />
                      Capital Protection Protocol • Weakness Detection &amp; Elimination Audit
                    </span>
                  </div>
                </div>
                {(() => {
                  const hasLeakage = analysisData.riskPoints.some(p => p.risk);
                  return (
                    <div className={`ai-expectancy-badge ${hasLeakage ? 'negative' : analysisData.hasAudits ? 'positive' : 'neutral'}`}>
                      {hasLeakage ? <AlertTriangle size={13} /> : analysisData.hasAudits ? <ShieldCheck size={13} /> : <Clock size={13} />}
                      <span>{hasLeakage ? 'Capital Leakage Detected' : analysisData.hasAudits ? 'Clean Execution Profile' : 'Awaiting Period Data'}</span>
                    </div>
                  );
                })()}
              </div>

              {/* Dedicated Risk Topic Boxes Grid */}
              <div className="ai-topics-grid">
                {analysisData.riskPoints.map((pt) => {
                  const BoxIcon = pt.Icon;
                  const colsClass = pt.metrics?.length === 4 || pt.metrics?.length === 2 ? 'cols-2' : 'cols-3';
                  const riskVariant = pt.risk ? 'risk' : '';
                  return (
                    <div key={pt.num} className={`ai-topic-box ${riskVariant} ${pt.fullWidth ? 'full-width' : ''}`}>
                      <div>
                        <div className="ai-box-header">
                          <div className="ai-box-badge-row">
                            <div className={`ai-box-icon ${riskVariant}`}><BoxIcon size={16} /></div>
                            <h5 className="ai-box-title">{pt.title}</h5>
                          </div>
                          <span className={`ai-box-tag ${riskVariant}`}>{pt.tag}</span>
                        </div>

                        {pt.metrics && pt.metrics.length > 0 && (
                          <div className={`ai-box-metrics-row ${colsClass}`} style={{ marginTop: '12px' }}>
                            {pt.metrics.map((m, idx) => (
                              <div key={idx} className="ai-box-metric-item">
                                <span className="label">{m.label}</span>
                                <span className="val" style={m.color ? { color: m.color } : {}}>
                                  {m.val}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="ai-box-desc" style={{ marginTop: '4px' }}>
                        {pt.desc}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {/* 4. Trade Highlights: Best vs Worst of Period */}
        {(reviewData.bestTrade || reviewData.worstTrade) && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '18px' }}>
            <div className="dashboard-panel review-highlight-card best" style={{ marginBottom: 0 }}>
              <h4 className="review-highlight-header" style={{ color: 'var(--profit)' }}>
                <ThumbsUp size={15} />
                <span>Highlight: Best Trade of Period</span>
              </h4>
              {hasWinningTrade ? (
                <div>
                  <p className="review-highlight-title">{reviewData.bestTrade.tradeName}</p>
                  <p className="review-highlight-meta">
                    {reviewData.bestTrade.date} • {reviewData.bestTrade.instrument} • {reviewData.bestTrade.session}
                  </p>
                  <div className="review-highlight-metrics">
                    <span className="review-highlight-pnl" style={{ color: 'var(--profit)' }}>
                      {formatUSD(getTradeProfitUSD(reviewData.bestTrade))}
                    </span>
                    <span className="review-highlight-pips positive">
                      {formatPipsStr(reviewData.bestTrade)}
                    </span>
                  </div>
                </div>
              ) : (
                <div style={{ padding: '4px 0' }}>
                  <p className="review-highlight-title" style={{ fontSize: '1.02rem' }}>No Winning Trades</p>
                  <p className="review-highlight-meta" style={{ marginBottom: 0 }}>
                    No profitable executions logged in this period.
                  </p>
                </div>
              )}
            </div>

            <div className={`dashboard-panel review-highlight-card ${hasLosingTrade ? 'worst' : 'clean'}`} style={{ marginBottom: 0 }}>
              {hasLosingTrade ? (
                <>
                  <h4 className="review-highlight-header" style={{ color: 'var(--loss)' }}>
                    <ThumbsDown size={15} />
                    <span>Friction: Worst Trade of Period</span>
                  </h4>
                  <div>
                    <p className="review-highlight-title">{reviewData.worstTrade.tradeName}</p>
                    <p className="review-highlight-meta">
                      {reviewData.worstTrade.date} • {reviewData.worstTrade.instrument} • {reviewData.worstTrade.session}
                    </p>
                    <div className="review-highlight-metrics">
                      <span className="review-highlight-pnl" style={{ color: 'var(--loss)' }}>
                        {formatUSD(getTradeProfitUSD(reviewData.worstTrade))}
                      </span>
                      <span className="review-highlight-pips negative">
                        {formatPipsStr(reviewData.worstTrade)}
                      </span>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <h4 className="review-highlight-header" style={{ color: 'var(--profit)' }}>
                    <Sparkles size={15} />
                    <span>Zero Friction: No Losses Logged</span>
                  </h4>
                  <div>
                    <p className="review-highlight-title" style={{ fontSize: '1.08rem' }}>100% Capital Preservation</p>
                    <p className="review-highlight-meta">
                      Zero losing trades recorded in this period. Every execution closed in profit or breakeven.
                    </p>
                    <div className="review-zero-friction-badge">
                      <ShieldCheck size={14} />
                      <span>Zero Negative Friction</span>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

