import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useCurrency } from '../context/CurrencyContext';
import { api } from '../services/api';
import {
  isCompletedTrade,
  getTradeProfitUSD,
  getTradePips,
  getLocalTodayDateString,
  buildCalendarWeekRows,
  summarizeCalendarMonth
} from '../utils/tradeClassification';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const CalendarView = ({
  stats = null,
  trades = [],
  recentTrades = [],
  breakdowns = null
}) => {
  const { currency, convert, format } = useCurrency();

  const formatExactPnL = useCallback((usdAmount) => {
    const num = Number(usdAmount) || 0;
    const safeNum = Object.is(num, -0) || Math.abs(num) < 0.005 ? 0 : num;
    const converted = currency === 'JPY' ? Math.round(convert(safeNum)) : convert(safeNum);
    const hasFraction = currency !== 'JPY' && Math.abs(converted - Math.round(converted)) >= 0.005;
    return format(safeNum, {
      forceSign: true,
      decimals: hasFraction ? 2 : 0
    });
  }, [currency, convert, format]);

  const allTrades = useMemo(() => {
    if (Array.isArray(trades) && trades.length > 0) return trades.filter(Boolean);
    if (Array.isArray(recentTrades) && recentTrades.length > 0) return recentTrades.filter(Boolean);
    return [];
  }, [trades, recentTrades]);

  const availableYears = useMemo(() => {
    const currentYear = getLocalTodayDateString().slice(0, 4);
    const years = new Set([currentYear]);
    if (Array.isArray(breakdowns?.availableYears) && breakdowns.availableYears.length > 0) {
      breakdowns.availableYears.forEach((y) => {
        if (y && /^\d{4}$/.test(String(y))) years.add(String(y));
      });
    } else {
      allTrades.forEach((t) => {
        const y = t.date ? String(t.date).slice(0, 4) : '';
        if (y && /^\d{4}$/.test(y)) years.add(y);
      });
    }
    return Array.from(years).sort().reverse();
  }, [breakdowns, allTrades]);

  const [selectedMonth, setSelectedMonth] = useState(() => {
    const now = new Date();
    return `${MONTH_NAMES[now.getMonth()]} ${now.getFullYear()}`;
  });
  const [calendarApiDays, setCalendarApiDays] = useState(null);

  const availableMonths = useMemo(() => {
    const monthsSet = new Set();
    const curYear = getLocalTodayDateString().slice(0, 4);
    const years = new Set(availableYears && availableYears.length > 0 ? availableYears : [curYear]);

    if (selectedMonth) {
      const parts = selectedMonth.split(' ');
      if (parts[1]) years.add(parts[1]);
    }

    Array.from(years).sort().reverse().forEach((yr) => {
      MONTH_NAMES.forEach((m) => {
        monthsSet.add(`${m} ${yr}`);
      });
    });

    return Array.from(monthsSet);
  }, [availableYears, selectedMonth]);

  useEffect(() => {
    if (!stats && !breakdowns && allTrades.length === 0) {
      setCalendarApiDays(null);
      return;
    }
    const [mName, yStr] = String(selectedMonth || '').split(' ');
    const mIdx = MONTH_NAMES.indexOf(mName);
    const yNum = parseInt(yStr, 10) || new Date().getFullYear();
    const safeM = mIdx >= 0 ? mIdx + 1 : new Date().getMonth() + 1;
    const monthParam = `${yNum}-${String(safeM).padStart(2, '0')}`;

    const controller = new AbortController();
    api.getCalendarStats({ month: monthParam }, { signal: controller.signal })
      .then((res) => {
        if (res?.success && res.days) {
          setCalendarApiDays({ month: monthParam, days: res.days });
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [selectedMonth, stats?.totalTrades, stats?.totalProfit, breakdowns, allTrades.length]);

  const handlePrevMonth = () => {
    const [mName, yStr] = String(selectedMonth || '').split(' ');
    let mIdx = MONTH_NAMES.indexOf(mName);
    let y = parseInt(yStr, 10);
    if (mIdx === -1 || Number.isNaN(y)) return;

    if (mIdx === 0) {
      mIdx = 11;
      y -= 1;
    } else {
      mIdx -= 1;
    }
    setSelectedMonth(`${MONTH_NAMES[mIdx]} ${y}`);
  };

  const handleNextMonth = () => {
    const [mName, yStr] = String(selectedMonth || '').split(' ');
    let mIdx = MONTH_NAMES.indexOf(mName);
    let y = parseInt(yStr, 10);
    if (mIdx === -1 || Number.isNaN(y)) return;

    if (mIdx === 11) {
      mIdx = 0;
      y += 1;
    } else {
      mIdx += 1;
    }
    setSelectedMonth(`${MONTH_NAMES[mIdx]} ${y}`);
  };

  const calendarDays = useMemo(() => {
    const [monthName, yearStr] = String(selectedMonth || '').split(' ');
    const mIdx = MONTH_NAMES.indexOf(monthName);
    const yearNum = parseInt(yearStr, 10) || new Date().getFullYear();
    const safeMonthIdx = mIdx >= 0 ? mIdx : new Date().getMonth();
    const daysInMonth = new Date(yearNum, safeMonthIdx + 1, 0).getDate();

    const mPrefix = `${yearNum}-${String(safeMonthIdx + 1).padStart(2, '0')}`;

    const firstDayDate = new Date(yearNum, safeMonthIdx, 1);
    const firstDayJs = firstDayDate.getDay();
    const leadingPadCount = (firstDayJs + 6) % 7;

    const prevMonthDaysCount = new Date(yearNum, safeMonthIdx, 0).getDate();
    const prevMonthNum = safeMonthIdx === 0 ? 12 : safeMonthIdx;
    const prevYearNum = safeMonthIdx === 0 ? yearNum - 1 : yearNum;
    const prevPrefix = `${prevYearNum}-${String(prevMonthNum).padStart(2, '0')}`;

    const resolveDayCellMetrics = (dateKey) => {
      const apiDaysForSelectedMonth = calendarApiDays?.month === mPrefix ? calendarApiDays.days : null;
      if (apiDaysForSelectedMonth) {
        const entry = apiDaysForSelectedMonth[dateKey];
        if (!entry || entry.tradesCount === 0) {
          return { status: 'none', pips: 0, dayProfit: 0, profitText: null, tradesCount: 0 };
        }
        const dayProfit = Number(Number(entry.profitUSD || 0).toFixed(2));
        const pips = Number(Number(entry.pips || 0).toFixed(1));
        let status = 'be';
        if (dayProfit > 0 || (dayProfit === 0 && pips > 0)) status = 'win';
        else if (dayProfit < 0 || (dayProfit === 0 && pips < 0)) status = 'loss';
        return {
          status,
          pips,
          dayProfit,
          profitText: formatExactPnL(dayProfit),
          tradesCount: entry.tradesCount
        };
      }

      const dayTrades = allTrades.filter((t) => t?.date === dateKey && isCompletedTrade(t));
      if (dayTrades.length === 0) {
        return { status: 'none', pips: 0, dayProfit: 0, profitText: null, tradesCount: 0 };
      }
      const pips = Number(dayTrades.reduce((sum, t) => sum + getTradePips(t), 0).toFixed(1));
      const dayProfit = Number(dayTrades.reduce((sum, t) => sum + getTradeProfitUSD(t), 0).toFixed(2));
      let status = 'be';
      if (dayProfit > 0 || (dayProfit === 0 && pips > 0)) status = 'win';
      else if (dayProfit < 0 || (dayProfit === 0 && pips < 0)) status = 'loss';
      return {
        status,
        pips,
        dayProfit,
        profitText: formatExactPnL(dayProfit),
        tradesCount: dayTrades.length
      };
    };

    const days = [];

    for (let p = leadingPadCount - 1; p >= 0; p--) {
      const prevDayNum = prevMonthDaysCount - p;
      const prevDayStr = String(prevDayNum).padStart(2, '0');
      const prevDateKey = `${prevPrefix}-${prevDayStr}`;
      const metrics = resolveDayCellMetrics(prevDateKey);

      days.push({
        id: `prev-${prevDateKey}`,
        day: prevDayNum,
        isOtherMonth: true,
        dateKey: prevDateKey,
        dayResult: metrics.status,
        status: metrics.status === 'none' ? 'none other-month' : `${metrics.status} other-month`,
        pipsNum: metrics.pips,
        pips: `${metrics.pips >= 0 ? '+' : ''}${Math.round(metrics.pips)}`,
        profitUSD: metrics.dayProfit,
        profitText: metrics.profitText,
        tradesCount: metrics.tradesCount
      });
    }

    const todayStr = getLocalTodayDateString();
    for (let day = 1; day <= daysInMonth; day++) {
      const dayStr = String(day).padStart(2, '0');
      const dateKey = `${mPrefix}-${dayStr}`;
      const metrics = resolveDayCellMetrics(dateKey);
      const isToday = dateKey === todayStr;

      days.push({
        id: `cur-${dateKey}`,
        day,
        isOtherMonth: false,
        isToday,
        dateKey,
        dayResult: metrics.status,
        status: isToday ? `${metrics.status} is-today` : metrics.status,
        pipsNum: metrics.pips,
        pips: `${metrics.pips >= 0 ? '+' : ''}${Math.round(metrics.pips)}`,
        profitUSD: metrics.dayProfit,
        profitText: metrics.profitText,
        tradesCount: metrics.tradesCount
      });
    }

    const totalCurrentCells = days.length;
    const remainingInRow = (7 - (totalCurrentCells % 7)) % 7;
    const targetTotal = (totalCurrentCells + remainingInRow <= 35) ? 35 : (totalCurrentCells + remainingInRow <= 42 ? 42 : totalCurrentCells + remainingInRow);
    const trailingCount = targetTotal - totalCurrentCells;

    const nextMonthNum = safeMonthIdx === 11 ? 1 : safeMonthIdx + 2;
    const nextYearNum = safeMonthIdx === 11 ? yearNum + 1 : yearNum;
    const nextPrefix = `${nextYearNum}-${String(nextMonthNum).padStart(2, '0')}`;

    for (let nextDay = 1; nextDay <= trailingCount; nextDay++) {
      const nextDayStr = String(nextDay).padStart(2, '0');
      const nextDateKey = `${nextPrefix}-${nextDayStr}`;
      const metrics = resolveDayCellMetrics(nextDateKey);

      days.push({
        id: `next-${nextDateKey}`,
        day: nextDay,
        isOtherMonth: true,
        dateKey: nextDateKey,
        dayResult: metrics.status,
        status: metrics.status === 'none' ? 'none other-month' : `${metrics.status} other-month`,
        pipsNum: metrics.pips,
        pips: `${metrics.pips >= 0 ? '+' : ''}${Math.round(metrics.pips)}`,
        profitUSD: metrics.dayProfit,
        profitText: metrics.profitText,
        tradesCount: metrics.tradesCount
      });
    }

    return days;
  }, [calendarApiDays, allTrades, selectedMonth, formatExactPnL]);

  const calendarWeekRows = useMemo(() => buildCalendarWeekRows(calendarDays), [calendarDays]);

  const calendarMonthSummary = useMemo(() => summarizeCalendarMonth(calendarDays), [calendarDays]);

  return (
    <div className="modern-dashboard-wrapper poppins-page">
      <div className="modern-charts-grid-row4">
        <div className="modern-panel daily-pips-panel daily-pips-panel-full">
          <div className="panel-top-bar">
            <div>
              <h3>Monthly Calendar</h3>
              <p className="panel-sub">Day-by-day distribution</p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <button
                type="button"
                className="btn-month-nav"
                onClick={handlePrevMonth}
                title="Previous Month"
                aria-label="Previous Month"
              >
                <ChevronLeft size={15} />
              </button>

              <div className="panel-select-wrap">
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                >
                  {availableMonths.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} className="select-arrow" />
              </div>

              <button
                type="button"
                className="btn-month-nav"
                onClick={handleNextMonth}
                title="Next Month"
                aria-label="Next Month"
              >
                <ChevronRight size={15} />
              </button>
            </div>
          </div>

          <div className="calendar-heatmap-container">
            <div className="calendar-weekdays-header">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => (
                <span key={w} className={`weekday-col-title ${w === 'Sat' || w === 'Sun' ? 'weekend' : ''}`}>{w}</span>
              ))}
              <span className="weekday-col-title weekly-total-col-title">Weekly P&amp;L</span>
            </div>

            <div className="calendar-days-grid">
              {calendarWeekRows.map((week) => {
                const weekProfitText = formatExactPnL(week.profitUSD);
                const firstDate = week.days[0]?.dateKey;
                const lastDate = week.days[week.days.length - 1]?.dateKey;
                const weekRangeLabel = firstDate && lastDate ? `${firstDate} to ${lastDate}` : `Week ${week.weekIndex}`;
                return (
                  <React.Fragment key={`week-row-${week.weekIndex}`}>
                    {week.days.map((c) => (
                      <div
                        key={c.id || `${c.isOtherMonth ? 'other' : 'cur'}-${c.day}`}
                        className={`calendar-day-cell ${c.status}`}
                        title={c.isOtherMonth ? `${c.dateKey}: Outside ${selectedMonth}${c.profitText ? ` (${c.profitText} • ${c.tradesCount} trade${c.tradesCount !== 1 ? 's' : ''})` : ''}` : `${selectedMonth} ${c.day}: ${c.profitText ? `${c.profitText} Net P&L • ` : ''}${c.pips} Pips (${c.tradesCount} trade${c.tradesCount !== 1 ? 's' : ''})`}
                      >
                        <span className="day-number">{c.day}</span>
                        {c.profitText && (
                          <span className="day-profit-text">{c.profitText}</span>
                        )}
                      </div>
                    ))}
                    <div
                      className={`calendar-week-cell ${week.status}`}
                      title={week.tradesCount > 0 ? `${weekRangeLabel}: ${weekProfitText} (${week.tradesCount} trade${week.tradesCount !== 1 ? 's' : ''})` : `${weekRangeLabel}: No trades`}
                    >
                      <span className="week-label">Week {week.weekIndex}</span>
                      <span className="week-profit-text">
                        {week.tradesCount > 0 ? weekProfitText : formatExactPnL(0)}
                      </span>
                      {week.tradesCount > 0 && (
                        <span className="week-trades-count">
                          {week.tradesCount} {week.tradesCount === 1 ? 'trade' : 'trades'}
                        </span>
                      )}
                    </div>
                  </React.Fragment>
                );
              })}
            </div>

            <div className="calendar-day-summary" aria-label="Monthly trading days breakdown">
              <div className="calendar-day-summary-pills">
                <span className="day-sum-pill win">{calendarMonthSummary.winDays} Win Days</span>
                <span className="day-sum-pill loss">{calendarMonthSummary.lossDays} Loss Days</span>
                <span className="day-sum-pill be">{calendarMonthSummary.beDays} BE Days</span>
                <span className="day-sum-pill wr">Day WR {calendarMonthSummary.dayWinRate}%</span>
              </div>

              <div
                className={`calendar-monthly-pnl-badge ${calendarMonthSummary.monthlyStatus}`}
                title={`${selectedMonth} Net P&L across ${calendarMonthSummary.monthlyTradesCount} trade${calendarMonthSummary.monthlyTradesCount !== 1 ? 's' : ''} (${calendarMonthSummary.monthlyPips >= 0 ? '+' : ''}${calendarMonthSummary.monthlyPips} Pips)`}
              >
                <span className="monthly-pnl-label">Monthly P&amp;L</span>
                <span className="monthly-pnl-value">
                  {calendarMonthSummary.monthlyTradesCount > 0
                    ? formatExactPnL(calendarMonthSummary.monthlyProfitUSD)
                    : formatExactPnL(0)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
