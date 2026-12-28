import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  X,
  Image as ImageIcon,
  Maximize2,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { useCurrency } from '../context/CurrencyContext';
import { api } from '../services/api';
import { getTradeImages } from '../utils/imageHelper';
import {
  isCompletedTrade,
  getTradeProfitUSD,
  getTradePips,
  getTradeDisplaySide,
  normalizeTradeResult,
  getLocalTodayDateString,
  buildCalendarWeekRows,
  summarizeCalendarMonth,
  computeCalendarRevealCount,
  maskCalendarDaysForReveal,
  formatCalendarDateHeading,
  filterAndSortTradesForDate
} from '../utils/tradeClassification';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const BubbleWaveLoader = ({ inline = false, label = '' }) => (
  <div className={inline ? 'calendar-bubble-wave-inline' : 'calendar-bubble-wave-wrap'} role="status" aria-live="polite">
    <div className={`calendar-bubble-wave${inline ? ' is-inline' : ''}`} aria-hidden="true">
      <span className="calendar-bubble-dot" />
      <span className="calendar-bubble-dot" />
      <span className="calendar-bubble-dot" />
      <span className="calendar-bubble-dot" />
      <span className="calendar-bubble-dot" />
    </div>
    {label && <span className="calendar-bubble-wave-label">{label}</span>}
  </div>
);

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
  const [calendarApiState, setCalendarApiState] = useState({ month: null, days: null });
  const [animState, setAnimState] = useState({ month: null, count: 0 });
  const completedMonthRef = useRef(null);

  const [dayModal, setDayModal] = useState({
    open: false,
    dateKey: '',
    loading: false,
    error: '',
    trades: []
  });
  const [lightbox, setLightbox] = useState(null);
  const [lightboxZoom, setLightboxZoom] = useState(1);
  const [lightboxLoading, setLightboxLoading] = useState(false);
  const dayModalFetchRef = useRef(null);
  const lightboxImgRef = useRef(null);

  useEffect(() => {
    if (lightbox && lightboxImgRef.current?.complete && lightboxImgRef.current?.naturalWidth > 0) {
      setLightboxLoading(false);
    }
  }, [lightbox]);

  useEffect(() => {
    return () => {
      if (dayModalFetchRef.current) {
        dayModalFetchRef.current.abort();
      }
    };
  }, []);

  useEffect(() => {
    if (!dayModal.open && !lightbox) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (lightbox) {
          setLightbox(null);
          setLightboxZoom(1);
        } else {
          if (dayModalFetchRef.current) dayModalFetchRef.current.abort();
          setDayModal((prev) => ({ ...prev, open: false }));
        }
      } else if (lightbox && lightbox.images.length > 1) {
        if (e.key === 'ArrowRight') {
          setLightbox((prev) => prev ? { ...prev, index: (prev.index + 1) % prev.images.length } : null);
          setLightboxZoom(1);
          setLightboxLoading(true);
        } else if (e.key === 'ArrowLeft') {
          setLightbox((prev) => prev ? { ...prev, index: (prev.index - 1 + prev.images.length) % prev.images.length } : null);
          setLightboxZoom(1);
          setLightboxLoading(true);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dayModal.open, lightbox]);

  const closeDayModal = useCallback(() => {
    if (dayModalFetchRef.current) {
      dayModalFetchRef.current.abort();
      dayModalFetchRef.current = null;
    }
    setLightbox(null);
    setLightboxZoom(1);
    setDayModal({ open: false, dateKey: '', loading: false, error: '', trades: [] });
  }, []);

  const openDayTrades = useCallback(async (cell) => {
    const dateKey = cell?.dateKey;
    if (!dateKey) return;

    if (dayModalFetchRef.current) {
      dayModalFetchRef.current.abort();
    }
    const controller = new AbortController();
    dayModalFetchRef.current = controller;

    const fallbackTrades = filterAndSortTradesForDate(allTrades, dateKey);
    setLightbox(null);
    setLightboxZoom(1);
    setDayModal({
      open: true,
      dateKey,
      loading: true,
      error: '',
      trades: fallbackTrades
    });

    try {
      const res = await api.getTrades(
        { startDate: dateKey, endDate: dateKey, limit: 500, sortBy: 'date', order: 'asc', includeFacets: 'false' },
        { signal: controller.signal }
      );
      if (controller.signal.aborted) return;

      let loadedTrades = Array.isArray(res?.trades) ? res.trades : fallbackTrades;
      if (Number(res?.totalPages || 1) > 1 && typeof api.getAllTradesForExport === 'function') {
        const fullList = await api.getAllTradesForExport(
          { startDate: dateKey, endDate: dateKey, sortBy: 'date', order: 'asc', includeFacets: 'false' },
          { signal: controller.signal }
        );
        if (controller.signal.aborted) return;
        if (Array.isArray(fullList) && fullList.length > 0) {
          loadedTrades = fullList;
        }
      }

      setDayModal({
        open: true,
        dateKey,
        loading: false,
        error: '',
        trades: filterAndSortTradesForDate(loadedTrades, dateKey)
      });
    } catch (err) {
      if (controller.signal.aborted || err?.isAborted || err?.name === 'AbortError') return;
      setDayModal({
        open: true,
        dateKey,
        loading: false,
        error: fallbackTrades.length > 0 ? '' : (err?.message || 'Unable to load trades for this date.'),
        trades: fallbackTrades
      });
    }
  }, [allTrades]);

  const openFullImageLightbox = useCallback((trade, images, initialIndex = 0) => {
    if (!Array.isArray(images) || images.length === 0) return;
    const side = getTradeDisplaySide(trade);
    setLightboxZoom(1);
    setLightboxLoading(true);
    setLightbox({
      images,
      index: Math.max(0, Math.min(initialIndex, images.length - 1)),
      tradeName: trade?.tradeName || 'Trade Chart',
      instrument: trade?.instrument || '',
      side,
      time: trade?.time || ''
    });
  }, []);

  const { safeMonthIdx, yearNum, mPrefix } = useMemo(() => {
    const [mName, yStr] = String(selectedMonth || '').split(' ');
    const idx = MONTH_NAMES.indexOf(mName);
    const y = parseInt(yStr, 10) || new Date().getFullYear();
    const sIdx = idx >= 0 ? idx : new Date().getMonth();
    return {
      safeMonthIdx: sIdx,
      yearNum: y,
      mPrefix: `${y}-${String(sIdx + 1).padStart(2, '0')}`
    };
  }, [selectedMonth]);

  const needsApiFetch = Boolean(stats || breakdowns || allTrades.length > 0);
  const isMonthDataReady = !needsApiFetch || calendarApiState.month === mPrefix;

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
    if (!needsApiFetch) {
      return undefined;
    }

    const controller = new AbortController();
    api.getCalendarStats({ month: mPrefix }, { signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) {
          setCalendarApiState({
            month: mPrefix,
            days: res?.success && res.days ? res.days : null
          });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setCalendarApiState((prev) => ({
            month: mPrefix,
            days: prev?.month === mPrefix ? prev.days : null
          }));
        }
      });
    return () => controller.abort();
  }, [mPrefix, needsApiFetch, stats?.totalTrades, stats?.totalProfit, breakdowns, allTrades.length]);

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
    const daysInMonth = new Date(yearNum, safeMonthIdx + 1, 0).getDate();

    const firstDayDate = new Date(yearNum, safeMonthIdx, 1);
    const firstDayJs = firstDayDate.getDay();
    const leadingPadCount = (firstDayJs + 6) % 7;

    const prevMonthDaysCount = new Date(yearNum, safeMonthIdx, 0).getDate();
    const prevMonthNum = safeMonthIdx === 0 ? 12 : safeMonthIdx;
    const prevYearNum = safeMonthIdx === 0 ? yearNum - 1 : yearNum;
    const prevPrefix = `${prevYearNum}-${String(prevMonthNum).padStart(2, '0')}`;

    const resolveDayCellMetrics = (dateKey) => {
      const apiDaysForSelectedMonth = calendarApiState.month === mPrefix ? calendarApiState.days : null;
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
  }, [calendarApiState, allTrades, mPrefix, yearNum, safeMonthIdx, formatExactPnL]);

  const totalTradedCells = useMemo(
    () => calendarDays.reduce((acc, c) => acc + (Number(c?.tradesCount || 0) > 0 ? 1 : 0), 0),
    [calendarDays]
  );

  useEffect(() => {
    if (!isMonthDataReady) return undefined;

    if (totalTradedCells <= 0) {
      completedMonthRef.current = mPrefix;
      return undefined;
    }

    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      completedMonthRef.current = mPrefix;
      return undefined;
    }

    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion || completedMonthRef.current === mPrefix) {
      const syncRaf = window.requestAnimationFrame(() => {
        completedMonthRef.current = mPrefix;
        setAnimState({ month: mPrefix, count: totalTradedCells });
      });
      return () => window.cancelAnimationFrame(syncRaf);
    }

    const DURATION_MS = 1000;
    let rafId = null;
    let startTime = null;
    let lastCount = -1;

    const step = (timestamp) => {
      if (startTime === null) startTime = timestamp;
      const elapsed = timestamp - startTime;
      const nextCount = computeCalendarRevealCount(totalTradedCells, elapsed, DURATION_MS);

      if (nextCount !== lastCount) {
        lastCount = nextCount;
        setAnimState({ month: mPrefix, count: nextCount });
      }

      if (elapsed < DURATION_MS) {
        rafId = window.requestAnimationFrame(step);
      } else {
        completedMonthRef.current = mPrefix;
        setAnimState({ month: mPrefix, count: totalTradedCells });
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [isMonthDataReady, mPrefix, totalTradedCells]);

  const revealedTradedCount = !isMonthDataReady
    ? 0
    : animState.month === mPrefix
      ? animState.count
      : 0;

  const visibleCalendarDays = useMemo(
    () => maskCalendarDaysForReveal(calendarDays, revealedTradedCount),
    [calendarDays, revealedTradedCount]
  );

  const calendarWeekRows = useMemo(() => buildCalendarWeekRows(visibleCalendarDays), [visibleCalendarDays]);

  const calendarMonthSummary = useMemo(() => summarizeCalendarMonth(visibleCalendarDays), [visibleCalendarDays]);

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
                    {week.days.map((c) => {
                      const isSelectedDay = dayModal.open && dayModal.dateKey === c.dateKey;
                      const cellClasses = [
                        'calendar-day-cell',
                        c.status,
                        c.isRevealed ? 'is-filling-in' : '',
                        Number(c.tradesCount || 0) > 0 ? 'has-trades' : '',
                        isSelectedDay ? 'is-selected' : ''
                      ].filter(Boolean).join(' ');

                      return (
                        <div
                          key={c.id || `${c.isOtherMonth ? 'other' : 'cur'}-${c.day}`}
                          role="button"
                          tabIndex={0}
                          className={cellClasses}
                          onClick={() => openDayTrades(c)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              openDayTrades(c);
                            }
                          }}
                          aria-label={`View trades for ${formatCalendarDateHeading(c.dateKey)}`}
                          title={c.isOtherMonth ? `${c.dateKey}: Outside ${selectedMonth}${c.profitText ? ` (${c.profitText} • ${c.tradesCount} trade${c.tradesCount !== 1 ? 's' : ''})` : ''} • Click to view trades` : `${selectedMonth} ${c.day}: ${c.profitText ? `${c.profitText} Net P&L • ` : ''}${c.pips} Pips (${c.tradesCount} trade${c.tradesCount !== 1 ? 's' : ''}) • Click to view trades`}
                        >
                          <span className="day-number">{c.day}</span>
                          {c.profitText && (
                            <span className="day-profit-text">{c.profitText}</span>
                          )}
                        </div>
                      );
                    })}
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

      {/* Day Trades Modal */}
      {dayModal.open && (() => {
        const completedDayTrades = dayModal.trades.filter(isCompletedTrade);
        const dayNetProfit = Number(
          completedDayTrades.reduce((sum, t) => sum + getTradeProfitUSD(t), 0).toFixed(2)
        );
        const dayPips = Number(
          completedDayTrades.reduce((sum, t) => sum + getTradePips(t), 0).toFixed(1)
        );
        let dayStatus = 'be';
        if (dayModal.trades.length === 0) dayStatus = 'none';
        else if (dayNetProfit > 0 || (dayNetProfit === 0 && dayPips > 0)) dayStatus = 'win';
        else if (dayNetProfit < 0 || (dayNetProfit === 0 && dayPips < 0)) dayStatus = 'loss';

        return (
          <div
            className="calendar-day-modal-backdrop"
            onClick={closeDayModal}
            role="dialog"
            aria-modal="true"
            aria-label={`Trades on ${formatCalendarDateHeading(dayModal.dateKey)}`}
          >
            <div
              className="calendar-day-modal-card poppins-page"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="calendar-day-modal-header">
                <div className="calendar-day-modal-title-wrap">
                  <h3>{formatCalendarDateHeading(dayModal.dateKey)}</h3>
                  <div className="calendar-day-modal-meta">
                    {dayModal.loading ? (
                      <span className="calendar-day-count-pill">
                        <BubbleWaveLoader inline label={dayModal.trades.length > 0 ? 'Updating...' : 'Loading...'} />
                      </span>
                    ) : (
                      <span className="calendar-day-count-pill">
                        {dayModal.trades.length} {dayModal.trades.length === 1 ? 'Trade' : 'Trades'}
                      </span>
                    )}
                    {dayModal.trades.length > 0 && (
                      <span className={`calendar-day-pnl-pill ${dayStatus}`}>
                        Net P&amp;L {formatExactPnL(dayNetProfit)}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="calendar-day-modal-close"
                  onClick={closeDayModal}
                  aria-label="Close trades list"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="calendar-day-modal-body">
                {dayModal.loading && dayModal.trades.length === 0 ? (
                  <BubbleWaveLoader label={`Loading trades for ${formatCalendarDateHeading(dayModal.dateKey)}...`} />
                ) : dayModal.error ? (
                  <div className="calendar-day-modal-state is-error">
                    {dayModal.error}
                  </div>
                ) : dayModal.trades.length === 0 ? (
                  <div className="calendar-day-modal-state">
                    No trades recorded on {formatCalendarDateHeading(dayModal.dateKey)}.
                  </div>
                ) : (
                  <>
                    {/* Desktop / Tablet Table */}
                    <div className="calendar-day-trades-table-wrap">
                      <table className="calendar-day-trades-table">
                        <thead>
                          <tr>
                            <th>Image</th>
                            <th>ID</th>
                            <th>Pair</th>
                            <th>Buy / Sell</th>
                            <th style={{ textAlign: 'right' }}>P&amp;L</th>
                          </tr>
                        </thead>
                        <tbody>
                          {dayModal.trades.map((trade, idx) => {
                            const imgs = getTradeImages(trade);
                            const hasImg = imgs.length > 0;
                            const side = getTradeDisplaySide(trade);
                            const normRes = normalizeTradeResult(trade);
                            const completed = isCompletedTrade(trade);
                            const pnlVal = getTradeProfitUSD(trade);
                            const pnlClass = !completed
                              ? 'pending'
                              : (pnlVal > 0 || normRes === 'WIN')
                                ? 'win'
                                : (pnlVal < 0 || normRes === 'LOSS')
                                  ? 'loss'
                                  : 'be';

                            return (
                              <tr key={trade._id || trade.id || `${trade.tradeName}-${idx}`}>
                                <td>
                                  {hasImg ? (
                                    <button
                                      type="button"
                                      className="calendar-trade-thumb-btn"
                                      onClick={() => openFullImageLightbox(trade, imgs, 0)}
                                      title="Click to open full image"
                                    >
                                      <img
                                        src={imgs[0]}
                                        alt={`${trade.instrument || 'Trade'} thumbnail`}
                                        className="calendar-trade-thumb-img"
                                      />
                                      <span className="calendar-trade-thumb-hover">
                                        <Maximize2 size={12} />
                                      </span>
                                      {imgs.length > 1 && (
                                        <span className="calendar-trade-thumb-count">{imgs.length}</span>
                                      )}
                                    </button>
                                  ) : (
                                    <span className="calendar-trade-no-image" title="No image attached">
                                      <ImageIcon size={13} />
                                      <span>None</span>
                                    </span>
                                  )}
                                </td>
                                <td>
                                  <div className="calendar-trade-id-cell">
                                    <span className="calendar-trade-id-text">{trade.tradeName || '—'}</span>
                                    {(trade.time || trade.isFromMT5) && (
                                      <span className="calendar-trade-sub-text">
                                        {trade.time || ''}
                                        {trade.isFromMT5 && trade.mt5PositionId ? `${trade.time ? ' • ' : ''}MT5 #${trade.mt5PositionId}` : ''}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td>
                                  <span className="calendar-trade-pair-text">{trade.instrument || '—'}</span>
                                </td>
                                <td>
                                  <span className={`calendar-trade-side-pill ${side === 'Sell' ? 'sell' : 'buy'}`}>
                                    {side === 'Sell' ? '▼ Sell' : '▲ Buy'}
                                  </span>
                                </td>
                                <td style={{ textAlign: 'right' }}>
                                  <span className={`calendar-trade-pnl-text ${pnlClass}`}>
                                    {completed ? formatExactPnL(pnlVal) : normRes}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Compact Cards */}
                    <div className="calendar-day-mobile-list">
                      {dayModal.trades.map((trade, idx) => {
                        const imgs = getTradeImages(trade);
                        const hasImg = imgs.length > 0;
                        const side = getTradeDisplaySide(trade);
                        const normRes = normalizeTradeResult(trade);
                        const completed = isCompletedTrade(trade);
                        const pnlVal = getTradeProfitUSD(trade);
                        const pnlClass = !completed
                          ? 'pending'
                          : (pnlVal > 0 || normRes === 'WIN')
                            ? 'win'
                            : (pnlVal < 0 || normRes === 'LOSS')
                              ? 'loss'
                              : 'be';

                        return (
                          <div
                            key={trade._id || trade.id || `m-${trade.tradeName}-${idx}`}
                            className="calendar-day-mobile-card"
                          >
                            <div className="calendar-day-mobile-left">
                              {hasImg ? (
                                <button
                                  type="button"
                                  className="calendar-trade-thumb-btn"
                                  onClick={() => openFullImageLightbox(trade, imgs, 0)}
                                  title="Open full image"
                                >
                                  <img
                                    src={imgs[0]}
                                    alt={`${trade.instrument || 'Trade'} thumbnail`}
                                    className="calendar-trade-thumb-img"
                                  />
                                  <span className="calendar-trade-thumb-hover">
                                    <Maximize2 size={12} />
                                  </span>
                                  {imgs.length > 1 && (
                                    <span className="calendar-trade-thumb-count">{imgs.length}</span>
                                  )}
                                </button>
                              ) : (
                                <span className="calendar-trade-no-image">
                                  <ImageIcon size={13} />
                                </span>
                              )}
                              <div className="calendar-day-mobile-info">
                                <div className="calendar-day-mobile-top">
                                  <span className="calendar-trade-pair-text">{trade.instrument || '—'}</span>
                                  <span className={`calendar-trade-side-pill ${side === 'Sell' ? 'sell' : 'buy'}`}>
                                    {side === 'Sell' ? '▼ Sell' : '▲ Buy'}
                                  </span>
                                </div>
                                <span className="calendar-trade-id-text">{trade.tradeName || '—'}</span>
                                {trade.time && (
                                  <span className="calendar-trade-sub-text">{trade.time}</span>
                                )}
                              </div>
                            </div>
                            <span className={`calendar-trade-pnl-text ${pnlClass}`}>
                              {completed ? formatExactPnL(pnlVal) : normRes}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Full Image Lightbox (Only renders when user opens an image) */}
      {lightbox && (
        <div
          className="calendar-day-lightbox-backdrop"
          onClick={() => {
            setLightbox(null);
            setLightboxZoom(1);
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Full trade screenshot"
        >
          <div
            className="calendar-day-lightbox-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="calendar-day-lightbox-header">
              <div className="calendar-day-lightbox-caption">
                <span className="calendar-trade-pair-text">{lightbox.instrument || 'Chart'}</span>
                <span className={`calendar-trade-side-pill ${lightbox.side === 'Sell' ? 'sell' : 'buy'}`}>
                  {lightbox.side === 'Sell' ? '▼ Sell' : '▲ Buy'}
                </span>
                <span className="calendar-trade-id-text">{lightbox.tradeName}</span>
                {lightbox.images.length > 1 && (
                  <span className="calendar-day-count-pill">
                    {lightbox.index + 1} / {lightbox.images.length}
                  </span>
                )}
              </div>
              <div className="calendar-day-lightbox-controls">
                <button
                  type="button"
                  onClick={() => setLightboxZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
                  title="Zoom Out"
                  aria-label="Zoom Out"
                >
                  <ZoomOut size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => setLightboxZoom(1)}
                  title="Reset Zoom"
                  className="zoom-reset-btn"
                >
                  {Math.round(lightboxZoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => setLightboxZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                  title="Zoom In"
                  aria-label="Zoom In"
                >
                  <ZoomIn size={15} />
                </button>
                <button
                  type="button"
                  className="lightbox-close-btn"
                  onClick={() => {
                    setLightbox(null);
                    setLightboxZoom(1);
                  }}
                  title="Close Image"
                  aria-label="Close Image"
                >
                  <X size={17} />
                </button>
              </div>
            </div>

            <div className="calendar-day-lightbox-stage">
              {lightboxLoading && (
                <div className="calendar-day-lightbox-loader">
                  <BubbleWaveLoader label="Loading full image..." />
                </div>
              )}

              {lightbox.images.length > 1 && (
                <button
                  type="button"
                  className="calendar-day-lightbox-nav prev"
                  onClick={() => {
                    setLightbox((prev) => prev ? { ...prev, index: (prev.index - 1 + prev.images.length) % prev.images.length } : null);
                    setLightboxZoom(1);
                    setLightboxLoading(true);
                  }}
                  aria-label="Previous image"
                >
                  <ChevronLeft size={20} />
                </button>
              )}

              <img
                ref={lightboxImgRef}
                src={lightbox.images[lightbox.index]}
                alt={`${lightbox.tradeName} full view`}
                className="calendar-day-lightbox-img"
                onLoad={() => setLightboxLoading(false)}
                onError={() => setLightboxLoading(false)}
                style={{
                  opacity: lightboxLoading ? 0 : 1,
                  transform: lightboxZoom !== 1 ? `scale(${lightboxZoom})` : undefined
                }}
              />

              {lightbox.images.length > 1 && (
                <button
                  type="button"
                  className="calendar-day-lightbox-nav next"
                  onClick={() => {
                    setLightbox((prev) => prev ? { ...prev, index: (prev.index + 1) % prev.images.length } : null);
                    setLightboxZoom(1);
                    setLightboxLoading(true);
                  }}
                  aria-label="Next image"
                >
                  <ChevronRight size={20} />
                </button>
              )}
            </div>

            {lightbox.images.length > 1 && (
              <div className="calendar-day-lightbox-strip">
                {lightbox.images.map((imgSrc, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className={`calendar-day-lightbox-dot${idx === lightbox.index ? ' active' : ''}`}
                    onClick={() => {
                      if (idx !== lightbox.index) setLightboxLoading(true);
                      setLightbox((prev) => prev ? { ...prev, index: idx } : null);
                      setLightboxZoom(1);
                    }}
                  >
                    <img src={imgSrc} alt={`Thumbnail ${idx + 1}`} />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
