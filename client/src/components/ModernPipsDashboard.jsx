import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useCurrency } from '../context/CurrencyContext';
import { useToast } from '../context/ToastContext';
import dashImg from '../assets/dash.png';
import dashDarkImg from '../assets/dash-dark.png';
import dashLightSvg from '../assets/dash.svg';
import dashDarkSvg from '../assets/dash-dark.svg';
import { TradesTableView } from './TradesTableView';
import { api } from '../services/api';
import { compressImageFile, processAndUploadChartImage, getTradeImages, processAndUploadMultipleImages } from '../utils/imageHelper';
import {
  normalizeTradeResult,
  isCompletedTrade,
  isWinningTrade,
  isLosingTrade,
  isBreakEvenTrade,
  getTradeProfitUSD,
  getTradeDisplaySide,
  getTradePips,
  getTradeR,
  getLocalTodayDateString,
  compareTradesChronologicalDesc
} from '../utils/tradeClassification';
import {
  BarChart2,
  TrendingUp,
  Award,
  Scale,
  Calendar,
  Layers,
  CheckCircle2,
  XCircle,
  Percent,
  Flame,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
  ArrowDownRight,
  ShieldCheck,
  Compass,
  Zap,
  Target,
  Plus,
  X,
  DollarSign,
  Camera,
  UploadCloud,
  Trash2,
  Download,
  ZoomIn,
  ZoomOut
} from 'lucide-react';

const toSafeNum = (val, fallback = 0) => {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
};

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const formatProfitShort = (num, symbol = '$') => {
  if (num === null || num === undefined) return null;
  const n = Number(num);
  if (isNaN(n)) return null;
  const sign = n > 0 ? '+' : n < 0 ? '-' : '';
  const abs = Math.abs(n);

  let formatted;
  if (abs >= 1000000) {
    const m = (abs / 1000000).toFixed(1).replace(/\.0$/, '');
    formatted = `${m}M`;
  } else if (abs >= 1000) {
    const k = (abs / 1000).toFixed(abs >= 10000 || abs % 1000 === 0 ? 0 : 1).replace(/\.0$/, '');
    formatted = `${k}k`;
  } else {
    formatted = Math.round(abs);
  }

  return `${sign}${symbol}${formatted}`;
};

export const getTradeTakeProfitUSD = getTradeProfitUSD;

