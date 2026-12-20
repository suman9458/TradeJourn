import React, { useState, useMemo } from 'react';
import { BarChart3, Clock, Compass, Brain, AlertOctagon, CalendarDays } from 'lucide-react';
import { useCurrency } from '../context/CurrencyContext';
import {
  normalizeTradeResult,
  getTradeProfitUSD,
  getTradePips,
  isWinningTrade
} from '../utils/tradeClassification';

const formatUSD = (val) => {
  const num = Number(val || 0);
  const sign = num > 0 ? '+' : num < 0 ? '-' : '';
  const abs = Math.abs(num);
  if (abs >= 1000000) return `${sign}$${(abs / 1000000).toFixed(2).replace(/\.00$/, '')}M`;
  if (abs >= 10000) return `${sign}$${(abs / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return `${sign}$${abs.toLocaleString('en-US')}`;
};

const sortByBestPerformance = (a, b) => {
  const wrA = Number(a.winRate || 0);
  const wrB = Number(b.winRate || 0);
  if (wrB !== wrA) return wrB - wrA;

  const profA = Number(a.totalProfit || 0);
  const profB = Number(b.totalProfit || 0);
  if (profB !== profA) return profB - profA;

  return (b.count || 0) - (a.count || 0);
};

const SETUP_GRADE_ORDER = ['A+', 'A', 'B+', 'B', 'C', 'D', 'No Setup', 'Unassigned'];

const sortSetupByAZ = (a, b) => {
  const idxA = SETUP_GRADE_ORDER.indexOf(a.setup);
  const idxB = SETUP_GRADE_ORDER.indexOf(b.setup);
  if (idxA !== -1 && idxB !== -1) return idxA - idxB;
  if (idxA !== -1) return -1;
  if (idxB !== -1) return 1;
  return String(a.setup || '').localeCompare(String(b.setup || ''), undefined, { sensitivity: 'base' });
};

/** Upper-right toggle for switching an analytics table between A-Z / calendar order and Best P&L. */
const SortToggle = ({ value, onChange, primaryLabel = 'A–Z', primaryValue = 'az', primaryTitle = 'Sort A–Z' }) => (
  <div className="analytics-sort-toggle">
    <button
      type="button"
      className={`btn-sort ${value === primaryValue ? 'active' : ''}`}
      onClick={() => onChange(primaryValue)}
      title={primaryTitle}
    >
      {primaryLabel}
    </button>
    <button
      type="button"
      className={`btn-sort ${value === 'profit' ? 'active' : ''}`}
      onClick={() => onChange('profit')}
      title="Sort by best P&L"
    >
      Best P&L
    </button>
  </div>
);

export const AnalyticsView = ({ breakdowns, trades = [] }) => {
  const { currency, symbol, convert, format } = useCurrency();

  const formatUSD = (val) => {
    return format(val, { showSign: true, decimals: currency === 'JPY' ? 0 : 2 });
  };
  const {
    setups: bkSetups = [],
    sessions: bkSessions = [],
    biases: bkBiases = [],
    emotions: bkEmotions = [],
    mistakes: bkMistakes = [],
    weekdays: bkWeekdays = []
  } = breakdowns || {};

  // Server breakdowns aggregate across 100% of user trading history (never capped by pagination)
  const hasServerBreakdowns = Boolean(
    breakdowns && (
      Array.isArray(breakdowns.setups) ||
      Array.isArray(breakdowns.sessions) ||
      Array.isArray(breakdowns.weekdays)
    )
  );

  const [setupSort, setSetupSort] = useState('profit'); // 'az' | 'profit'

  // 1. Setup Stats Breakdown
  const setupStats = useMemo(() => {
    const sorter = setupSort === 'az' ? sortSetupByAZ : sortByBestPerformance;
    if (hasServerBreakdowns) {
      return bkSetups.map(s => {
        const totProf = s.totalProfit !== undefined
          ? Math.round(s.totalProfit)
          : Math.round((s.totalR || 0) * 100);
        const cnt = s.count || 1;
        return {
          setup: s.setup,
          count: s.count,
          winRate: s.winRate || 0,
          avgPips: Math.round(s.avgPips || 0),
          avgProfit: s.avgProfit !== undefined ? Math.round(s.avgProfit) : Math.round(totProf / cnt),
          totalProfit: totProf
        };
      }).sort(sorter);
    }

    if (trades && trades.length > 0) {
      const map = {};
      for (const t of trades) {
        const key = t.setupRating || 'Unassigned';
        if (!map[key]) {
          map[key] = { setup: key, count: 0, wins: 0, totalPips: 0, totalProfit: 0 };
        }
        map[key].count += 1;
        if (isWinningTrade(t)) map[key].wins += 1;
        map[key].totalPips += getTradePips(t);
        map[key].totalProfit += getTradeProfitUSD(t);
      }

      return Object.values(map).map(s => ({
        setup: s.setup,
        count: s.count,
        winRate: (s.wins / s.count) * 100,
        avgPips: Math.round(s.totalPips / s.count),
        avgProfit: Math.round(s.totalProfit / s.count),
        totalProfit: Math.round(s.totalProfit)
      })).sort(sorter);
    }

    return [];
  }, [hasServerBreakdowns, trades, bkSetups, setupSort]);

  // 2. Session Stats Breakdown (Ranked Best Performance on Top)
  const sessionStats = useMemo(() => {
    if (hasServerBreakdowns) {
      return bkSessions.map(s => {
        const totProf = s.totalProfit !== undefined
          ? Math.round(s.totalProfit)
          : Math.round((s.totalR || 0) * 100);
        const cnt = s.count || 1;
        return {
          session: s.session,
          count: s.count,
          winRate: s.winRate || 0,
          avgPips: Math.round(s.avgPips || 0),
          avgProfit: s.avgProfit !== undefined ? Math.round(s.avgProfit) : Math.round(totProf / cnt),
          totalProfit: totProf
        };
      }).sort(sortByBestPerformance);
    }

    if (trades && trades.length > 0) {
      const map = {};
      for (const t of trades) {
        const key = t.session || 'Other';
        if (!map[key]) {
          map[key] = { session: key, count: 0, wins: 0, totalPips: 0, totalProfit: 0 };
        }
        map[key].count += 1;
        if (isWinningTrade(t)) map[key].wins += 1;
        map[key].totalPips += getTradePips(t);
        map[key].totalProfit += getTradeProfitUSD(t);
      }

      return Object.values(map).map(s => ({
        session: s.session,
        count: s.count,
        winRate: (s.wins / s.count) * 100,
        avgPips: Math.round(s.totalPips / s.count),
        avgProfit: Math.round(s.totalProfit / s.count),
        totalProfit: Math.round(s.totalProfit)
      })).sort(sortByBestPerformance);
    }

    return [];
  }, [hasServerBreakdowns, trades, bkSessions]);

  // 3. Weekday Performance & P&L Breakdown (Monday to Friday + Weekends)
  const [weekdaySort, setWeekdaySort] = useState('day'); // 'day' | 'profit'
  const weekdayStats = useMemo(() => {
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const dayOrder = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const map = {};
    dayOrder.forEach((name, idx) => {
      map[name] = {
        weekday: name,
        order: idx,
        count: 0,
        wins: 0,
        losses: 0,
        be: 0,
        totalPips: 0,
        totalProfit: 0,
        winRate: 0,
        avgPips: 0,
        avgProfit: 0
      };
    });

    if (hasServerBreakdowns && Array.isArray(bkWeekdays)) {
      for (const w of bkWeekdays) {
        if (!w?.weekday) continue;
        const idx = dayOrder.indexOf(w.weekday);
        map[w.weekday] = {
          weekday: w.weekday,
          order: idx !== -1 ? idx : 7,
          count: Number(w.count || 0),
          wins: Number(w.wins || 0),
          losses: Number(w.losses || 0),
          be: Number(w.be || 0),
          totalPips: Math.round(w.totalPips || 0),
          totalProfit: Math.round(w.totalProfit || 0),
          winRate: Number(w.winRate || 0),
          avgPips: Math.round(w.avgPips || 0),
          avgProfit: Math.round(w.avgProfit || 0)
        };
      }
      const list = Object.values(map).filter(
        d => d.count > 0 || ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'].includes(d.weekday)
      );
      if (weekdaySort === 'profit') {
        return [...list].sort(sortByBestPerformance);
      }
      return [...list].sort((a, b) => a.order - b.order);
    }

    if (trades && trades.length > 0) {
      for (const t of trades) {
        if (!t.date) continue;
        const parts = String(t.date).slice(0, 10).split('-');
        if (parts.length !== 3) continue;
        const y = Number(parts[0]);
        const m = Number(parts[1]);
        const d = Number(parts[2]);
        if (!y || !m || !d) continue;
        const dateObj = new Date(y, m - 1, d);
        if (isNaN(dateObj.getTime())) continue;
        const dayName = dayNames[dateObj.getDay()];
        if (!map[dayName]) {
          map[dayName] = {
            weekday: dayName,
            order: 7,
            count: 0,
            wins: 0,
            losses: 0,
            be: 0,
            totalPips: 0,
            totalProfit: 0
          };
        }
        map[dayName].count += 1;
        const norm = normalizeTradeResult(t);
        if (norm === 'WIN') map[dayName].wins += 1;
        else if (norm === 'LOSS') map[dayName].losses += 1;
        else if (norm === 'BE') map[dayName].be += 1;
        map[dayName].totalPips += getTradePips(t);
        map[dayName].totalProfit += getTradeProfitUSD(t);
      }
    }

    const list = Object.values(map)
      .filter(d => d.count > 0 || ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'].includes(d.weekday))
      .map(d => ({
        weekday: d.weekday,
        order: d.order,
        count: d.count,
        winRate: d.count > 0 ? (d.wins / d.count) * 100 : 0,
        avgPips: d.count > 0 ? Math.round(d.totalPips / d.count) : 0,
        avgProfit: d.count > 0 ? Math.round(d.totalProfit / d.count) : 0,
        totalProfit: Math.round(d.totalProfit)
      }));

    if (weekdaySort === 'profit') {
      return [...list].sort(sortByBestPerformance);
    }
    return [...list].sort((a, b) => a.order - b.order);
  }, [hasServerBreakdowns, bkWeekdays, trades, weekdaySort]);

  // 3. Market Bias Stats Breakdown (Ranked Best Performance on Top)
  const biasStats = useMemo(() => {
    if (hasServerBreakdowns) {
      return bkBiases.map(b => {
        const totProf = b.totalProfit !== undefined
          ? Math.round(b.totalProfit)
          : Math.round((b.totalR || 0) * 100);
        const cnt = b.count || 1;
        return {
          bias: b.bias,
          count: b.count,
          winRate: b.winRate || 0,
          avgPips: Math.round(b.avgPips || 0),
          avgProfit: b.avgProfit !== undefined ? Math.round(b.avgProfit) : Math.round(totProf / cnt),
          totalProfit: totProf
        };
      }).sort(sortByBestPerformance);
    }

    if (trades && trades.length > 0) {
      const map = {};
      for (const t of trades) {
        const key = t.bias || 'Neutral';
        if (!map[key]) {
          map[key] = { bias: key, count: 0, wins: 0, totalPips: 0, totalProfit: 0 };
        }
        map[key].count += 1;
        if (isWinningTrade(t)) map[key].wins += 1;
        map[key].totalPips += getTradePips(t);
        map[key].totalProfit += getTradeProfitUSD(t);
      }

      return Object.values(map).map(b => ({
        bias: b.bias,
        count: b.count,
        winRate: (b.wins / b.count) * 100,
        avgPips: Math.round(b.totalPips / b.count),
        avgProfit: Math.round(b.totalProfit / b.count),
        totalProfit: Math.round(b.totalProfit)
      })).sort(sortByBestPerformance);
    }

    return [];
  }, [hasServerBreakdowns, trades, bkBiases]);

  // 4. Emotional State Matrix Breakdown (Ranked Best Performance on Top)
  const emotionStats = useMemo(() => {
    if (hasServerBreakdowns) {
      return bkEmotions.map(e => {
        const totProf = e.totalProfit !== undefined
          ? Math.round(e.totalProfit)
          : Math.round((e.totalR || 0) * 100);
        const cnt = e.count || 1;
        return {
          emotion: e.emotion,
          count: e.count,
          winRate: e.winRate || 0,
          avgPips: Math.round(e.avgPips || 0),
          avgProfit: e.avgProfit !== undefined ? Math.round(e.avgProfit) : Math.round(totProf / cnt),
          totalProfit: totProf
        };
      }).sort(sortByBestPerformance);
    }

    if (trades && trades.length > 0) {
      const map = {};
      for (const t of trades) {
        const key = t.emotion || 'Calm';
        if (!map[key]) {
          map[key] = { emotion: key, count: 0, wins: 0, totalPips: 0, totalProfit: 0 };
        }
        map[key].count += 1;
        if (isWinningTrade(t)) map[key].wins += 1;
        map[key].totalPips += getTradePips(t);
        map[key].totalProfit += getTradeProfitUSD(t);
      }

      return Object.values(map).map(e => ({
        emotion: e.emotion,
        count: e.count,
        winRate: (e.wins / e.count) * 100,
        avgPips: Math.round(e.totalPips / e.count),
        avgProfit: Math.round(e.totalProfit / e.count),
        totalProfit: Math.round(e.totalProfit)
      })).sort(sortByBestPerformance);
    }

    return [];
  }, [hasServerBreakdowns, trades, bkEmotions]);

  // 5. Execution Mistakes Breakdown
  const mistakeStats = useMemo(() => {
    if (hasServerBreakdowns) {
      return bkMistakes.map(m => {
        const totProf = m.totalProfit !== undefined
          ? Math.round(m.totalProfit)
          : Math.round((m.totalR || 0) * 100);
        const cnt = m.count || 1;
        return {
          mistake: m.mistake,
          count: m.count,
          winRate: m.winRate || 0,
          avgPips: Math.round(m.avgPips || 0),
          avgProfit: m.avgProfit !== undefined ? Math.round(m.avgProfit) : Math.round(totProf / cnt),
          totalProfit: totProf
        };
      }).sort((a, b) => a.totalProfit - b.totalProfit);
    }

    if (trades && trades.length > 0) {
      const map = {};
      for (const t of trades) {
        const list = Array.isArray(t.mistakes) ? t.mistakes : (t.mistakes ? [t.mistakes] : []);
        for (const m of list) {
          if (!m || m === 'None') continue;
          if (!map[m]) {
            map[m] = { mistake: m, count: 0, wins: 0, totalPips: 0, totalProfit: 0 };
          }
          map[m].count += 1;
          if (isWinningTrade(t)) map[m].wins += 1;
          map[m].totalPips += getTradePips(t);
          map[m].totalProfit += getTradeProfitUSD(t);
        }
      }

      return Object.values(map).map(m => ({
        mistake: m.mistake,
        count: m.count,
        winRate: (m.wins / m.count) * 100,
        avgPips: Math.round(m.totalPips / m.count),
        avgProfit: Math.round(m.totalProfit / m.count),
        totalProfit: Math.round(m.totalProfit)
      })).sort((a, b) => a.totalProfit - b.totalProfit);
    }

    return [];
  }, [hasServerBreakdowns, trades, bkMistakes]);

  if (!breakdowns && (!trades || trades.length === 0)) {
    return (
      <div className="dashboard-panel poppins-page">
        <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '30px' }}>Loading analytics...</p>
      </div>
    );
  }

  return (
    <div className="poppins-page" style={{ display: 'grid', gap: '22px' }}>
      <div className="analytics-grid-two-col">
        
        {/* Setup Analysis */}
        <div className="dashboard-panel" style={{ marginBottom: 0 }}>
          <div className="panel-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <BarChart3 size={18} color="var(--profit)" />
              Setup Quality & Expectancy
            </h3>
            <SortToggle value={setupSort} onChange={setSetupSort} />
          </div>
          <div className="table-responsive analytics-table-responsive">
            <table className="analytics-table">
              <thead>
                <tr>
                  <th>
                    <span className="th-desktop">Setup Rating</span>
                    <span className="th-mobile">Rating</span>
                  </th>
                  <th>
                    <span className="th-desktop">Trades</span>
                    <span className="th-mobile">Trades</span>
                  </th>
                  <th>
                    <span className="th-desktop">Win Rate</span>
                    <span className="th-mobile">Win%</span>
                  </th>
                  <th>
                    <span className="th-desktop">Avg Pips</span>
                    <span className="th-mobile">Pips</span>
                  </th>
                  <th>
                    <span className="th-desktop">Avg Profit ({symbol})</span>
                    <span className="th-mobile">Avg {symbol}</span>
                  </th>
                  <th>
                    <span className="th-desktop">Net Profit ({symbol})</span>
                    <span className="th-mobile">Net {symbol}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {setupStats.map((s, idx) => (
                  <tr key={idx}>
                    <td>
                      <span className={`pill-grade ${s.setup.toLowerCase().replace(/[^a-z]/g, '')}`}>
                        {s.setup}
                      </span>
                    </td>
                    <td style={{ fontWeight: '600' }}>{s.count}</td>
                    <td>
                      <div className="analytics-winrate-cell">
                        <div className="winrate-bar-track" style={{ width: '50px', height: '6px', background: 'rgba(255,255,255,0.08)', borderRadius: '4px', overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${s.winRate}%`, background: s.winRate >= 50 ? 'var(--profit)' : 'var(--loss)' }}></div>
                        </div>
                        <span style={{ fontWeight: '700', color: s.winRate >= 50 ? 'var(--profit)' : 'var(--loss)' }}>
                          {s.winRate.toFixed(1)}%
                        </span>
                      </div>
                    </td>
                    <td style={{ fontWeight: '700', fontFamily: 'var(--font-mono)' }}>
                      {s.avgPips >= 0 ? '+' : ''}{s.avgPips}
                    </td>
                    <td style={{ fontWeight: '700', fontFamily: 'var(--font-mono)', color: s.avgProfit >= 0 ? 'var(--profit)' : 'var(--loss)' }}>
                      {formatUSD(s.avgProfit)}
                    </td>
                    <td style={{ fontWeight: '800', fontFamily: 'var(--font-mono)', color: s.totalProfit >= 0 ? 'var(--profit)' : 'var(--loss)' }}>
                      {formatUSD(s.totalProfit)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Session Analysis */}
        <div className="dashboard-panel" style={{ marginBottom: 0 }}>
          <div className="panel-header">
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Clock size={18} color="var(--accent-cyan)" />
              Session Liquidity & Performance
            </h3>
          </div>
          <div className="table-responsive analytics-table-responsive">
            <table className="analytics-table">
              <thead>
                <tr>
                  <th>
                    <span className="th-desktop">Session</span>
                    <span className="th-mobile">Session</span>
                  </th>
                  <th>
                    <span className="th-desktop">Trades</span>
                    <span className="th-mobile">Trades</span>
                  </th>
                  <th>
                    <span className="th-desktop">Win Rate</span>
                    <span className="th-mobile">Win%</span>
                  </th>
                  <th>
                    <span className="th-desktop">Avg Pips</span>
                    <span className="th-mobile">Pips</span>
                  </th>
                  <th>
                    <span className="th-desktop">Avg Profit ({symbol})</span>
                    <span className="th-mobile">Avg {symbol}</span>
                  </th>
                  <th>
                    <span className="th-desktop">Net Profit ({symbol})</span>
                    <span className="th-mobile">Net {symbol}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {sessionStats.map((s, idx) => (
                  <tr key={idx}>
                    <td className="analytics-cat-name" style={{ fontWeight: '700' }}>{s.session}</td>
                    <td style={{ fontWeight: '600' }}>{s.count}</td>
                    <td>
                      <div className="analytics-winrate-cell">
                        <div className="winrate-bar-track" style={{ width: '50px', height: '6px', background: 'rgba(255,255,255,0.08)', borderRadius: '4px', overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${s.winRate}%`, background: s.winRate >= 50 ? 'var(--profit)' : 'var(--loss)' }}></div>
                        </div>
                        <span style={{ fontWeight: '700', color: s.winRate >= 50 ? 'var(--profit)' : 'var(--loss)' }}>
                          {s.winRate.toFixed(1)}%
                        </span>
                      </div>
                    </td>
                    <td style={{ fontWeight: '700', fontFamily: 'var(--font-mono)' }}>
                      {s.avgPips >= 0 ? '+' : ''}{s.avgPips}
                    </td>
                    <td style={{ fontWeight: '700', fontFamily: 'var(--font-mono)', color: s.avgProfit >= 0 ? 'var(--profit)' : 'var(--loss)' }}>
                      {formatUSD(s.avgProfit)}
                    </td>
                    <td style={{ fontWeight: '800', fontFamily: 'var(--font-mono)', color: s.totalProfit >= 0 ? 'var(--profit)' : 'var(--loss)' }}>
                      {formatUSD(s.totalProfit)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Row 2: Weekday Performance & Market Bias */}
      <div className="analytics-grid-two-col">
        {/* Weekday Performance & P&L */}
        <div className="dashboard-panel" style={{ marginBottom: 0 }}>
          <div className="panel-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <CalendarDays size={18} color="var(--accent-cyan)" />
              Weekday Performance & P&L
            </h3>
            <SortToggle
              value={weekdaySort}
              onChange={setWeekdaySort}
              primaryLabel="Mon–Sun"
              primaryValue="day"
              primaryTitle="Calendar Mon–Sun order"
            />
          </div>
          <div className="table-responsive analytics-table-responsive">
            <table className="analytics-table">
              <thead>
                <tr>
                  <th>
                    <span className="th-desktop">Weekday</span>
                    <span className="th-mobile">Day</span>
                  </th>
                  <th>
                    <span className="th-desktop">Trades</span>
                    <span className="th-mobile">Trades</span>
                  </th>
                  <th>
                    <span className="th-desktop">Win Rate</span>
                    <span className="th-mobile">Win%</span>
                  </th>
                  <th>
                    <span className="th-desktop">Avg Pips</span>
                    <span className="th-mobile">Pips</span>
                  </th>
                  <th>
                    <span className="th-desktop">Avg Profit ({symbol})</span>
                    <span className="th-mobile">Avg {symbol}</span>
                  </th>
                  <th>
                    <span className="th-desktop">Net Profit ({symbol})</span>
                    <span className="th-mobile">Net {symbol}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {weekdayStats.map((w, idx) => (
                  <tr key={idx}>
                    <td className="analytics-cat-name" style={{ fontWeight: '700' }}>
                      {w.weekday}
                    </td>
                    <td style={{ fontWeight: '600' }}>{w.count}</td>
                    <td>
                      {w.count > 0 ? (
                        <div className="analytics-winrate-cell">
                          <div className="winrate-bar-track" style={{ width: '50px', height: '6px', background: 'rgba(255,255,255,0.08)', borderRadius: '4px', overflow: 'hidden' }}>
                            <div style={{ height: '100%', width: `${w.winRate}%`, background: w.winRate >= 50 ? 'var(--profit)' : 'var(--loss)' }}></div>
                          </div>
                          <span style={{ fontWeight: '700', color: w.winRate >= 50 ? 'var(--profit)' : 'var(--loss)' }}>
                            {w.winRate.toFixed(1)}%
                          </span>
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>—</span>
                      )}
                    </td>
                    <td style={{ fontWeight: '700', fontFamily: 'var(--font-mono)' }}>
                      {w.count > 0 ? `${w.avgPips >= 0 ? '+' : ''}${w.avgPips}` : '—'}
                    </td>
                    <td style={{ fontWeight: '700', fontFamily: 'var(--font-mono)', color: w.count > 0 ? (w.avgProfit >= 0 ? 'var(--profit)' : 'var(--loss)') : 'var(--text-muted)' }}>
                      {w.count > 0 ? formatUSD(w.avgProfit) : '—'}
                    </td>
                    <td style={{ fontWeight: '800', fontFamily: 'var(--font-mono)', color: w.count > 0 ? (w.totalProfit >= 0 ? 'var(--profit)' : 'var(--loss)') : 'var(--text-muted)' }}>
                      {w.count > 0 ? formatUSD(w.totalProfit) : '$0'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Bias Alignment */}
        <div className="dashboard-panel" style={{ marginBottom: 0 }}>
          <div className="panel-header">
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Compass size={18} color="var(--warning)" />
              Market Bias Execution
            </h3>
          </div>
          <div className="table-responsive analytics-table-responsive">
            <table className="analytics-table">
              <thead>
                <tr>
                  <th>
                    <span className="th-desktop">Bias</span>
                    <span className="th-mobile">Bias</span>
                  </th>
                  <th>
                    <span className="th-desktop">Trades</span>
                    <span className="th-mobile">Trades</span>
                  </th>
                  <th>
                    <span className="th-desktop">Win Rate</span>
                    <span className="th-mobile">Win%</span>
                  </th>
                  <th>
                    <span className="th-desktop">Avg Pips</span>
                    <span className="th-mobile">Pips</span>
                  </th>
                  <th>
                    <span className="th-desktop">Avg Profit ({symbol})</span>
                    <span className="th-mobile">Avg {symbol}</span>
                  </th>
                  <th>
                    <span className="th-desktop">Net Profit ({symbol})</span>
                    <span className="th-mobile">Net {symbol}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {biasStats.map((b, idx) => (
                  <tr key={idx}>
                    <td>
                      <span className={`badge ${b.bias === 'Bullish' ? 'badge-win' : b.bias === 'Bearish' ? 'badge-loss' : 'badge-be'}`}>
                        {b.bias}
                      </span>
                    </td>
                    <td style={{ fontWeight: '600' }}>{b.count}</td>
                    <td>
                      <div className="analytics-winrate-cell">
                        <div className="winrate-bar-track" style={{ width: '50px', height: '6px', background: 'rgba(255,255,255,0.08)', borderRadius: '4px', overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${b.winRate}%`, background: b.winRate >= 50 ? 'var(--profit)' : 'var(--loss)' }}></div>
                        </div>
                        <span style={{ color: b.winRate >= 50 ? 'var(--profit)' : 'var(--loss)', fontWeight: '700' }}>
                          {b.winRate.toFixed(1)}%
                        </span>
                      </div>
                    </td>
                    <td style={{ fontWeight: '700', fontFamily: 'var(--font-mono)' }}>
                      {b.avgPips >= 0 ? '+' : ''}{b.avgPips}
                    </td>
                    <td style={{ fontWeight: '700', fontFamily: 'var(--font-mono)', color: b.avgProfit >= 0 ? 'var(--profit)' : 'var(--loss)' }}>
                      {formatUSD(b.avgProfit)}
                    </td>
                    <td style={{ fontWeight: '800', fontFamily: 'var(--font-mono)', color: b.totalProfit >= 0 ? 'var(--profit)' : 'var(--loss)' }}>
                      {formatUSD(b.totalProfit)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Row 3: Emotion Matrix & Capital Drain Analysis */}
      <div className="analytics-grid-two-col">
        {/* Emotion Matrix */}
        <div className="dashboard-panel" style={{ marginBottom: 0 }}>
          <div className="panel-header">
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Brain size={18} color="var(--accent-purple)" />
              Trader Emotional State Matrix
            </h3>
          </div>
          <div className="table-responsive analytics-table-responsive">
            <table className="analytics-table">
              <thead>
                <tr>
                  <th>
                    <span className="th-desktop">Emotion</span>
                    <span className="th-mobile">Emotion</span>
                  </th>
                  <th>
                    <span className="th-desktop">Count</span>
                    <span className="th-mobile">Count</span>
                  </th>
                  <th>
                    <span className="th-desktop">Win Rate</span>
                    <span className="th-mobile">Win%</span>
                  </th>
                  <th>
                    <span className="th-desktop">Avg Pips</span>
                    <span className="th-mobile">Pips</span>
                  </th>
                  <th>
                    <span className="th-desktop">Avg Profit ({symbol})</span>
                    <span className="th-mobile">Avg {symbol}</span>
                  </th>
                  <th>
                    <span className="th-desktop">Net Profit ({symbol})</span>
                    <span className="th-mobile">Net {symbol}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {emotionStats.map((e, idx) => (
                  <tr key={idx}>
                    <td className="analytics-cat-name" style={{ fontWeight: '600', color: ['Fear', 'FOMO', 'Revenge', 'Greed'].includes(e.emotion) ? 'var(--loss)' : undefined }}>
                      {e.emotion}
                    </td>
                    <td style={{ fontWeight: '600' }}>{e.count}</td>
                    <td>
                      <div className="analytics-winrate-cell">
                        <div className="winrate-bar-track" style={{ width: '50px', height: '6px', background: 'rgba(255,255,255,0.08)', borderRadius: '4px', overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${e.winRate}%`, background: e.winRate >= 50 ? 'var(--profit)' : 'var(--loss)' }}></div>
                        </div>
                        <span style={{ color: e.winRate >= 50 ? 'var(--profit)' : 'var(--loss)', fontWeight: '700' }}>
                          {e.winRate.toFixed(1)}%
                        </span>
                      </div>
                    </td>
                    <td style={{ fontWeight: '700', fontFamily: 'var(--font-mono)' }}>
                      {e.avgPips >= 0 ? '+' : ''}{e.avgPips}
                    </td>
                    <td style={{ fontWeight: '700', fontFamily: 'var(--font-mono)', color: e.avgProfit >= 0 ? 'var(--profit)' : 'var(--loss)' }}>
                      {formatUSD(e.avgProfit)}
                    </td>
                    <td style={{ fontWeight: '800', fontFamily: 'var(--font-mono)', color: e.totalProfit >= 0 ? 'var(--profit)' : 'var(--loss)' }}>
                      {formatUSD(e.totalProfit)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Mistake Frequency & Negative Profit Drain */}
        <div className="dashboard-panel" style={{ marginBottom: 0 }}>
          <div className="panel-header">
            <div>
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--loss)' }}>
                <AlertOctagon size={18} />
                Capital Drain Analysis: Mistakes
              </h3>
            </div>
          </div>
          <div className="table-responsive analytics-table-responsive">
            <table className="analytics-table">
              <thead>
                <tr>
                  <th>
                    <span className="th-desktop">Mistake Category</span>
                    <span className="th-mobile">Mistake</span>
                  </th>
                  <th>
                    <span className="th-desktop">Frequency</span>
                    <span className="th-mobile">Freq</span>
                  </th>
                  <th>
                    <span className="th-desktop">Win Rate</span>
                    <span className="th-mobile">Win%</span>
                  </th>
                  <th>
                    <span className="th-desktop">Avg Pips</span>
                    <span className="th-mobile">Pips</span>
                  </th>
                  <th>
                    <span className="th-desktop">Avg Drain ({symbol})</span>
                    <span className="th-mobile">Avg {symbol}</span>
                  </th>
                  <th>
                    <span className="th-desktop">Cumulative P&L Drain ({symbol})</span>
                    <span className="th-mobile">Total {symbol}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {mistakeStats.length === 0 ? (
                  <tr>
                    <td colSpan="6" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '28px' }}>
                      No execution mistakes logged yet. Flawless process adherence!
                    </td>
                  </tr>
                ) : (
                  mistakeStats.map((m, idx) => (
                    <tr key={idx}>
                      <td style={{ fontWeight: '700', color: 'var(--loss)' }}>{m.mistake}</td>
                      <td style={{ fontWeight: '600' }}>{m.count}</td>
                      <td>
                        <div className="analytics-winrate-cell">
                          <div className="winrate-bar-track" style={{ width: '50px', height: '6px', background: 'rgba(255,255,255,0.08)', borderRadius: '4px', overflow: 'hidden' }}>
                            <div style={{ height: '100%', width: `${m.winRate}%`, background: m.winRate >= 50 ? 'var(--profit)' : 'var(--loss)' }}></div>
                          </div>
                          <span style={{ color: m.winRate >= 50 ? 'var(--profit)' : 'var(--loss)', fontWeight: '700' }}>
                            {m.winRate.toFixed(1)}%
                          </span>
                        </div>
                      </td>
                      <td style={{ fontWeight: '700', fontFamily: 'var(--font-mono)' }}>
                        {m.avgPips >= 0 ? '+' : ''}{m.avgPips}
                      </td>
                      <td style={{ fontWeight: '700', fontFamily: 'var(--font-mono)', color: m.avgProfit <= 0 ? 'var(--loss)' : 'var(--profit)' }}>
                        {formatUSD(m.avgProfit)}
                      </td>
                      <td style={{ fontWeight: '800', fontFamily: 'var(--font-mono)', color: m.totalProfit <= 0 ? 'var(--loss)' : 'var(--profit)' }}>
                        {formatUSD(m.totalProfit)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