export const ModernPipsDashboard = ({
  stats,
  trades = [],
  recentTrades = [],
  breakdowns = null,
  curve = [],
  onOpenAddTrade,
  onTradeUpdated,
  onNavigateTab
}) => {
  const { user } = useAuth();
  const { currency, symbol, convert, format, formatCompact } = useCurrency();
  const { showToast } = useToast();
  const displayName = user?.name || user?.userId || 'Trader';
  const [isFullScreenOpen, setIsFullScreenOpen] = useState(false);
  const [hoveredWinSlice, setHoveredWinSlice] = useState(null); // 'win' | 'loss' | 'be'

  // Close full screen on ESC key and lock body scroll while modal is active
  useEffect(() => {
    if (!isFullScreenOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsFullScreenOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = originalOverflow;
    };
  }, [isFullScreenOpen]);

  // All trade records for dynamic auditing
  const allTrades = useMemo(() => {
    if (Array.isArray(trades) && trades.length > 0) return trades.filter(Boolean);
    if (Array.isArray(recentTrades) && recentTrades.length > 0) return recentTrades.filter(Boolean);
    return [];
  }, [trades, recentTrades]);

  // Extract all available years from server breakdowns (100% history) or trades fallback
  const availableYears = useMemo(() => {
    const currentYear = getLocalTodayDateString().slice(0, 4);
    const years = new Set([currentYear]);
    if (Array.isArray(breakdowns?.availableYears) && breakdowns.availableYears.length > 0) {
      breakdowns.availableYears.forEach(y => {
        if (y && /^\d{4}$/.test(String(y))) years.add(String(y));
      });
    } else {
      allTrades.forEach(t => {
        const y = t.date ? String(t.date).slice(0, 4) : '';
        if (y && /^\d{4}$/.test(y)) years.add(y);
      });
    }
    return Array.from(years).sort().reverse();
  }, [breakdowns, allTrades]);

  const [selectedYear, setSelectedYear] = useState(() => availableYears[0] || getLocalTodayDateString().slice(0, 4));
  const [yearBreakdowns, setYearBreakdowns] = useState(null);
  const [calendarApiDays, setCalendarApiDays] = useState(null);
  const [dashboardLightboxImage, setDashboardLightboxImage] = useState(null);
  const [activeDashboardChartTrade, setActiveDashboardChartTrade] = useState(null);
  const [activeDashboardChartImageIndex, setActiveDashboardChartImageIndex] = useState(0);
  const [uploadingDashboardChart, setUploadingDashboardChart] = useState(false);
  const [dashboardChartUrlInput, setDashboardChartUrlInput] = useState('');
  const [isDashboardChartDragging, setIsDashboardChartDragging] = useState(false);
  const dashboardChartFileInputRef = useRef(null);
  const [dashboardChartZoomScale, setDashboardChartZoomScale] = useState(1);

  useEffect(() => {
    setDashboardChartZoomScale(1);
  }, [activeDashboardChartTrade, activeDashboardChartImageIndex]);

  // Keyboard navigation & Paste screenshot with Ctrl+V while Dashboard Chart Modal is open
  useEffect(() => {
    if (!activeDashboardChartTrade) return;

    const handlePaste = async (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const files = [];
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') !== -1) {
          const file = items[i].getAsFile();
          if (file) files.push(file);
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        handleSaveDashboardChart(activeDashboardChartTrade, files);
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setActiveDashboardChartTrade(null);
        return;
      }
      const imgs = getTradeImages(activeDashboardChartTrade);
      if (imgs.length > 1) {
        if (e.key === 'ArrowLeft') {
          setActiveDashboardChartImageIndex(prev => (prev === 0 ? imgs.length - 1 : prev - 1));
        } else if (e.key === 'ArrowRight') {
          setActiveDashboardChartImageIndex(prev => (prev === imgs.length - 1 ? 0 : prev + 1));
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('paste', handlePaste);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('paste', handlePaste);
    };
  }, [activeDashboardChartTrade]);

  const handleSaveDashboardChart = async (targetTrade, fileOrFilesOrUrl) => {
    if (!targetTrade) return;
    try {
      setUploadingDashboardChart(true);
      const currentImgs = getTradeImages(targetTrade);
      const newUrls = await processAndUploadMultipleImages(fileOrFilesOrUrl, currentImgs.length, 3);
      if (!newUrls.length) return;
      const updatedImages = [...currentImgs, ...newUrls].slice(0, 3);
      const updated = {
        ...targetTrade,
        images: updatedImages,
        screenshotUrl: updatedImages[0] || '',
        imageUrl: updatedImages[0] || ''
      };
      await api.updateTrade(targetTrade._id, {
        images: updatedImages,
        screenshotUrl: updatedImages[0] || '',
        imageUrl: updatedImages[0] || ''
      });
      setActiveDashboardChartTrade(updated);
      setActiveDashboardChartImageIndex(updatedImages.length - 1);
      onTradeUpdated && onTradeUpdated();
    } catch (err) {
      showToast(err.message || 'Your screenshot could not be uploaded.', 'error', { dedupeKey: 'dash-chart-save-err' });
    } finally {
      setUploadingDashboardChart(false);
      if (dashboardChartFileInputRef.current) dashboardChartFileInputRef.current.value = '';
    }
  };

  const handleRemoveDashboardChart = async (idxToRemove = activeDashboardChartImageIndex) => {
    if (!activeDashboardChartTrade) return;
    try {
      setUploadingDashboardChart(true);
      const currentImgs = getTradeImages(activeDashboardChartTrade);
      const nextImages = currentImgs.filter((_, idx) => idx !== idxToRemove);
      const updated = {
        ...activeDashboardChartTrade,
        images: nextImages,
        screenshotUrl: nextImages[0] || '',
        imageUrl: nextImages[0] || ''
      };
      await api.updateTrade(activeDashboardChartTrade._id, {
        images: nextImages,
        screenshotUrl: nextImages[0] || '',
        imageUrl: nextImages[0] || ''
      });
      setActiveDashboardChartTrade(updated);
      if (activeDashboardChartImageIndex >= nextImages.length) {
        setActiveDashboardChartImageIndex(Math.max(0, nextImages.length - 1));
      }
      onTradeUpdated && onTradeUpdated();
    } catch (err) {
      showToast(err.message || 'Could not remove chart image.', 'error', { dedupeKey: 'dash-chart-rm-err' });
    } finally {
      setUploadingDashboardChart(false);
    }
  };

  const [selectedMonth, setSelectedMonth] = useState(() => {
    const now = new Date();
    return `${MONTH_NAMES[now.getMonth()]} ${now.getFullYear()}`;
  });

  // Extract all available months (all 12 calendar months for active years)
  const availableMonths = useMemo(() => {
    const monthsSet = new Set();
    const curYear = getLocalTodayDateString().slice(0, 4);
    const years = new Set(availableYears && availableYears.length > 0 ? availableYears : [curYear]);

    if (selectedMonth) {
      const parts = selectedMonth.split(' ');
      if (parts[1]) years.add(parts[1]);
    }

    Array.from(years).sort().reverse().forEach(yr => {
      MONTH_NAMES.forEach(m => {
        monthsSet.add(`${m} ${yr}`);
      });
    });

    return Array.from(monthsSet);
  }, [availableYears, selectedMonth]);

  // Fetch historical year daily breakdown only when switching away from default current year
  useEffect(() => {
    const currentYear = getLocalTodayDateString().slice(0, 4);
    if (!breakdowns || !selectedYear || selectedYear === currentYear) {
      setYearBreakdowns(null);
      return;
    }
    const controller = new AbortController();
    api.getBreakdowns({ year: selectedYear, todayDate: getLocalTodayDateString() }, { signal: controller.signal })
      .then((res) => {
        if (res?.success && res.data) setYearBreakdowns(res.data);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [selectedYear, breakdowns]);

  const effectiveBreakdowns = (selectedYear !== getLocalTodayDateString().slice(0, 4) && yearBreakdowns)
    ? yearBreakdowns
    : breakdowns;

  // Fetch full-history monthly calendar aggregation whenever active calendar month or trade total changes
  useEffect(() => {
    if (!stats && !breakdowns) {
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
        if (res?.success && res.days) setCalendarApiDays(res.days);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [selectedMonth, stats?.totalTrades, stats?.totalProfit, breakdowns]);

  const handlePrevMonth = () => {
    const [mName, yStr] = String(selectedMonth || '').split(' ');
    let mIdx = MONTH_NAMES.indexOf(mName);
    let y = parseInt(yStr, 10);
    if (mIdx === -1 || isNaN(y)) return;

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
    if (mIdx === -1 || isNaN(y)) return;

    if (mIdx === 11) {
      mIdx = 0;
      y += 1;
    } else {
      mIdx += 1;
    }
    setSelectedMonth(`${MONTH_NAMES[mIdx]} ${y}`);
  };
  const [performancePeriod, setPerformancePeriod] = useState('monthly'); // 'daily' | 'weekly' | 'monthly' | 'yearly'
  const [hoveredPerfItem, setHoveredPerfItem] = useState(null);
  const [hoveredAsset, setHoveredAsset] = useState(null);

  // Core metrics calculated dynamically from server stats (full history) or trades fallback
  const totalTradesCount = stats?.totalTrades !== undefined && stats?.totalTrades !== null ? toSafeNum(stats.totalTrades) : allTrades.length;
  const winningTrades = useMemo(() => allTrades.filter(isWinningTrade), [allTrades]);
  const losingTrades = useMemo(() => allTrades.filter(isLosingTrade), [allTrades]);
  const beTrades = useMemo(() => allTrades.filter(isBreakEvenTrade), [allTrades]);

  const winCount = stats?.winningTrades !== undefined && stats?.winningTrades !== null ? toSafeNum(stats.winningTrades) : winningTrades.length;
  const lossCount = stats?.losingTrades !== undefined && stats?.losingTrades !== null ? toSafeNum(stats.losingTrades) : losingTrades.length;
  const beCount = stats?.breakEvenTrades !== undefined && stats?.breakEvenTrades !== null ? toSafeNum(stats.breakEvenTrades) : beTrades.length;

  const winRateVal = totalTradesCount > 0
    ? (stats?.winRate !== undefined && stats?.winRate !== null
        ? Number(toSafeNum(stats.winRate).toFixed(1))
        : Number(((winCount / totalTradesCount) * 100).toFixed(1)))
    : 0;

  const totalPipsVal = stats?.totalPips !== undefined && stats?.totalPips !== null
    ? Math.round(toSafeNum(stats.totalPips))
    : allTrades.reduce((sum, t) => sum + getTradePips(t), 0);

  // Dynamic Risk:Reward Ratio (Avg RR for user)
  const riskRewardRatio = useMemo(() => {
    if (stats?.avgRR !== undefined && stats.avgRR !== null && !isNaN(stats.avgRR)) {
      return `1 : ${Number(stats.avgRR).toFixed(1)}`;
    }
    const validTrades = allTrades.filter(t => {
      const val = Number(t?.rr !== undefined && t?.rr !== null ? t.rr : t?.rResult);
      return !isNaN(val) && val > 0;
    });

    if (validTrades.length > 0) {
      const avgRR = validTrades.reduce((acc, t) => {
        const val = Number(t.rr !== undefined && t.rr !== null ? t.rr : t.rResult);
        return acc + val;
      }, 0) / validTrades.length;
      return `1 : ${avgRR.toFixed(1)}`;
    }

    if (winningTrades.length > 0) {
      const avgWinRR = winningTrades.reduce((acc, t) => acc + (Number(t.rr) || Number(t.rResult) || 1.5), 0) / winningTrades.length;
      return `1 : ${avgWinRR.toFixed(1)}`;
    }
    if (allTrades.length > 0) {
      const avgRR = allTrades.reduce((acc, t) => acc + (Number(t.rr) || 1.5), 0) / allTrades.length;
      return `1 : ${avgRR.toFixed(1)}`;
    }
    return '1 : 0.0';
  }, [stats, winningTrades, allTrades]);

  // Dynamic Total Net Profit (USD) calculation across all trades
  const totalProfitVal = useMemo(() => {
    if (stats?.totalProfit !== undefined && stats?.totalProfit !== null && !isNaN(Number(stats.totalProfit))) {
      return Math.round(Number(stats.totalProfit));
    }
    if (!allTrades || allTrades.length === 0) return 0;
    return Math.round(allTrades.reduce((sum, t) => sum + getTradeTakeProfitUSD(t), 0));
  }, [stats, allTrades]);

  // Dynamic Month-over-Month Comparisons (prefer full-history server momTrends/monthly when available)
  const trends = useMemo(() => {
    if (breakdowns?.momTrends) {
      let {
        curCount,
        lastCount,
        curWins,
        lastWins,
        curPips,
        lastPips,
        curProfit,
        lastProfit,
        curAvgRR = 0,
        lastAvgRR = 0
      } = breakdowns.momTrends;

      if (curCount === 0 && Array.isArray(breakdowns.monthly) && breakdowns.monthly.length > 0) {
        const sortedDesc = [...breakdowns.monthly].filter(Boolean).sort((a, b) => String(b._id || '').localeCompare(String(a._id || '')));
        const m0 = sortedDesc[0];
        const m1 = sortedDesc[1];
        if (m0) {
          curCount = toSafeNum(m0.count);
          curWins = toSafeNum(m0.wins);
          curPips = toSafeNum(m0.totalPips);
          curProfit = toSafeNum(m0.totalProfitUSD);
        }
        if (m1) {
          lastCount = toSafeNum(m1.count);
          lastWins = toSafeNum(m1.wins);
          lastPips = toSafeNum(m1.totalPips);
          lastProfit = toSafeNum(m1.totalProfitUSD);
        }
      }

      let tradesTrend = '+0.0%';
      let tradesTrendUp = true;
      if (lastCount > 0) {
        const pct = ((curCount - lastCount) / lastCount) * 100;
        tradesTrend = `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`;
        tradesTrendUp = pct >= 0;
      } else if (curCount > 0) {
        tradesTrend = `+${curCount} new`;
        tradesTrendUp = true;
      } else {
        tradesTrend = '0.0%';
      }

      const curWR = curCount > 0 ? (curWins / curCount) * 100 : 0;
      const lastWR = lastCount > 0 ? (lastWins / lastCount) * 100 : 0;
      const wrDiff = curWR - lastWR;
      const wrTrend = lastCount > 0
        ? `${wrDiff >= 0 ? '+' : ''}${wrDiff.toFixed(1)}%`
        : `${curWR.toFixed(1)}%`;
      const wrTrendUp = wrDiff >= 0;

      let pipsTrend = '+0.0%';
      let pipsTrendUp = true;
      if (lastPips !== 0) {
        const pDiff = ((curPips - lastPips) / Math.abs(lastPips)) * 100;
        pipsTrend = `${pDiff >= 0 ? '+' : ''}${pDiff.toFixed(1)}%`;
        pipsTrendUp = pDiff >= 0;
      } else if (curPips !== 0) {
        pipsTrend = `${curPips >= 0 ? '+' : ''}${Math.round(curPips)} pips`;
        pipsTrendUp = curPips >= 0;
      }

      let profitTrend = '+0.0%';
      let profitTrendUp = true;
      if (lastProfit !== 0) {
        const prDiff = ((curProfit - lastProfit) / Math.abs(lastProfit)) * 100;
        profitTrend = `${prDiff >= 0 ? '+' : ''}${prDiff.toFixed(1)}%`;
        profitTrendUp = prDiff >= 0;
      } else if (curProfit !== 0) {
        profitTrend = `${curProfit >= 0 ? '+' : ''}${format(Math.abs(curProfit), { decimals: 0 })}`;
        profitTrendUp = curProfit >= 0;
      }

      let rrTrend = '+0.0%';
      let rrTrendUp = true;
      if (lastAvgRR > 0 && curAvgRR > 0) {
        const diff = ((curAvgRR - lastAvgRR) / lastAvgRR) * 100;
        rrTrend = `${diff >= 0 ? '+' : ''}${diff.toFixed(1)}%`;
        rrTrendUp = diff >= 0;
      }

      return {
        tradesTrend,
        tradesTrendUp,
        wrTrend,
        wrTrendUp,
        profitTrend,
        profitTrendUp,
        pipsTrend,
        pipsTrendUp,
        rrTrend,
        rrTrendUp
      };
    }

    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth() + 1;
    let curMonthKey = `${curYear}-${String(curMonth).padStart(2, '0')}`;

    const prevDate = new Date(curYear, curMonth - 2, 1);
    let lastMonthKey = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;

    let curTrades = allTrades.filter(t => t?.date && String(t.date).startsWith(curMonthKey));
    let prevTrades = allTrades.filter(t => t?.date && String(t.date).startsWith(lastMonthKey));

    // Fallback: If current calendar month has no trades yet, compare latest 2 active trade months
    if (curTrades.length === 0 && allTrades.length > 0) {
      const activeMonths = Array.from(new Set(
        allTrades.map(t => t.date ? String(t.date).slice(0, 7) : null).filter(m => m && /^\d{4}-\d{2}$/.test(m))
      )).sort().reverse();

      if (activeMonths.length >= 1) {
        curTrades = allTrades.filter(t => t?.date && String(t.date).startsWith(activeMonths[0]));
        if (activeMonths.length >= 2) {
          prevTrades = allTrades.filter(t => t?.date && String(t.date).startsWith(activeMonths[1]));
        }
      }
    }

    let tradesTrend = '+0.0%';
    let tradesTrendUp = true;
    if (prevTrades.length > 0) {
      const pct = ((curTrades.length - prevTrades.length) / prevTrades.length) * 100;
      tradesTrend = `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`;
      tradesTrendUp = pct >= 0;
    } else if (curTrades.length > 0) {
      tradesTrend = `+${curTrades.length} new`;
      tradesTrendUp = true;
    } else {
      tradesTrend = '0.0%';
    }

    const curWins = curTrades.filter(isWinningTrade).length;
    const prevWins = prevTrades.filter(isWinningTrade).length;
    const curWR = curTrades.length > 0 ? (curWins / curTrades.length) * 100 : 0;
    const prevWR = prevTrades.length > 0 ? (prevWins / prevTrades.length) * 100 : 0;
    const wrDiff = curWR - prevWR;
    const wrTrend = prevTrades.length > 0
      ? `${wrDiff >= 0 ? '+' : ''}${wrDiff.toFixed(1)}%`
      : `${curWR.toFixed(1)}%`;
    const wrTrendUp = wrDiff >= 0;

    const curPips = curTrades.reduce((s, t) => s + getTradePips(t), 0);
    const prevPips = prevTrades.reduce((s, t) => s + getTradePips(t), 0);
    let pipsTrend = '+0.0%';
    let pipsTrendUp = true;
    if (prevPips !== 0) {
      const pDiff = ((curPips - prevPips) / Math.abs(prevPips)) * 100;
      pipsTrend = `${pDiff >= 0 ? '+' : ''}${pDiff.toFixed(1)}%`;
      pipsTrendUp = pDiff >= 0;
    } else if (curPips !== 0) {
      pipsTrend = `${curPips >= 0 ? '+' : ''}${curPips} pips`;
      pipsTrendUp = curPips >= 0;
    }

    const curProfit = curTrades.reduce((s, t) => s + getTradeTakeProfitUSD(t), 0);
    const prevProfit = prevTrades.reduce((s, t) => s + getTradeTakeProfitUSD(t), 0);
    let profitTrend = '+0.0%';
    let profitTrendUp = true;
    if (prevProfit !== 0) {
      const prDiff = ((curProfit - prevProfit) / Math.abs(prevProfit)) * 100;
      profitTrend = `${prDiff >= 0 ? '+' : ''}${prDiff.toFixed(1)}%`;
      profitTrendUp = prDiff >= 0;
    } else if (curProfit !== 0) {
      profitTrend = `${curProfit >= 0 ? '+' : ''}${format(Math.abs(curProfit), { decimals: 0 })}`;
      profitTrendUp = curProfit >= 0;
    }

    // Average RR Month-over-Month calculation
    const getAvgRRForTrades = (tradesList) => {
      if (!tradesList || tradesList.length === 0) return 0;
      const valid = tradesList.filter(t => {
        const val = Number(t.rr !== undefined && t.rr !== null ? t.rr : t.rResult);
        return !isNaN(val) && val > 0;
      });
      if (valid.length > 0) {
        return valid.reduce((sum, t) => {
          const val = Number(t.rr !== undefined && t.rr !== null ? t.rr : t.rResult);
          return sum + val;
        }, 0) / valid.length;
      }
      const wins = tradesList.filter(isWinningTrade);
      if (wins.length > 0) {
        return wins.reduce((sum, t) => sum + (Number(t.rr) || Number(t.rResult) || 1.5), 0) / wins.length;
      }
      return 0;
    };

    const curAvgRR = getAvgRRForTrades(curTrades);
    const prevAvgRR = getAvgRRForTrades(prevTrades);

    let rrTrend = '+0.0%';
    let rrTrendUp = true;
    if (prevAvgRR > 0 && curAvgRR > 0) {
      const diff = ((curAvgRR - prevAvgRR) / prevAvgRR) * 100;
      rrTrend = `${diff >= 0 ? '+' : ''}${diff.toFixed(1)}%`;
      rrTrendUp = diff >= 0;
    } else if (curAvgRR > 0) {
      rrTrend = `+0.0%`;
      rrTrendUp = true;
    } else {
      rrTrend = '+0.0%';
      rrTrendUp = true;
    }

    return {
      tradesTrend,
      tradesTrendUp,
      wrTrend,
      wrTrendUp,
      profitTrend,
      profitTrendUp,
      pipsTrend,
      pipsTrendUp,
      rrTrend,
      rrTrendUp
    };
  }, [breakdowns, allTrades, format]);

  // Helper for ISO week calculations (parsed strictly in local calendar coordinates)
  const getISOWeekDetails = (dateStr) => {
    try {
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr || ''));
      if (!m) return null;
      const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      if (isNaN(d.getTime())) return null;
      d.setDate(d.getDate() + 3 - (d.getDay() + 6) % 7);
      const week1 = new Date(d.getFullYear(), 0, 4);
      const weekNo = 1 + Math.round(((d.getTime() - week1.getTime()) / 86400000 - 3 + (week1.getDay() + 6) % 7) / 7);
      return { week: weekNo, year: d.getFullYear() };
    } catch {
      return null;
    }
  };

  // 1A. DYNAMIC DAILY PERFORMANCE (Audited per trading day from full-history server aggregations)
  const dailyPipsData = useMemo(() => {
    if (Array.isArray(effectiveBreakdowns?.daily)) {
      const yearDays = effectiveBreakdowns.daily
        .filter(item => item?._id && String(item._id).startsWith(selectedYear))
        .sort((a, b) => String(a._id).localeCompare(String(b._id)));
      if (yearDays.length > 0) {
        const displayDates = yearDays.length > 14 ? yearDays.slice(-14) : yearDays;
        return displayDates.map(item => {
          const dStr = String(item._id || '');
          const parts = dStr.split('-');
          const monthNum = parseInt(parts[1], 10) - 1;
          const monthName = MONTH_NAMES[monthNum] || parts[1] || '';
          const dayNum = parseInt(parts[2], 10) || 1;
          return {
            id: dStr,
            label: `${dayNum}`,
            fullTitle: `${dayNum} ${monthName} ${parts[0] || ''}`.trim(),
            date: dStr,
            pips: Math.round(toSafeNum(item.pips)),
            profitUSD: Math.round(toSafeNum(item.profitUSD)),
            profitText: formatCompact(toSafeNum(item.profitUSD)),
            rTotal: Number(toSafeNum(item.rTotal).toFixed(1)),
            tradesCount: toSafeNum(item.count),
            wins: toSafeNum(item.wins),
            losses: toSafeNum(item.losses)
          };
        });
      }
      const daysOfWeek = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      return daysOfWeek.map((d, i) => ({
        id: `day-${i}`,
        label: d,
        fullTitle: `${d} (No Trades)`,
        pips: 0,
        profitUSD: 0,
        profitText: null,
        rTotal: 0,
        tradesCount: 0,
        wins: 0,
        losses: 0
      }));
    }

    const yearTrades = allTrades.filter(t => t?.date && String(t.date).startsWith(selectedYear));
    const dayMap = {};

    yearTrades.forEach(t => {
      const d = t.date;
      if (!dayMap[d]) {
        dayMap[d] = {
          date: d,
          pips: 0,
          rTotal: 0,
          profitUSD: 0,
          tradesCount: 0,
          wins: 0,
          losses: 0
        };
      }
      dayMap[d].pips += getTradePips(t);
      dayMap[d].rTotal += getTradeR(t);
      dayMap[d].profitUSD += getTradeTakeProfitUSD(t);
      dayMap[d].tradesCount += 1;
      if (isWinningTrade(t)) dayMap[d].wins += 1;
      if (isLosingTrade(t)) dayMap[d].losses += 1;
    });

    const dates = Object.keys(dayMap).sort();

    if (dates.length > 0) {
      const displayDates = dates.length > 14 ? dates.slice(-14) : dates;
      return displayDates.map(dStr => {
        const item = dayMap[dStr];
        const parts = dStr.split('-');
        const monthNum = parseInt(parts[1], 10) - 1;
        const monthName = MONTH_NAMES[monthNum] || parts[1];
        const dayNum = parseInt(parts[2], 10);
        return {
          id: dStr,
          label: `${dayNum}`,
          fullTitle: `${dayNum} ${monthName} ${parts[0]}`,
          date: dStr,
          pips: Math.round(item.pips),
          profitUSD: Math.round(item.profitUSD || 0),
          profitText: formatCompact(item.profitUSD || 0),
          rTotal: Number(toSafeNum(item.rTotal).toFixed(1)),
          tradesCount: item.tradesCount,
          wins: item.wins,
          losses: item.losses
        };
      });
    }

    const daysOfWeek = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    return daysOfWeek.map((d, i) => ({
      id: `day-${i}`,
      label: d,
      fullTitle: `${d} (No Trades)`,
      pips: 0,
      profitUSD: 0,
      profitText: null,
      rTotal: 0,
      tradesCount: 0,
      wins: 0,
      losses: 0
    }));
  }, [effectiveBreakdowns, allTrades, selectedYear, formatCompact]);

  // 1B. DYNAMIC WEEKLY PERFORMANCE (Audited per calendar week from full-history daily buckets)
  const weeklyPipsData = useMemo(() => {
    const weekMap = {};
    if (Array.isArray(effectiveBreakdowns?.daily)) {
      effectiveBreakdowns.daily
        .filter(item => item?._id && String(item._id).startsWith(selectedYear))
        .forEach(item => {
          const wk = getISOWeekDetails(item._id);
          if (!wk) return;
          const key = `W${String(wk.week).padStart(2, '0')}`;
          if (!weekMap[key]) {
            weekMap[key] = {
              key,
              weekNum: wk.week,
              pips: 0,
              rTotal: 0,
              profitUSD: 0,
              tradesCount: 0,
              wins: 0,
              losses: 0,
              dates: []
            };
          }
          weekMap[key].pips += Number(item.pips || 0);
          weekMap[key].rTotal += Number(item.rTotal || 0);
          weekMap[key].profitUSD += Number(item.profitUSD || 0);
          weekMap[key].tradesCount += Number(item.count || 0);
          weekMap[key].wins += Number(item.wins || 0);
          weekMap[key].losses += Number(item.losses || 0);
          weekMap[key].dates.push(item._id);
        });
    } else {
      const yearTrades = allTrades.filter(t => t?.date && String(t.date).startsWith(selectedYear));
      yearTrades.forEach(t => {
        const wk = getISOWeekDetails(t.date);
        if (!wk) return;
        const key = `W${String(wk.week).padStart(2, '0')}`;
        if (!weekMap[key]) {
          weekMap[key] = {
            key,
            weekNum: wk.week,
            pips: 0,
            rTotal: 0,
            profitUSD: 0,
            tradesCount: 0,
            wins: 0,
            losses: 0,
            dates: []
          };
        }
        weekMap[key].pips += toSafeNum(getTradePips(t));
        weekMap[key].rTotal += toSafeNum(getTradeR(t));
        weekMap[key].profitUSD += toSafeNum(getTradeTakeProfitUSD(t));
        weekMap[key].tradesCount += 1;
        if (isWinningTrade(t)) weekMap[key].wins += 1;
        if (isLosingTrade(t)) weekMap[key].losses += 1;
        weekMap[key].dates.push(String(t.date));
      });
    }

    const weekKeys = Object.keys(weekMap).sort((a, b) => weekMap[a].weekNum - weekMap[b].weekNum);

    if (weekKeys.length > 0) {
      const displayWeeks = weekKeys.length > 12 ? weekKeys.slice(-12) : weekKeys;
      return displayWeeks.map(k => {
        const item = weekMap[k];
        const minDate = item.dates.slice().sort()[0];
        let subStr = '';
        if (minDate) {
          const parts = String(minDate).split('-');
          const mIdx = parseInt(parts[1], 10) - 1;
          subStr = ` (${MONTH_NAMES[mIdx] || ''})`;
        }
        return {
          id: k,
          label: `${item.weekNum}`,
          fullTitle: `Week ${item.weekNum}${subStr} ${selectedYear}`,
          pips: Math.round(toSafeNum(item.pips)),
          profitUSD: Math.round(toSafeNum(item.profitUSD)),
          profitText: formatCompact(toSafeNum(item.profitUSD)),
          rTotal: Number(toSafeNum(item.rTotal).toFixed(1)),
          tradesCount: item.tradesCount,
          wins: item.wins,
          losses: item.losses
        };
      });
    }

    return [
      { id: 'W1', label: '1', fullTitle: 'Week 1', pips: 0, profitUSD: 0, profitText: null, rTotal: 0, tradesCount: 0, wins: 0, losses: 0 },
      { id: 'W2', label: '2', fullTitle: 'Week 2', pips: 0, profitUSD: 0, profitText: null, rTotal: 0, tradesCount: 0, wins: 0, losses: 0 },
      { id: 'W3', label: '3', fullTitle: 'Week 3', pips: 0, profitUSD: 0, profitText: null, rTotal: 0, tradesCount: 0, wins: 0, losses: 0 },
      { id: 'W4', label: '4', fullTitle: 'Week 4', pips: 0, profitUSD: 0, profitText: null, rTotal: 0, tradesCount: 0, wins: 0, losses: 0 },
      { id: 'W5', label: '5', fullTitle: 'Week 5', pips: 0, profitUSD: 0, profitText: null, rTotal: 0, tradesCount: 0, wins: 0, losses: 0 }
    ];
  }, [effectiveBreakdowns, allTrades, selectedYear, formatCompact]);

  // 1C. DYNAMIC MONTHLY PERFORMANCE (Jan - Dec for selectedYear)
  const monthlyPipsData = useMemo(() => {
    const serverMonthly = Array.isArray(breakdowns?.monthly) ? breakdowns.monthly : null;
    return MONTH_NAMES.map((monthName, idx) => {
      const mStr = String(idx + 1).padStart(2, '0');
      const prefix = `${selectedYear}-${mStr}`;

      if (serverMonthly) {
        const mItem = serverMonthly.find(m => m?._id === prefix);
        const count = toSafeNum(mItem?.count);
        const pips = toSafeNum(mItem?.totalPips);
        const profitUSD = toSafeNum(mItem?.totalProfitUSD);
        const rTotal = toSafeNum(mItem?.totalR);
        const wins = toSafeNum(mItem?.wins);
        const losses = toSafeNum(mItem?.losses);
        return {
          id: monthName,
          label: monthName,
          fullTitle: `${monthName} ${selectedYear}`,
          month: monthName,
          monthNum: idx + 1,
          pips: Math.round(pips),
          profitUSD: Math.round(profitUSD),
          profitText: count > 0 ? formatCompact(profitUSD) : null,
          rTotal: Number(toSafeNum(rTotal).toFixed(1)),
          tradesCount: count,
          wins,
          losses
        };
      }

      const monthTrades = allTrades.filter(t => t?.date && String(t.date).startsWith(prefix));
      const pips = monthTrades.reduce((sum, t) => sum + toSafeNum(getTradePips(t)), 0);
      const profitUSD = monthTrades.reduce((sum, t) => sum + toSafeNum(getTradeTakeProfitUSD(t)), 0);
      const rTotal = monthTrades.reduce((sum, t) => sum + toSafeNum(getTradeR(t)), 0);
      const wins = monthTrades.filter(isWinningTrade).length;
      const losses = monthTrades.filter(isLosingTrade).length;

      return {
        id: monthName,
        label: monthName,
        fullTitle: `${monthName} ${selectedYear}`,
        month: monthName,
        monthNum: idx + 1,
        pips: Math.round(pips),
        profitUSD: Math.round(profitUSD),
        profitText: monthTrades.length > 0 ? formatCompact(profitUSD) : null,
        rTotal: Number(toSafeNum(rTotal).toFixed(1)),
        tradesCount: monthTrades.length,
        wins,
        losses
      };
    });
  }, [breakdowns, allTrades, selectedYear, formatCompact]);

  // 1D. DYNAMIC YEARLY PERFORMANCE (Audited across all available years)
  const yearlyPipsData = useMemo(() => {
    const sortedYears = [...availableYears].sort();
    const serverYearly = Array.isArray(breakdowns?.yearly) ? breakdowns.yearly : null;
    return sortedYears.map(y => {
      if (serverYearly) {
        const yItem = serverYearly.find(item => item?._id === y);
        const count = yItem?.count || 0;
        const pips = Number(yItem?.totalPips || 0);
        const profitUSD = Number(yItem?.totalProfitUSD || 0);
        const rTotal = Number(yItem?.totalR || 0);
        return {
          id: y,
          label: y,
          fullTitle: `Year ${y}`,
          year: y,
          pips: Math.round(pips),
          profitUSD: Math.round(profitUSD),
          profitText: count > 0 ? formatCompact(profitUSD) : null,
          rTotal: Number(toSafeNum(rTotal).toFixed(1)),
          tradesCount: count,
          wins: yItem?.wins || 0,
          losses: yItem?.losses || 0
        };
      }

      const yearTrades = allTrades.filter(t => t?.date && String(t.date).startsWith(y));
      const pips = yearTrades.reduce((sum, t) => sum + getTradePips(t), 0);
      const profitUSD = yearTrades.reduce((sum, t) => sum + getTradeTakeProfitUSD(t), 0);
      const rTotal = yearTrades.reduce((sum, t) => sum + getTradeR(t), 0);
      const wins = yearTrades.filter(isWinningTrade).length;
      const losses = yearTrades.filter(isLosingTrade).length;

      return {
        id: y,
        label: y,
        fullTitle: `Year ${y}`,
        year: y,
        pips: Math.round(pips),
        profitUSD: Math.round(profitUSD),
        profitText: yearTrades.length > 0 ? formatCompact(profitUSD) : null,
        rTotal: Number(toSafeNum(rTotal).toFixed(1)),
        tradesCount: yearTrades.length,
        wins,
        losses
      };
    });
  }, [breakdowns, allTrades, availableYears, formatCompact]);

  // Active dataset based on selected performance period
  const activePerformanceData = useMemo(() => {
    if (performancePeriod === 'daily') return dailyPipsData;
    if (performancePeriod === 'weekly') return weeklyPipsData;
    if (performancePeriod === 'yearly') return yearlyPipsData;
    return monthlyPipsData;
  }, [performancePeriod, dailyPipsData, weeklyPipsData, monthlyPipsData, yearlyPipsData]);

  // Dynamic Chart Y-Scale calculations based on converted P&L
  const activeScaleMax = useMemo(() => {
    const maxVal = Math.max(...activePerformanceData.map(m => Math.abs(convert(m.profitUSD || 0))), 0);
    if (maxVal === 0) return Math.round(convert(100)) || 100;
    if (maxVal <= 50) return 50;
    if (maxVal <= 100) return 100;
    if (maxVal <= 250) return 250;
    if (maxVal <= 500) return 500;
    if (maxVal <= 1000) return 1000;
    return Math.ceil(maxVal / 500) * 500;
  }, [activePerformanceData, convert]);

  const formatYAxis = (val) => {
    if (val === 0) return `${symbol}0`;
    const abs = Math.abs(val);
    const sign = val > 0 ? '+' : '-';
    if (abs >= 1000000) {
      return `${sign}${symbol}${(abs / 1000000).toFixed(1).replace(/\.0$/, '')}M`;
    }
    if (abs >= 1000) {
      const k = (abs / 1000).toFixed(abs % 1000 === 0 ? 0 : 1);
      return `${sign}${symbol}${k}k`;
    }
    return `${sign}${symbol}${Math.round(abs)}`;
  };

  const monthlyScaleMax = activeScaleMax;

  // 2. DYNAMIC TRADES BY ASSET (Donut - full-history server breakdowns when present)
  const assetData = useMemo(() => {
    const palette = ['#f59e0b', '#00a8ff', '#8c52ff', '#00f59b', '#ff7b00', '#ec4899', '#14b8a6', '#94a3b8'];

    if (Array.isArray(breakdowns?.instruments)) {
      const sorted = [...breakdowns.instruments]
        .filter(item => item?.instrument && item.count > 0)
        .sort((a, b) => b.count - a.count);
      const total = sorted.reduce((sum, item) => sum + item.count, 0);
      if (total === 0) {
        return [{ name: 'No Data', pct: 100, color: '#64748b', count: 0 }];
      }
      if (sorted.length <= 5) {
        return sorted.map((item, i) => ({
          name: item.instrument,
          count: item.count,
          pct: Number(((item.count / total) * 100).toFixed(1)),
          color: palette[i % palette.length]
        }));
      }
      const top4 = sorted.slice(0, 4).map((item, i) => ({
        name: item.instrument,
        count: item.count,
        pct: Number(((item.count / total) * 100).toFixed(1)),
        color: palette[i]
      }));
      const otherCount = sorted.slice(4).reduce((sum, item) => sum + item.count, 0);
      top4.push({
        name: 'Others',
        count: otherCount,
        pct: Number(((otherCount / total) * 100).toFixed(1)),
        color: '#94a3b8'
      });
      return top4;
    }

    if (allTrades.length === 0) {
      return [{ name: 'No Data', pct: 100, color: '#64748b', count: 0 }];
    }

    const counts = {};
    allTrades.forEach(t => {
      const sym = String(t?.instrument || 'EURUSD').trim().toUpperCase();
      counts[sym] = (counts[sym] || 0) + 1;
    });

    const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);

    if (sorted.length <= 5) {
      return sorted.map(([name, count], i) => ({
        name,
        count,
        pct: Number(((count / allTrades.length) * 100).toFixed(1)),
        color: palette[i % palette.length]
      }));
    }

    const top4 = sorted.slice(0, 4).map(([name, count], i) => ({
      name,
      count,
      pct: Number(((count / allTrades.length) * 100).toFixed(1)),
      color: palette[i]
    }));

    const otherCount = sorted.slice(4).reduce((sum, item) => sum + item[1], 0);
    top4.push({
      name: 'Others',
      count: otherCount,
      pct: Number(((otherCount / allTrades.length) * 100).toFixed(1)),
      color: '#94a3b8'
    });

    return top4;
  }, [breakdowns, allTrades]);

  // 4. DYNAMIC TRADE DIRECTION (Donut: Buy vs Sell across 100% history)
  const directionData = useMemo(() => {
    if (Array.isArray(breakdowns?.directions)) {
      const buyRow = breakdowns.directions.find(d => d?.direction === 'Buy');
      const sellRow = breakdowns.directions.find(d => d?.direction === 'Sell');
      const buyCount = Number(buyRow?.count || 0);
      const sellCount = Number(sellRow?.count || 0);
      const total = buyCount + sellCount;
      if (total === 0) {
        return [
          { name: 'Buy', pct: 50, color: '#00f59b', count: 0 },
          { name: 'Sell', pct: 50, color: '#ff3366', count: 0 }
        ];
      }
      return [
        { name: 'Buy', pct: Number(((buyCount / total) * 100).toFixed(1)), color: '#00f59b', count: buyCount },
        { name: 'Sell', pct: Number(((sellCount / total) * 100).toFixed(1)), color: '#ff3366', count: sellCount }
      ];
    }

    if (allTrades.length === 0) {
      return [
        { name: 'Buy', pct: 50, color: '#00f59b', count: 0 },
        { name: 'Sell', pct: 50, color: '#ff3366', count: 0 }
      ];
    }

    let buyCount = 0;
    let sellCount = 0;

    allTrades.forEach(t => {
      if (getTradeDisplaySide(t) === 'Sell') sellCount++;
      else buyCount++;
    });

    const buyPct = Number(((buyCount / allTrades.length) * 100).toFixed(1));
    const sellPct = Number(((sellCount / allTrades.length) * 100).toFixed(1));

    return [
      { name: 'Buy', pct: buyPct, color: '#00f59b', count: buyCount },
      { name: 'Sell', pct: sellPct, color: '#ff3366', count: sellCount }
    ];
  }, [breakdowns, allTrades]);


  // 6. DYNAMIC RISK PER TRADE (Horizontal Bars by R:R distribution across 100% history)
  const riskData = useMemo(() => {
    const bucketDefs = [
      { label: '< 1.0 R', color: '#ff7b00' },
      { label: '1.0 - 1.5 R', color: '#00a8ff' },
      { label: '1.5 - 2.5 R', color: '#00f59b' },
      { label: '> 2.5 R', color: '#8c52ff' }
    ];

    if (Array.isArray(breakdowns?.riskBuckets)) {
      const countMap = {};
      breakdowns.riskBuckets.forEach(b => {
        if (b?._id) countMap[b._id] = Number(b.count || 0);
      });
      const total = Object.values(countMap).reduce((sum, c) => sum + c, 0);
      if (total === 0) {
        return bucketDefs.map(def => ({ ...def, pct: 0, count: 0 }));
      }
      return bucketDefs.map(def => {
        const count = countMap[def.label] || 0;
        return {
          ...def,
          pct: Number(((count / total) * 100).toFixed(1)),
          count
        };
      });
    }

    if (allTrades.length === 0) {
      return bucketDefs.map(def => ({ ...def, pct: 0, count: 0 }));
    }

    let under1 = 0;
    let r1to15 = 0;
    let r15to25 = 0;
    let over25 = 0;

    allTrades.forEach(t => {
      const rr = Number(t.rr || t.rResult || 1.5);
      if (rr < 1.0) under1++;
      else if (rr <= 1.5) r1to15++;
      else if (rr <= 2.5) r15to25++;
      else over25++;
    });

    const total = allTrades.length;
    return [
      { label: '< 1.0 R', pct: Number(((under1 / total) * 100).toFixed(1)), color: '#ff7b00', count: under1 },
      { label: '1.0 - 1.5 R', pct: Number(((r1to15 / total) * 100).toFixed(1)), color: '#00a8ff', count: r1to15 },
      { label: '1.5 - 2.5 R', pct: Number(((r15to25 / total) * 100).toFixed(1)), color: '#00f59b', count: r15to25 },
      { label: '> 2.5 R', pct: Number(((over25 / total) * 100).toFixed(1)), color: '#8c52ff', count: over25 }
    ];
  }, [breakdowns, allTrades]);

  // 7. DYNAMIC RECENT TRADES (Sorted descending by date & time, canonical side & outcome)
  const recentTradesList = useMemo(() => {
    const rawList = Array.isArray(recentTrades) && recentTrades.length > 0
      ? recentTrades
      : (Array.isArray(allTrades) ? allTrades : []);
    const list = [...rawList].filter(Boolean).sort(compareTradesChronologicalDesc).slice(0, 6);
    return list.map(t => {
      const normRes = normalizeTradeResult(t);
      const isWin = normRes === 'WIN';
      const isLoss = normRes === 'LOSS';
      const type = String(getTradeDisplaySide(t) || 'Buy');
      const pipsVal = toSafeNum(getTradePips(t));
      const rVal = toSafeNum(getTradeR(t));

      const pnlVal = toSafeNum(getTradeTakeProfitUSD(t));
      const pnlUSD = format(pnlVal, { showSign: true, decimals: 2 });
      const rrNum = toSafeNum(t?.rr, 0);

      return {
        ...t,
        date: t?.date ? String(t.date) : 'Today',
        asset: t?.instrument ? String(t.instrument) : 'EURUSD',
        type,
        entry: t?.levelTraded ? String(t.levelTraded) : 'Market',
        exit: normRes,
        pips: `${pipsVal >= 0 ? '+' : ''}${pipsVal.toFixed(1)} Pips`,
        pnl: `${rVal >= 0 ? '+' : ''}${rVal.toFixed(1)}R`,
        pnlUSD,
        pnlVal,
        rr: rrNum > 0 ? rrNum.toFixed(1) : '1.5',
        isWin,
        isLoss
      };
    });
  }, [recentTrades, allTrades, format]);

  // 8. DYNAMIC DAILY CALENDAR DAYS FOR SELECTED MONTH (Full-history server aggregation + local fallback)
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
      if (calendarApiDays) {
        const entry = calendarApiDays[dateKey];
        if (!entry || entry.tradesCount === 0) {
          return { status: 'none', pips: 0, dayProfit: 0, profitText: null, tradesCount: 0 };
        }
        const dayProfit = Number(entry.profitUSD || 0);
        const pips = Number(entry.pips || 0);
        let status = 'be';
        if (dayProfit > 0 || (dayProfit === 0 && pips > 0)) status = 'win';
        else if (dayProfit < 0 || (dayProfit === 0 && pips < 0)) status = 'loss';
        return {
          status,
          pips,
          dayProfit,
          profitText: formatCompact(dayProfit),
          tradesCount: entry.tradesCount
        };
      }

      const dayTrades = allTrades.filter(t => t?.date === dateKey && isCompletedTrade(t));
      if (dayTrades.length === 0) {
        return { status: 'none', pips: 0, dayProfit: 0, profitText: null, tradesCount: 0 };
      }
      const pips = dayTrades.reduce((sum, t) => sum + getTradePips(t), 0);
      const dayProfit = dayTrades.reduce((sum, t) => sum + getTradeTakeProfitUSD(t), 0);
      let status = 'be';
      if (dayProfit > 0 || (dayProfit === 0 && pips > 0)) status = 'win';
      else if (dayProfit < 0 || (dayProfit === 0 && pips < 0)) status = 'loss';
      return {
        status,
        pips,
        dayProfit,
        profitText: formatCompact(dayProfit),
        tradesCount: dayTrades.length
      };
    };

    const days = [];

    // 1. Leading padding cells from previous month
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
        pips: `${metrics.pips >= 0 ? '+' : ''}${Math.round(metrics.pips)}`,
        profitUSD: metrics.dayProfit,
        profitText: metrics.profitText,
        tradesCount: metrics.tradesCount
      });
    }

    const todayStr = getLocalTodayDateString();

    // 2. Actual days of current month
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
        pips: `${metrics.pips >= 0 ? '+' : ''}${Math.round(metrics.pips)}`,
        profitUSD: metrics.dayProfit,
        profitText: metrics.profitText,
        tradesCount: metrics.tradesCount
      });
    }

    // 3. Complete grid to full 7-day rows (35 or 42 cells)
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
        pips: `${metrics.pips >= 0 ? '+' : ''}${Math.round(metrics.pips)}`,
        profitUSD: metrics.dayProfit,
        profitText: metrics.profitText,
        tradesCount: metrics.tradesCount
      });
    }

    return days;
  }, [calendarApiDays, allTrades, selectedMonth, formatCompact]);

  const calendarMonthSummary = useMemo(() => {
    const activeDays = calendarDays.filter(d => !d.isOtherMonth && d.tradesCount > 0);
    let winDays = 0;
    let lossDays = 0;
    let beDays = 0;
    for (const d of activeDays) {
      if (d.dayResult === 'win') winDays += 1;
      else if (d.dayResult === 'loss') lossDays += 1;
      else if (d.dayResult === 'be') beDays += 1;
    }
    const totalActive = activeDays.length;
    const dayWinRate = totalActive > 0 ? Number(((winDays / totalActive) * 100).toFixed(1)) : 0;
    return { winDays, lossDays, beDays, totalActive, dayWinRate };
  }, [calendarDays]);

  // 9. DYNAMIC KEY METRICS (Avg Win, Avg Loss, Largest Win, Largest Loss in P&L $ and Pips across all history)
  const keyMetrics = useMemo(() => {
    const fmtCurrVal = (num) => {
      return format(num, { showSign: true, decimals: currency === 'JPY' ? 0 : 2 });
    };

    if (stats && stats.totalTrades !== undefined) {
      const wCount = toSafeNum(stats.winningTrades);
      const lCount = toSafeNum(stats.losingTrades);
      const avgWinPipsVal = (wCount > 0 ? toSafeNum(stats.pipsGain) / wCount : 0).toFixed(1);
      const avgLossPipsVal = (lCount > 0 ? -(toSafeNum(stats.loosePips) / lCount) : 0).toFixed(1);
      const largestWinPipsVal = toSafeNum(stats.largestWinPips).toFixed(1);
      const largestLossPipsVal = toSafeNum(stats.largestLossPips).toFixed(1);

      return {
        avgWin: `+${avgWinPipsVal} Pips`,
        avgWinUSD: fmtCurrVal(Number(stats.avgWinUSD || 0)),
        avgLoss: `${avgLossPipsVal} Pips`,
        avgLossUSD: fmtCurrVal(Number(stats.avgLossUSD || 0)),
        largestWin: `+${largestWinPipsVal} Pips`,
        largestWinUSD: fmtCurrVal(Number(stats.bestTradeUSD || 0)),
        largestLoss: `${largestLossPipsVal} Pips`,
        largestLossUSD: fmtCurrVal(Number(stats.worstTradeUSD || 0))
      };
    }

    const winPips = winningTrades.map(t => Math.abs(getTradePips(t)));
    const lossPips = losingTrades.map(t => -Math.abs(getTradePips(t)));

    const winProfits = winningTrades.map(t => getTradeTakeProfitUSD(t));
    const lossProfits = losingTrades.map(t => getTradeTakeProfitUSD(t));

    const avgWinPips = winPips.length > 0
      ? (winPips.reduce((s, p) => s + p, 0) / winPips.length).toFixed(1)
      : '0.0';

    const avgLossPips = lossPips.length > 0
      ? (lossPips.reduce((s, p) => s + p, 0) / lossPips.length).toFixed(1)
      : '0.0';

    const largestWinPips = winPips.length > 0 ? Math.max(...winPips).toFixed(1) : '0.0';
    const largestLossPips = lossPips.length > 0 ? Math.min(...lossPips).toFixed(1) : '0.0';

    const avgWinUSDVal = winProfits.length > 0
      ? (winProfits.reduce((s, p) => s + p, 0) / winProfits.length)
      : 0;

    const avgLossUSDVal = lossProfits.length > 0
      ? (lossProfits.reduce((s, p) => s + p, 0) / lossProfits.length)
      : 0;

    const largestWinUSDVal = winProfits.length > 0 ? Math.max(...winProfits) : 0;
    const largestLossUSDVal = lossProfits.length > 0 ? Math.min(...lossProfits) : 0;

    return {
      avgWin: `+${avgWinPips} Pips`,
      avgWinUSD: fmtCurrVal(avgWinUSDVal),
      avgLoss: `${avgLossPips} Pips`,
      avgLossUSD: fmtCurrVal(avgLossUSDVal),
      largestWin: `+${largestWinPips} Pips`,
      largestWinUSD: fmtCurrVal(largestWinUSDVal),
      largestLoss: `${largestLossPips} Pips`,
      largestLossUSD: fmtCurrVal(largestLossUSDVal)
    };
  }, [stats, winningTrades, losingTrades, format, currency]);

  // Donut SVG generator helper
  const createDonutArcs = (items, total, radius = 52, strokeWidth = 18) => {
    let cumulativeAngle = -90; // Start at top
    return items.map((item) => {
      const sliceAngle = ((item.pct || 0) / 100) * 360;
      const startAngle = cumulativeAngle;
      const endAngle = cumulativeAngle + Math.max(0.1, sliceAngle);
      cumulativeAngle += sliceAngle;

      const startRad = (startAngle * Math.PI) / 180;
      const endRad = (endAngle * Math.PI) / 180;

      const cx = 85;
      const cy = 85;

      const x1 = cx + radius * Math.cos(startRad);
      const y1 = cy + radius * Math.sin(startRad);
      const x2 = cx + radius * Math.cos(endRad);
      const y2 = cy + radius * Math.sin(endRad);

      const largeArc = sliceAngle > 180 ? 1 : 0;
      const pathData = sliceAngle >= 359.9
        ? `M ${cx} ${cy - radius} A ${radius} ${radius} 0 1 1 ${cx - 0.01} ${cy - radius}`
        : `M ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2}`;

      return {
        ...item,
        pathData,
        strokeWidth
      };
    });
  };

  const assetArcs = useMemo(() => createDonutArcs(assetData, 100, 52, 18), [assetData]);
  const directionArcs = useMemo(() => createDonutArcs(directionData, 100, 52, 18), [directionData]);

  // Win rate donut calculations (Enlarged)
  const winRadius = 76;
  const winCircumference = 2 * Math.PI * winRadius;
  const winStrokeOffset = totalTradesCount > 0
    ? Math.max(0, winCircumference - (winRateVal / 100) * winCircumference)
    : winCircumference;

  return (
    <div className="modern-pips-dashboard">
      
      {/* =========================================================================
          TOP BANNER: BRANDING & INSPIRATIONAL DASHBOARD BANNER
          ========================================================================= */}
      <div className="modern-hero-banner" role="banner" aria-label="TradeJourn Trading Dashboard Banner">
        <picture className="banner-picture banner-dash-light">
          <source srcSet={dashLightSvg} type="image/svg+xml" />
          <img
            src={dashImg}
            alt="TradeJourn Dashboard Banner"
            className="banner-dash-img"
            loading="eager"
            width="1200"
            height="200"
          />
        </picture>
        <picture className="banner-picture banner-dash-dark">
          <source srcSet={dashDarkSvg} type="image/svg+xml" />
          <img
            src={dashDarkImg}
            alt="TradeJourn Dashboard Banner"
            className="banner-dash-img"
            loading="eager"
            width="1200"
            height="200"
          />
        </picture>
      </div>

      {/* Zero State Quick Action if no trades exist yet */}
      {totalTradesCount === 0 && onOpenAddTrade && (
        <div className="zero-state-starter-card" style={{ justifyContent: 'center' }}>
          <button
            type="button"
            className="btn-primary"
            onClick={onOpenAddTrade}
            style={{ fontSize: '0.88rem', padding: '10px 36px', minWidth: '240px' }}
          >
            <Plus size={16} />
            <span>Quick Add Trade</span>
          </button>
        </div>
      )}

      {/* =========================================================================
          TOP 5 KPI CARDS (Completely Dynamic)
          ========================================================================= */}
      <div className="modern-kpi-row">
        
        {/* 1. Total Trades */}
        <div className="modern-kpi-card">
          <div className="kpi-icon-box blue">
            <BarChart2 size={18} />
          </div>
          <div className="kpi-content">
            <span className="kpi-label">Total Trades</span>
            <div className="kpi-val">{totalTradesCount}</div>
            <div className={`kpi-trend ${trends.tradesTrendUp ? 'positive' : 'negative'}`}>
              {trends.tradesTrendUp ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
              <span>{trends.tradesTrend}</span>
              <span className="kpi-sub-txt">vs last month</span>
            </div>
          </div>
        </div>

        {/* 2. Win Rate */}
        <div className="modern-kpi-card">
          <div className="kpi-icon-box teal">
            <Target size={18} />
          </div>
          <div className="kpi-content">
            <span className="kpi-label">Win Rate</span>
            <div className="kpi-val">{winRateVal}%</div>
            <div className={`kpi-trend ${trends.wrTrendUp ? 'positive' : 'negative'}`}>
              {trends.wrTrendUp ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
              <span>{trends.wrTrend}</span>
              <span className="kpi-sub-txt">vs last month</span>
            </div>
          </div>
        </div>

        {/* 3. Net Profit / PnL */}
        <div className="modern-kpi-card">
          <div className="kpi-icon-box gold">
            <DollarSign size={18} />
          </div>
          <div className="kpi-content">
            <span className="kpi-label">Net Profit</span>
            <div className={`kpi-val ${totalProfitVal >= 0 ? 'text-profit' : 'text-loss'}`}>
              {format(totalProfitVal, { showSign: true, decimals: 0 })}
            </div>
            <div className={`kpi-trend ${trends.profitTrendUp ? 'positive' : 'negative'}`}>
              {trends.profitTrendUp ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
              <span>{trends.profitTrend}</span>
              <span className="kpi-sub-txt">vs last month</span>
            </div>
          </div>
        </div>

        {/* 4. Total Pips */}
        <div className="modern-kpi-card">
          <div className="kpi-icon-box green">
            <TrendingUp size={18} />
          </div>
          <div className="kpi-content">
            <span className="kpi-label">Total Pips</span>
            <div className={`kpi-val ${totalPipsVal >= 0 ? 'text-profit' : 'text-loss'}`}>
              {totalPipsVal >= 0 ? '+' : ''}{totalPipsVal.toLocaleString()}
              <span className="kpi-unit">Pips</span>
            </div>
            <div className={`kpi-trend ${trends.pipsTrendUp ? 'positive' : 'negative'}`}>
              {trends.pipsTrendUp ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
              <span>{trends.pipsTrend}</span>
              <span className="kpi-sub-txt">vs last month</span>
            </div>
          </div>
        </div>

        {/* 5. Risk : Reward */}
        <div className="modern-kpi-card">
          <div className="kpi-icon-box indigo">
            <Scale size={18} />
          </div>
          <div className="kpi-content">
            <span className="kpi-label">Avg Risk : Reward</span>
            <div className="kpi-val">{riskRewardRatio}</div>
            <div className={`kpi-trend ${trends.rrTrendUp ? 'positive' : 'negative'}`}>
              {trends.rrTrendUp ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
              <span>{trends.rrTrend}</span>
              <span className="kpi-sub-txt">vs last month</span>
            </div>
          </div>
        </div>

      </div>

      {/* =========================================================================
          ROW 1: MONTHLY PERFORMANCE (PIPS) | WIN RATE
          ========================================================================= */}
      <div className="modern-charts-grid-row1">
        
        {/* A. Dynamic Multi-Period Performance in Pips (Daily, Weekly, Monthly, Yearly) */}
        <div className="modern-panel monthly-pips-panel">
          <div className="panel-top-bar" style={{ flexWrap: 'wrap', gap: '12px' }}>
            <div>
              <h3>
                {performancePeriod === 'daily' && 'Daily Performance'}
                {performancePeriod === 'weekly' && 'Weekly Performance'}
                {performancePeriod === 'monthly' && 'Monthly Performance'}
                {performancePeriod === 'yearly' && 'Yearly Performance'}
              </h3>
              <p className="panel-sub">
                {performancePeriod === 'daily' && 'Net profit/loss audited per trading day'}
                {performancePeriod === 'weekly' && 'Net profit/loss audited per calendar week'}
                {performancePeriod === 'monthly' && 'Net profit/loss audited per calendar month'}
                {performancePeriod === 'yearly' && 'Net profit/loss audited per calendar year'}
              </p>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              {/* Period Switcher: Daily | Weekly | Monthly | Yearly */}
              <div className="pips-timeframe-picker" style={{ padding: '3px 4px', gap: '3px' }}>
                {[
                  { id: 'daily', label: 'Daily' },
                  { id: 'weekly', label: 'Weekly' },
                  { id: 'monthly', label: 'Monthly' },
                  { id: 'yearly', label: 'Yearly' }
                ].map(p => {
                  const isActive = performancePeriod === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={`pips-tf-btn ${isActive ? 'active' : ''}`}
                      onClick={() => {
                        setPerformancePeriod(p.id);
                        setHoveredPerfItem(null);
                      }}
                      style={{ padding: '4px 9px', fontSize: '0.72rem' }}
                    >
                      <span>{p.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Year Dropdown (for Daily, Weekly, Monthly) */}
              {performancePeriod !== 'yearly' && (
                <div className="panel-select-wrap">
                  <select value={selectedYear} onChange={e => setSelectedYear(e.target.value)}>
                    {availableYears.map(y => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                  <ChevronDown size={14} className="select-arrow" />
                </div>
              )}
            </div>
          </div>

          {/* SVG Bar Chart for Multi-Period Pips */}
          <div className="chart-canvas-wrap">
            <svg viewBox="0 0 520 220" className="chart-svg">
              {/* Zero baseline */}
              <line x1="45" y1="110" x2="510" y2="110" className="chart-zero-line" strokeWidth="1.2" />

              {/* Dynamic Y-Axis Grid & Labels (in active currency) */}
              {[
                { val: formatYAxis(activeScaleMax), y: 25 },
                { val: formatYAxis(Math.round(activeScaleMax / 2)), y: 68 },
                { val: `${symbol}0`, y: 110 },
                { val: formatYAxis(-Math.round(activeScaleMax / 2)), y: 152 },
                { val: formatYAxis(-activeScaleMax), y: 195 }
              ].map((g, idx) => (
                <g key={idx}>
                  <line x1="45" y1={g.y} x2="510" y2={g.y} className="chart-grid-line" strokeDasharray="3 3" />
                  <text x="38" y={g.y + 4} className="chart-axis-text" fontSize="10" fontFamily="var(--font-mono)" textAnchor="end">
                    {g.val}
                  </text>
                </g>
              ))}

              {/* Dynamic Multi-Period Bars */}
              {(() => {
                const numBars = activePerformanceData.length || 1;
                const plotLeft = 45;
                const plotRight = 510;
                const availableWidth = plotRight - plotLeft;
                const colWidth = availableWidth / numBars;
                const barWidth = Math.min(26, Math.max(10, colWidth * 0.52));

                return activePerformanceData.map((d, i) => {
                  const x = plotLeft + i * colWidth + (colWidth - barWidth) / 2;
                  const centerX = plotLeft + i * colWidth + colWidth / 2;
                  const convertedProfit = convert(d.profitUSD || 0);
                  const isPositive = convertedProfit >= 0;
                  const heightAvailable = 85;
                  const barHeight = Math.abs(convertedProfit) > 0
                    ? Math.max(3, (Math.abs(convertedProfit) / activeScaleMax) * heightAvailable)
                    : (d.tradesCount > 0 ? 2 : 0);
                  const y = isPositive ? (110 - barHeight) : 110;

                  const rawXPercent = (centerX / 520) * 100;
                  const leftPercent = Math.max(16, Math.min(84, rawXPercent));
                  const barTopY = isPositive ? (110 - barHeight) : 110;
                  const topPercent = Math.max(8, (barTopY / 220) * 100);

                  const perfItemWithPos = {
                    ...d,
                    leftPercent,
                    topPercent
                  };

                  return (
                    <g
                      key={d.id || i}
                      className="monthly-bar-item"
                      onMouseEnter={() => setHoveredPerfItem(perfItemWithPos)}
                      onMouseLeave={() => setHoveredPerfItem(null)}
                      onClick={(e) => {
                        e.stopPropagation();
                        setHoveredPerfItem(hoveredPerfItem?.id === d.id ? null : perfItemWithPos);
                      }}
                      style={{ cursor: 'pointer' }}
                    >
                      {/* Hover highlight bar track */}
                      <rect
                        x={x - 4}
                        y="15"
                        width={barWidth + 8}
                        height="185"
                        fill="transparent"
                      />
                      {barHeight > 0 ? (
                        <rect
                          x={x}
                          y={y}
                          width={barWidth}
                          height={barHeight}
                          rx="3"
                          fill={isPositive ? '#00f59b' : '#ff3366'}
                          opacity={hoveredPerfItem?.id === d.id ? '1' : '0.85'}
                          style={{ transition: 'opacity 0.2s, height 0.3s' }}
                        />
                      ) : (
                        // Subtle baseline marker for periods with 0 trades
                        <line
                          x1={x}
                          y1="110"
                          x2={x + barWidth}
                          y2="110"
                          className="chart-empty-marker"
                          strokeWidth="2"
                        />
                      )}
                      <text
                        x={plotLeft + i * colWidth + colWidth / 2}
                        y="212"
                        className={`chart-month-label ${d.tradesCount > 0 ? 'active' : ''}`}
                        fontSize={numBars > 10 ? '9.5' : '10.5'}
                        fontFamily="var(--font-sans)"
                        fontWeight={d.tradesCount > 0 ? '700' : '400'}
                        textAnchor="middle"
                      >
                        {d.label}
                      </text>
                    </g>
                  );
                });
              })()}
            </svg>
            {hoveredPerfItem && (
              <div
                className="chart-floating-tooltip"
                style={{
                  position: 'absolute',
                  left: `${hoveredPerfItem.leftPercent ?? 50}%`,
                  top: `${hoveredPerfItem.topPercent ?? 20}%`,
                  transform: 'translate(-50%, calc(-100% - 10px))',
                  pointerEvents: 'none',
                  transition: 'left 0.15s ease, top 0.15s ease',
                  zIndex: 25
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <strong>{hoveredPerfItem.fullTitle || hoveredPerfItem.label}:</strong>
                  <span
                    style={{
                      color: hoveredPerfItem.profitUSD >= 0 ? 'var(--profit)' : 'var(--loss)',
                      fontWeight: '800',
                      fontSize: '0.85rem',
                      fontFamily: 'var(--font-mono)',
                      background: hoveredPerfItem.profitUSD >= 0 ? 'rgba(0, 245, 155, 0.14)' : 'rgba(255, 51, 102, 0.14)',
                      padding: '2px 7px',
                      borderRadius: '5px',
                      border: `1px solid ${hoveredPerfItem.profitUSD >= 0 ? 'rgba(0, 245, 155, 0.3)' : 'rgba(255, 51, 102, 0.3)'}`
                    }}
                  >
                    {format(hoveredPerfItem.profitUSD, { showSign: true, decimals: 0 })}
                  </span>
                  <span style={{ color: hoveredPerfItem.pips >= 0 ? 'var(--profit)' : 'var(--loss)', fontWeight: '700', fontSize: '0.78rem' }}>
                    {hoveredPerfItem.pips >= 0 ? '+' : ''}{hoveredPerfItem.pips} Pips
                  </span>
                </div>
                <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: '4px' }}>
                  {hoveredPerfItem.tradesCount} {hoveredPerfItem.tradesCount === 1 ? 'trade' : 'trades'} ({hoveredPerfItem.wins}W / {hoveredPerfItem.losses}L)
                </div>
              </div>
            )}
          </div>
        </div>

        {/* B. Win Rate (Circular Donut Chart with Dynamic Count) */}
        <div className="modern-panel winrate-panel">
          <div className="panel-top-bar">
            <h3>Win Rate</h3>
          </div>

          <div className="winrate-donut-stage">
            {/* Enlarged Donut SVG */}
            <div className="donut-canvas">
              <svg width="220" height="220" viewBox="0 0 220 220" className="donut-svg">
                <defs>
                  <filter id="winGlowModern" x="-20%" y="-20%" width="140%" height="140%">
                    <feGaussianBlur stdDeviation="3.5" result="blur" />
                    <feComposite in="SourceGraphic" in2="blur" operator="over" />
                  </filter>
                </defs>

                {/* Loss Background Ring (Red) */}
                <circle
                  cx="110"
                  cy="110"
                  r={winRadius}
                  stroke={totalTradesCount > 0 ? '#ff3366' : 'var(--border-medium)'}
                  strokeWidth="26"
                  fill="transparent"
                  opacity={totalTradesCount > 0 ? '0.85' : '0.35'}
                />

                {/* Win Foreground Ring (Emerald Green) */}
                {totalTradesCount > 0 && winRateVal > 0 && (
                  <circle
                    cx="110"
                    cy="110"
                    r={winRadius}
                    stroke="#00f59b"
                    strokeWidth="26"
                    strokeDasharray={winCircumference}
                    strokeDashoffset={winStrokeOffset}
                    strokeLinecap="butt"
                    fill="transparent"
                    filter="url(#winGlowModern)"
                    transform="rotate(-90 110 110)"
                    style={{ transition: 'stroke-dashoffset 0.8s ease' }}
                  />
                )}

                {/* Center Percentage - Enlarged */}
                <text x="110" y="113" textAnchor="middle" className="donut-center-num" fontSize="32" fontWeight="800" fontFamily="var(--font-sans)">
                  {winRateVal}%
                </text>
                <text x="110" y="136" textAnchor="middle" fill="#94a3b8" fontSize="13" fontWeight="700">
                  {winCount}W / {lossCount}L
                </text>
              </svg>
            </div>

            {/* Legend on Right */}
            <div className="donut-legend-col">
              <div className="legend-row">
                <span className="legend-dot green" />
                <div>
                  <span className="legend-name">Winning Trades</span>
                  <div className="legend-val">{winCount}</div>
                </div>
              </div>

              <div className="legend-row">
                <span className="legend-dot red" />
                <div>
                  <span className="legend-name">Losing Trades</span>
                  <div className="legend-val">{lossCount}</div>
                </div>
              </div>

              {beCount > 0 && (
                <div className="legend-row">
                  <span className="legend-dot" style={{ background: '#94a3b8' }} />
                  <div>
                    <span className="legend-name">Break-Even</span>
                    <div className="legend-val">{beCount}</div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

      </div>

      {/* =========================================================================
          ROW 2: TRADES BY ASSET | TRADE DIRECTION | RISK PER TRADE
          ========================================================================= */}
      <div className="modern-charts-grid-row2">
        
        {/* 1. Trades by Asset */}
        <div className="modern-panel asset-panel">
          <div className="panel-top-bar">
            <h3>Trades by Asset</h3>
          </div>
          <div className="donut-stage-layout">
            <div className="donut-canvas-asset">
              <svg width="170" height="170" viewBox="0 0 170 170">
                {assetArcs.map((arc, i) => (
                  <path
                    key={i}
                    d={arc.pathData}
                    fill="none"
                    stroke={arc.color}
                    strokeWidth={arc.strokeWidth}
                    strokeLinecap="round"
                    style={{ transition: 'stroke-width 0.2s', cursor: 'pointer' }}
                    onMouseEnter={() => setHoveredAsset(arc)}
                    onMouseLeave={() => setHoveredAsset(null)}
                  />
                ))}
                <text x="85" y="80" textAnchor="middle" className="donut-center-num" fontSize="20" fontWeight="800" fontFamily="var(--font-sans)">
                  {totalTradesCount}
                </text>
                <text x="85" y="96" textAnchor="middle" fill="#64748b" fontSize="10" fontWeight="700">
                  Trades
                </text>
              </svg>
            </div>

            <div className="asset-legend-list">
              {assetData.map((item, i) => (
                <div key={i} className="asset-legend-item">
                  <div className="asset-legend-left">
                    <span className="legend-square" style={{ background: item.color }} />
                    <span className="asset-name">{item.name}</span>
                  </div>
                  <span className="asset-pct">{item.pct}%</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 2. Trade Direction */}
        <div className="modern-panel direction-panel">
          <div className="panel-top-bar">
            <h3>Trade Direction</h3>
          </div>
          <div className="donut-stage-layout">
            <div className="donut-canvas-asset">
              <svg width="170" height="170" viewBox="0 0 170 170">
                {directionArcs.map((arc, i) => (
                  <path
                    key={i}
                    d={arc.pathData}
                    fill="none"
                    stroke={arc.color}
                    strokeWidth={arc.strokeWidth}
                    strokeLinecap="round"
                  />
                ))}
                <text x="85" y="80" textAnchor="middle" className="donut-center-num" fontSize="20" fontWeight="800" fontFamily="var(--font-sans)">
                  {totalTradesCount}
                </text>
                <text x="85" y="96" textAnchor="middle" fill="#64748b" fontSize="10" fontWeight="700">
                  Trades
                </text>
              </svg>
            </div>

            <div className="asset-legend-list">
              {directionData.map((item, i) => (
                <div key={i} className="asset-legend-item">
                  <div className="asset-legend-left">
                    <span className="legend-square" style={{ background: item.color }} />
                    <span className="asset-name">{item.name}</span>
                  </div>
                  <span className="asset-pct">{item.pct}%</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 3. Risk Per Trade */}
        <div className="modern-panel risk-panel">
          <div className="panel-top-bar">
            <h3>Risk Per Trade</h3>
          </div>
          <div className="horizontal-bars-stage">
            {riskData.map((r, i) => (
              <div key={i} className="hbar-row">
                <span className="hbar-label">{r.label}</span>
                <div className="hbar-track">
                  <div
                    className="hbar-fill"
                    style={{ width: `${Math.min(100, r.pct * 1.5)}%`, background: r.color }}
                  />
                </div>
                <span className="hbar-val">{r.pct}%</span>
              </div>
            ))}
          </div>
        </div>

      </div>

      {/* =========================================================================
          ROW 3: RECENT TRADES | KEY METRICS
          ========================================================================= */}
      <div className="modern-charts-grid-row3">
        
        {/* 1. Recent Trades Table */}
        <div className="modern-panel recent-trades-panel">
          <div className="panel-top-bar">
            <div>
              <h3>Recent Trades</h3>
              <p className="panel-sub">Execution journal records</p>
            </div>
            <button
              type="button"
              className="panel-view-all"
              onClick={() => {
                if (onNavigateTab) {
                  onNavigateTab('database');
                } else {
                  setIsFullScreenOpen(true);
                }
              }}
              title="Open all trades in database ledger"
            >
              View All →
            </button>
          </div>

          <div className="modern-table-wrap">
            {recentTradesList.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '30px 10px', color: 'var(--text-muted)' }}>
                <p style={{ fontSize: '0.82rem', marginBottom: '10px' }}>No recorded trades found in ledger.</p>
                {onOpenAddTrade && (
                  <button type="button" className="btn-primary" onClick={onOpenAddTrade} style={{ fontSize: '0.75rem', padding: '6px 12px' }}>
                    <Plus size={14} /> Add First Trade
                  </button>
                )}
              </div>
            ) : (
              <table className="modern-table">
                <thead>
                  <tr>
                    <th style={{ width: '52px', textAlign: 'center' }}>Chart</th>
                    <th>Date</th>
                    <th>Asset</th>
                    <th>Type</th>
                    <th>Entry</th>
                    <th>Exit</th>
                    <th>Pips</th>
                    <th>P&L ({symbol})</th>
                    <th>R:R</th>
                  </tr>
                </thead>
                <tbody>
                  {recentTradesList.map((t, i) => (
                    <tr key={i}>
                      <td className="cell-chart" style={{ width: '52px', padding: '6px 8px', textAlign: 'center' }}>
                        {(() => {
                          const tImgs = getTradeImages(t);
                          return tImgs.length > 0 ? (
                            <div
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveDashboardChartTrade(t);
                                setActiveDashboardChartImageIndex(0);
                              }}
                              title={`Click to view ${tImgs.length} chart${tImgs.length > 1 ? 's' : ''}`}
                              style={{
                                width: '44px',
                                height: '30px',
                                borderRadius: '6px',
                                overflow: 'hidden',
                                border: '1px solid rgba(0, 210, 255, 0.45)',
                                background: '#04080e',
                                cursor: 'pointer',
                                display: 'inline-block',
                                position: 'relative',
                                boxShadow: '0 2px 6px rgba(0,0,0,0.4)',
                                transition: 'transform 0.15s ease'
                              }}
                              onMouseEnter={(e) => e.currentTarget.style.transform = 'scale(1.15)'}
                              onMouseLeave={(e) => e.currentTarget.style.transform = 'scale(1)'}
                            >
                              <img
                                src={tImgs[0]}
                                alt="Chart"
                                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                              />
                              {tImgs.length > 1 && (
                                <span className="table-chart-count-badge">
                                  {tImgs.length}
                                </span>
                              )}
                            </div>
                          ) : (
                            <div
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveDashboardChartTrade(t);
                                setActiveDashboardChartImageIndex(0);
                              }}
                              title="Add chart image (up to 3)"
                              style={{
                                width: '44px',
                                height: '30px',
                                borderRadius: '6px',
                                border: '1px dashed rgba(0, 210, 255, 0.45)',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '2px',
                                color: 'var(--accent-cyan)',
                                cursor: 'pointer',
                                background: 'rgba(0, 210, 255, 0.05)',
                                transition: 'all 0.15s ease'
                              }}
                              onMouseEnter={(e) => {
                                e.currentTarget.style.borderColor = 'var(--accent-cyan)';
                                e.currentTarget.style.background = 'rgba(0, 210, 255, 0.15)';
                                e.currentTarget.style.transform = 'scale(1.08)';
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.borderColor = 'rgba(0, 210, 255, 0.45)';
                                e.currentTarget.style.background = 'rgba(0, 210, 255, 0.05)';
                                e.currentTarget.style.transform = 'scale(1)';
                              }}
                            >
                              <Camera size={13} />
                              <Plus size={10} strokeWidth={3} />
                            </div>
                          );
                        })()}
                      </td>
                      <td className="cell-date">{t.date}</td>
                      <td className="cell-asset">
                        <span>{t.asset}</span>
                      </td>
                      <td>
                        <span className={`cell-type-badge ${String(t?.type || 'buy').toLowerCase()}`}>
                          {t.type}
                        </span>
                      </td>
                      <td className="cell-price">{t.entry}</td>
                      <td className="cell-price">{t.exit}</td>
                      <td className={`cell-pips ${t.isWin ? 'profit' : t.isLoss ? 'loss' : ''}`}>
                        {t.pips}
                      </td>
                      <td className={`cell-pnl ${t.isWin ? 'profit' : t.isLoss ? 'loss' : 'be'}`}>
                        {t.pnlUSD}
                      </td>
                      <td className="cell-rr">{t.rr}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* 2. Key Metrics Card (Dynamic with P&L $ and Pips) */}
        <div className="modern-panel key-metrics-panel">
          <div className="panel-top-bar">
            <h3>Key Metrics</h3>
          </div>

          <div className="metrics-list-stack">
            {/* Avg Win */}
            <div className="metric-row-box">
              <div className="metric-row-left">
                <div className="metric-icon-wrap blue">
                  <Award size={18} />
                </div>
                <span className="metric-title">Avg Win</span>
              </div>
              <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '2px' }}>
                <span className="metric-num profit" style={{ fontSize: '0.98rem', fontWeight: '800' }}>{keyMetrics.avgWinUSD}</span>
                <span style={{ fontSize: '0.72rem', color: '#94a3b8', fontWeight: '700', fontFamily: 'var(--font-mono)' }}>{keyMetrics.avgWin}</span>
              </div>
            </div>

            {/* Avg Loss */}
            <div className="metric-row-box">
              <div className="metric-row-left">
                <div className="metric-icon-wrap purple">
                  <ArrowDownRight size={18} />
                </div>
                <span className="metric-title">Avg Loss</span>
              </div>
              <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '2px' }}>
                <span className="metric-num loss" style={{ fontSize: '0.98rem', fontWeight: '800' }}>{keyMetrics.avgLossUSD}</span>
                <span style={{ fontSize: '0.72rem', color: '#94a3b8', fontWeight: '700', fontFamily: 'var(--font-mono)' }}>{keyMetrics.avgLoss}</span>
              </div>
            </div>

            {/* Largest Win */}
            <div className="metric-row-box">
              <div className="metric-row-left">
                <div className="metric-icon-wrap teal">
                  <TrendingUp size={18} />
                </div>
                <span className="metric-title">Largest Win</span>
              </div>
              <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '2px' }}>
                <span className="metric-num teal" style={{ fontSize: '0.98rem', fontWeight: '800' }}>{keyMetrics.largestWinUSD}</span>
                <span style={{ fontSize: '0.72rem', color: '#94a3b8', fontWeight: '700', fontFamily: 'var(--font-mono)' }}>{keyMetrics.largestWin}</span>
              </div>
            </div>

            {/* Largest Loss */}
            <div className="metric-row-box">
              <div className="metric-row-left">
                <div className="metric-icon-wrap red">
                  <XCircle size={18} />
                </div>
                <span className="metric-title">Largest Loss</span>
              </div>
              <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '2px' }}>
                <span className="metric-num loss" style={{ fontSize: '0.98rem', fontWeight: '800' }}>{keyMetrics.largestLossUSD}</span>
                <span style={{ fontSize: '0.72rem', color: '#94a3b8', fontWeight: '700', fontFamily: 'var(--font-mono)' }}>{keyMetrics.largestLoss}</span>
              </div>
            </div>
          </div>
        </div>

      </div>

      {/* =========================================================================
          ROW 4: DAILY PROFIT DAY-BY-DAY DISTRIBUTION (FULL ROW WIDTH)
          ========================================================================= */}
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
                  onChange={e => setSelectedMonth(e.target.value)}
                >
                  {availableMonths.map(m => (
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

          {/* Calendar Heatmap Grid */}
          <div className="calendar-heatmap-container">
            <div className="calendar-weekdays-header">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(w => (
                <span key={w} className={`weekday-col-title ${w === 'Sat' || w === 'Sun' ? 'weekend' : ''}`}>{w}</span>
              ))}
            </div>

            <div className="calendar-days-grid">
              {calendarDays.map((c) => (
                <div
                  key={c.id || `${c.isOtherMonth ? 'other' : 'cur'}-${c.day}`}
                  className={`calendar-day-cell ${c.status}`}
                  title={c.isOtherMonth ? `${c.dateKey}: Outside active month` : `${selectedMonth} ${c.day}: ${c.profitText ? c.profitText + ' Take Profit • ' : ''}${c.pips} Pips (${c.tradesCount} trade${c.tradesCount !== 1 ? 's' : ''})`}
                >
                  <span className="day-number">{c.day}</span>
                  {c.profitText && (
                    <span className="day-profit-text">{c.profitText}</span>
                  )}
                </div>
              ))}
            </div>

            <div className="calendar-day-summary" aria-label="Monthly trading days breakdown">
              <span className="day-sum-pill win">{calendarMonthSummary.winDays} Win Days</span>
              <span className="day-sum-pill loss">{calendarMonthSummary.lossDays} Loss Days</span>
              <span className="day-sum-pill be">{calendarMonthSummary.beDays} BE Days</span>
              <span className="day-sum-pill wr">Day WR {calendarMonthSummary.dayWinRate}%</span>
            </div>
          </div>
        </div>
      </div>

      {/* Full-Screen Trades Ledger Modal with Cross Button */}
      {isFullScreenOpen && (
        <div
          className="fullscreen-trades-overlay"
          onClick={() => setIsFullScreenOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="fullscreen-trades-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="fullscreen-modal-header">
              <div className="fullscreen-header-left">
                <div className="fullscreen-badge">
                  <Layers size={13} />
                  <span>FULL SCREEN AUDIT LEDGER</span>
                </div>
                <h2>All Executed Trades</h2>
                <p>Complete verified ledger with search, filtering, and deep trade breakdown</p>
              </div>

              <div className="fullscreen-header-right">
                <button
                  type="button"
                  className="fullscreen-cross-close"
                  onClick={() => setIsFullScreenOpen(false)}
                  aria-label="Close full screen view"
                  title="Close (Esc)"
                >
                  <X size={22} />
                </button>
              </div>
            </div>

            <div className="fullscreen-modal-body">
              <TradesTableView
                initialTrades={allTrades}
                onTradeDeleted={onTradeUpdated}
                onTradeUpdated={onTradeUpdated}
                onClose={() => setIsFullScreenOpen(false)}
                isFullScreen={true}
                title="Complete Institutional Trade Journal"
              />
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          DEDICATED CHART MODAL - SHOWS ONLY CHART (NO OTHER TRADE DATA)
          OR CLEAN "ADD CHART" INTERFACE IF NO IMAGE IS ATTACHED
          ========================================================================= */}
      {activeDashboardChartTrade && (() => {
        const chartImages = getTradeImages(activeDashboardChartTrade);
        const hasImages = chartImages.length > 0;
        const currentImg = chartImages[activeDashboardChartImageIndex] || chartImages[0];

        return (
          <div
            className="modal-overlay"
            style={{
              zIndex: 125000,
              background: 'rgba(2, 6, 12, 0.92)',
              backdropFilter: 'blur(10px)',
              padding: 'clamp(8px, 1.5vh, 16px)',
              overflowY: 'auto',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxSizing: 'border-box'
            }}
            onClick={() => {
              setActiveDashboardChartTrade(null);
              setDashboardChartZoomScale(1);
            }}
          >
            <div
              className="chart-preview-modal-card"
              onClick={e => e.stopPropagation()}
              style={{
                maxWidth: hasImages ? 'min(96vw, 1440px)' : '520px',
                width: '100%',
                maxHeight: '92vh',
                position: 'relative',
                background: '#060c15',
                padding: hasImages ? '12px 16px' : '20px 22px',
                borderRadius: '14px',
                border: '1px solid var(--border-bright)',
                boxShadow: '0 30px 80px rgba(0, 0, 0, 0.95)',
                display: 'flex',
                flexDirection: 'column',
                boxSizing: 'border-box',
                margin: 'auto'
              }}
            >
              {/* Hidden file input for dashboard chart */}
              <input
                type="file"
                ref={dashboardChartFileInputRef}
                accept="image/*"
                multiple
                style={{ display: 'none' }}
                onChange={(e) => {
                  if (e.target.files?.length) {
                    handleSaveDashboardChart(activeDashboardChartTrade, Array.from(e.target.files));
                  }
                }}
              />

              {hasImages ? (
                /* SHOW MULTI-IMAGE CHART VIEWPORT WITH TABS & ZERO CLUTTER */
                <>
                  {/* Top Control Bar with Image Switcher & Actions */}
                  <div
                    style={{
                      flex: '0 0 auto',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '8px',
                      marginBottom: '8px',
                      flexWrap: 'wrap',
                      minHeight: '34px'
                    }}
                  >
                    {/* Left: Multi-Image Tabs & Add Slot */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', background: 'rgba(255,255,255,0.06)', borderRadius: '8px', padding: '3px', gap: '3px' }}>
                        {chartImages.map((img, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              setActiveDashboardChartImageIndex(idx);
                              setDashboardChartZoomScale(1);
                            }}
                            style={{
                              background: activeDashboardChartImageIndex === idx ? 'var(--accent-cyan)' : 'transparent',
                              color: activeDashboardChartImageIndex === idx ? '#000' : 'var(--text-secondary)',
                              fontWeight: activeDashboardChartImageIndex === idx ? '800' : '500',
                              border: 'none',
                              borderRadius: '6px',
                              padding: '4px 10px',
                              fontSize: '0.78rem',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '5px',
                              transition: 'all 0.15s ease'
                            }}
                          >
                            <Camera size={13} />
                            Chart {idx + 1}
                          </button>
                        ))}
                      </div>

                      {chartImages.length < 3 && (
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => dashboardChartFileInputRef.current?.click()}
                          disabled={uploadingDashboardChart}
                          style={{ fontSize: '0.74rem', padding: '4px 8px', display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--profit)' }}
                          title="Add up to 3 chart images to this recorded trade"
                        >
                          <Plus size={13} /> Add Chart ({chartImages.length}/3)
                        </button>
                      )}
                    </div>

                    {/* Right: Actions + Interactive Zoom Controls */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      {/* Zoom Controls Pill */}
                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          background: 'rgba(255, 255, 255, 0.05)',
                          border: '1px solid var(--border-subtle)',
                          borderRadius: '6px',
                          padding: '2px 4px',
                          gap: '2px'
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => setDashboardChartZoomScale(prev => Math.max(0.6, +(prev - 0.2).toFixed(1)))}
                          disabled={dashboardChartZoomScale <= 0.6}
                          title="Zoom Out (-)"
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: dashboardChartZoomScale <= 0.6 ? 'var(--text-dim)' : 'var(--text-secondary)',
                            cursor: dashboardChartZoomScale <= 0.6 ? 'not-allowed' : 'pointer',
                            padding: '3px 5px',
                            borderRadius: '4px',
                            display: 'flex',
                            alignItems: 'center'
                          }}
                        >
                          <ZoomOut size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDashboardChartZoomScale(1)}
                          title="Reset to Fit (100%)"
                          style={{
                            background: dashboardChartZoomScale === 1 ? 'transparent' : 'var(--accent-cyan-soft)',
                            border: 'none',
                            color: dashboardChartZoomScale === 1 ? 'var(--text-muted)' : 'var(--accent-cyan)',
                            fontWeight: '700',
                            fontSize: '0.72rem',
                            cursor: 'pointer',
                            padding: '2px 6px',
                            borderRadius: '4px'
                          }}
                        >
                          {Math.round(dashboardChartZoomScale * 100)}%
                        </button>
                        <button
                          type="button"
                          onClick={() => setDashboardChartZoomScale(prev => Math.min(3, +(prev + 0.2).toFixed(1)))}
                          disabled={dashboardChartZoomScale >= 3}
                          title="Zoom In (+)"
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: dashboardChartZoomScale >= 3 ? 'var(--text-dim)' : 'var(--text-secondary)',
                            cursor: dashboardChartZoomScale >= 3 ? 'not-allowed' : 'pointer',
                            padding: '3px 5px',
                            borderRadius: '4px',
                            display: 'flex',
                            alignItems: 'center'
                          }}
                        >
                          <ZoomIn size={13} />
                        </button>
                      </div>

                      <a
                        href={currentImg}
                        download={`trade-chart-${Date.now()}-${activeDashboardChartImageIndex + 1}.png`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-ghost"
                        title="Download Chart Screenshot"
                        style={{ fontSize: '0.75rem', padding: '5px 10px', display: 'flex', alignItems: 'center', gap: '4px', textDecoration: 'none' }}
                      >
                        <Download size={13} /> Download
                      </a>
                      <button
                        type="button"
                        className="btn-ghost"
                        onClick={() => handleRemoveDashboardChart(activeDashboardChartImageIndex)}
                        disabled={uploadingDashboardChart}
                        title={`Remove Chart ${activeDashboardChartImageIndex + 1}`}
                        style={{ fontSize: '0.75rem', padding: '5px 10px', color: 'var(--loss)', display: 'flex', alignItems: 'center', gap: '4px' }}
                      >
                        <Trash2 size={13} /> Remove
                      </button>
                      <button
                        type="button"
                        className="btn-close"
                        onClick={() => {
                          setActiveDashboardChartTrade(null);
                          setDashboardChartZoomScale(1);
                        }}
                        title="Close"
                        style={{ marginLeft: '2px' }}
                      >
                        <X size={18} />
                      </button>
                    </div>
                  </div>

                  {/* Pure Chart Viewport */}
                  <div
                    className="chart-preview-viewport"
                    style={{
                      flex: '1 1 auto',
                      position: 'relative',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: dashboardChartZoomScale > 1 ? 'auto' : 'hidden',
                      background: '#020509',
                      borderRadius: '10px',
                      border: '1px solid var(--border-subtle)',
                      padding: '6px',
                      boxSizing: 'border-box',
                      maxHeight: chartImages.length > 1 ? 'calc(92vh - 120px)' : 'calc(92vh - 75px)',
                      minHeight: '200px'
                    }}
                  >
                    <img
                      src={currentImg}
                      alt={`Trade Chart ${activeDashboardChartImageIndex + 1}`}
                      crossOrigin="anonymous"
                      style={{
                        maxWidth: dashboardChartZoomScale > 1 ? 'none' : '100%',
                        maxHeight: dashboardChartZoomScale > 1 ? 'none' : (chartImages.length > 1 ? 'calc(92vh - 130px)' : 'calc(92vh - 85px)'),
                        width: dashboardChartZoomScale > 1 ? `${dashboardChartZoomScale * 100}%` : 'auto',
                        height: 'auto',
                        objectFit: 'contain',
                        borderRadius: '6px',
                        display: 'block',
                        margin: 'auto',
                        transition: 'width 0.15s ease'
                      }}
                    />

                    {/* Prev / Next Chevrons for multi-chart */}
                    {chartImages.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveDashboardChartImageIndex(prev => (prev === 0 ? chartImages.length - 1 : prev - 1));
                            setDashboardChartZoomScale(1);
                          }}
                          style={{
                            position: 'absolute',
                            left: '12px',
                            top: '50%',
                            transform: 'translateY(-50%)',
                            width: '36px',
                            height: '36px',
                            borderRadius: '50%',
                            background: 'rgba(0, 0, 0, 0.7)',
                            border: '1px solid var(--border-bright)',
                            color: '#fff',
                            display: 'grid',
                            placeItems: 'center',
                            cursor: 'pointer',
                            zIndex: 10
                          }}
                          title="Previous Chart (or ArrowLeft)"
                        >
                          <ChevronLeft size={20} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveDashboardChartImageIndex(prev => (prev === chartImages.length - 1 ? 0 : prev + 1));
                            setDashboardChartZoomScale(1);
                          }}
                          style={{
                            position: 'absolute',
                            right: '12px',
                            top: '50%',
                            transform: 'translateY(-50%)',
                            width: '36px',
                            height: '36px',
                            borderRadius: '50%',
                            background: 'rgba(0, 0, 0, 0.7)',
                            border: '1px solid var(--border-bright)',
                            color: '#fff',
                            display: 'grid',
                            placeItems: 'center',
                            cursor: 'pointer',
                            zIndex: 10
                          }}
                          title="Next Chart (or ArrowRight)"
                        >
                          <ChevronRight size={20} />
                        </button>
                      </>
                    )}
                  </div>

                  {/* Bottom Thumbnail Bar & Multi-Image Status */}
                  <div
                    style={{
                      flex: '0 0 auto',
                      marginTop: '8px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      flexWrap: 'wrap',
                      minHeight: '36px'
                    }}
                  >
                    {chartImages.length > 1 ? (
                      <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                        {chartImages.map((img, idx) => (
                          <div
                            key={idx}
                            onClick={() => {
                              setActiveDashboardChartImageIndex(idx);
                              setDashboardChartZoomScale(1);
                            }}
                            style={{
                              width: '52px',
                              height: '34px',
                              borderRadius: '6px',
                              overflow: 'hidden',
                              border: activeDashboardChartImageIndex === idx ? '2px solid var(--accent-cyan)' : '1px solid var(--border-subtle)',
                              cursor: 'pointer',
                              opacity: activeDashboardChartImageIndex === idx ? 1 : 0.6,
                              transition: 'all 0.15s ease'
                            }}
                          >
                            <img src={img} alt={`Thumb ${idx + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                          </div>
                        ))}
                      </div>
                    ) : <div />}

                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span>Paste screenshot with <kbd style={{ background: 'rgba(255,255,255,0.1)', padding: '2px 5px', borderRadius: '4px' }}>Ctrl+V</kbd> to add</span>
                      {chartImages.length < 3 && <span>• Up to {3 - chartImages.length} more allowed</span>}
                    </div>
                  </div>
                </>
              ) : (
                /* SHOW CLEAN ADD CHART INTERFACE (NO OTHER TRADE DATA) */
                <>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: '16px',
                      paddingBottom: '10px',
                      borderBottom: '1px solid var(--border-subtle)'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <div
                        style={{
                          width: '32px',
                          height: '32px',
                          borderRadius: '8px',
                          background: 'rgba(0, 210, 255, 0.12)',
                          color: 'var(--accent-cyan)',
                          display: 'grid',
                          placeItems: 'center'
                        }}
                      >
                        <Camera size={16} />
                      </div>
                      <h4 style={{ margin: 0, fontSize: '1rem', color: 'var(--text-primary)', fontWeight: '700' }}>
                        Add Chart Image (Up to 3)
                      </h4>
                    </div>
                    <button
                      type="button"
                      className="btn-close"
                      onClick={() => setActiveDashboardChartTrade(null)}
                    >
                      <X size={18} />
                    </button>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                    {/* Drag & Drop Upload Zone */}
                    <div
                      onDragOver={(e) => { e.preventDefault(); setIsDashboardChartDragging(true); }}
                      onDragLeave={(e) => { e.preventDefault(); setIsDashboardChartDragging(false); }}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDashboardChartDragging(false);
                        const files = Array.from(e.dataTransfer.files || []);
                        if (files.length) handleSaveDashboardChart(activeDashboardChartTrade, files);
                      }}
                      onClick={() => dashboardChartFileInputRef.current?.click()}
                      style={{
                        border: `2px dashed ${isDashboardChartDragging ? 'var(--accent-cyan)' : 'rgba(0, 210, 255, 0.45)'}`,
                        background: isDashboardChartDragging ? 'rgba(0, 210, 255, 0.12)' : 'var(--bg-glass)',
                        borderRadius: '12px',
                        padding: '36px 20px',
                        textAlign: 'center',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      <div
                        style={{
                          width: '52px',
                          height: '52px',
                          borderRadius: '50%',
                          background: 'rgba(0, 210, 255, 0.12)',
                          color: 'var(--accent-cyan)',
                          display: 'grid',
                          placeItems: 'center',
                          margin: '0 auto 12px'
                        }}
                      >
                        <UploadCloud size={26} />
                      </div>
                      <strong style={{ display: 'block', fontSize: '1rem', color: 'var(--text-primary)', marginBottom: '6px' }}>
                        {uploadingDashboardChart ? 'Uploading chart screenshots...' : 'Click to Upload or Drag & Drop Charts'}
                      </strong>
                      <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        Select up to 3 charts • Or press <kbd style={{ background: 'rgba(255,255,255,0.1)', padding: '2px 5px', borderRadius: '4px', fontFamily: 'var(--font-mono)' }}>Ctrl+V</kbd> to paste
                      </p>
                    </div>

                    {/* Direct Image URL Option */}
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <input
                        type="url"
                        placeholder="Or paste chart image URL (TradingView, Imgur link)..."
                        value={dashboardChartUrlInput}
                        onChange={e => setDashboardChartUrlInput(e.target.value)}
                        style={{ flex: 1, fontSize: '0.84rem' }}
                      />
                      <button
                        type="button"
                        className="btn-primary"
                        disabled={!dashboardChartUrlInput.trim() || uploadingDashboardChart}
                        onClick={() => {
                          if (dashboardChartUrlInput.trim()) {
                            handleSaveDashboardChart(activeDashboardChartTrade, dashboardChartUrlInput.trim());
                            setDashboardChartUrlInput('');
                          }
                        }}
                        style={{ padding: '0 16px', fontSize: '0.82rem', whiteSpace: 'nowrap' }}
                      >
                        Attach URL
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        );
      })()}

    </div>
  );
};
