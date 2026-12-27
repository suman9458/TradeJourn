import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  TrendingUp,
  TrendingDown,
  ArrowUpRight,
  ArrowDownRight,
  Activity,
  Layers,
  Sparkles,
  Calendar,
  CheckCircle2,
  XCircle,
  HelpCircle,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import { createSmoothPathD, createSmoothAreaPathD } from '../utils/smoothPath';
import { useCurrency } from '../context/CurrencyContext';
import { useAuth } from '../context/AuthContext';
import { readStoredOption, writeStoredOption } from '../utils/tradeClassification';
import { useCountUp } from '../utils/countUp';

const VALID_EQUITY_TIMEFRAMES = ['1D', '7D', '30D', '90D', 'ALL'];
const CHART_WIDTH = 880;
const CHART_HEIGHT = 340;
const CHART_PADDING_X = 68;
const CHART_PADDING_Y = 38;
const CHART_GRAPH_WIDTH = CHART_WIDTH - CHART_PADDING_X * 2;
const CHART_GRAPH_HEIGHT = CHART_HEIGHT - CHART_PADDING_Y * 2;
const CURVE_STROKE_WIDTH = 1.15;
const getPointRadius = (isHovered, isBaseline, isLast, totalCount) => {
  if (isHovered) return 4;
  if (isLast) return 2.5;
  if (isBaseline) return 1.8;
  return totalCount > 60 ? 1.45 : 2.1;
};

const WavePulseMarker = ({ cx, cy, color = 'var(--accent-cyan)' }) => (
  <g style={{ pointerEvents: 'none' }}>
    <circle cx={cx} cy={cy} r="3.2" fill={color} fillOpacity="0.24" stroke={color} strokeWidth="1.05">
      <animate
        attributeName="r"
        values="3.2;13.5"
        dur="1.9s"
        repeatCount="indefinite"
        calcMode="spline"
        keySplines="0.16 1 0.3 1"
      />
      <animate
        attributeName="opacity"
        values="0.8;0"
        dur="1.9s"
        repeatCount="indefinite"
        calcMode="spline"
        keySplines="0.16 1 0.3 1"
      />
    </circle>
    <circle cx={cx} cy={cy} r="3.2" fill={color} fillOpacity="0.18" stroke={color} strokeWidth="1.05">
      <animate
        attributeName="r"
        values="3.2;13.5"
        dur="1.9s"
        begin="0.95s"
        repeatCount="indefinite"
        calcMode="spline"
        keySplines="0.16 1 0.3 1"
      />
      <animate
        attributeName="opacity"
        values="0.72;0"
        dur="1.9s"
        begin="0.95s"
        repeatCount="indefinite"
        calcMode="spline"
        keySplines="0.16 1 0.3 1"
      />
    </circle>
  </g>
);

const getSpacedDateLabelIndices = (points, getX) => {
  const n = points.length;
  if (n === 0) return [];
  if (n === 1) return [0];

  const minGapX = 62;
  const indices = [0];
  let lastX = getX(0);

  for (let i = 1; i < n - 1; i++) {
    const cx = getX(i);
    if (cx - lastX >= minGapX) {
      indices.push(i);
      lastX = cx;
    }
  }

  const endX = getX(n - 1);
  if (indices.length > 1 && endX - lastX < minGapX) {
    indices.pop();
  }
  indices.push(n - 1);
  return indices;
};

const formatUSDMetric = (num, forceSign = true, symbol = '$') => {
  if (num === null || num === undefined || isNaN(num)) return `${symbol}0`;
  const n = Number(num);
  const sign = forceSign ? (n > 0 ? '+' : n < 0 ? '-' : '') : (n < 0 ? '-' : '');
  const abs = Math.abs(n);
  if (abs >= 1000000) {
    return `${sign}${symbol}${(abs / 1000000).toFixed(2).replace(/\.00$/, '')}M`;
  }
  if (abs >= 10000) {
    return `${sign}${symbol}${(abs / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  return `${sign}${symbol}${Math.round(abs).toLocaleString('en-US')}`;
};

const getPointTakeProfitUSD = (p) => {
  if (!p) return 0;

  let rawTp = (p.takeProfit !== undefined && p.takeProfit !== null && p.takeProfit !== '')
    ? p.takeProfit
    : (p.takeProfitUSD !== undefined && p.takeProfitUSD !== null && p.takeProfitUSD !== '' ? p.takeProfitUSD : null);

  if (rawTp === null || Number(rawTp) === 0) {
    try {
      const overrides = JSON.parse(localStorage.getItem('tradejourn_tp_overrides') || '{}');
      if (p._id && overrides[p._id] !== undefined) {
        rawTp = overrides[p._id];
      } else if (p.tradeName && p.date) {
        const sig = `${p.tradeName}_${p.date}_${p.time || '00:00'}`;
        if (overrides[sig] !== undefined) {
          rawTp = overrides[sig];
        }
      } else if (p.date) {
        const dateKey = `${p.date}_${p.time || '00:00'}`;
        if (overrides[dateKey] !== undefined) {
          rawTp = overrides[dateKey];
        }
      }
    } catch (e) { }
  }

  if (rawTp !== null && rawTp !== undefined && rawTp !== '') {
    const tp = Number(rawTp);
    if (!isNaN(tp) && tp !== 0) {
      if (p.result === 'WIN') return Math.abs(tp);
      if (p.result === 'LOSS') return tp < 0 ? tp : -tp;
      if (p.result === 'BE') return 0;
      return tp;
    }
  }

  const pips = Number(p.pips || 0);
  if (pips !== 0) {
    if (p.result === 'LOSS' && pips > 0) return -pips;
    if (p.result === 'WIN' && pips < 0) return Math.abs(pips);
    if (p.result === 'BE') return 0;
    return pips;
  }

  const rResult = Number(p.rResult !== undefined ? p.rResult : (p.result === 'WIN' ? (p.rr || 1.5) : p.result === 'LOSS' ? -1 : 0));
  return Math.round(rResult * 100);
};

export const EquityChart = ({ curve = [] }) => {
  const { currency, symbol, convert } = useCurrency();
  const { user } = useAuth();
  const tfScope = user?._id || user?.id || user?.userId || 'session';
  const pipsTfStorageKey = `tradejourn_equity_pips_tf_${tfScope}`;
  const profitTfStorageKey = `tradejourn_equity_profit_tf_${tfScope}`;
  const smoothStorageKey = `tradejourn_equity_smooth_${tfScope}`;

  const [hoveredPipsPoint, setHoveredPipsPoint] = useState(null);
  const [hoveredProfitPoint, setHoveredProfitPoint] = useState(null);
  const [pipsTimeframe, setPipsTimeframe] = useState(() => (
    readStoredOption(pipsTfStorageKey, VALID_EQUITY_TIMEFRAMES, 'ALL')
  ));
  const [profitTimeframe, setProfitTimeframe] = useState(() => (
    readStoredOption(profitTfStorageKey, VALID_EQUITY_TIMEFRAMES, 'ALL')
  ));
  const [isSmooth, setIsSmooth] = useState(() => (
    readStoredOption(smoothStorageKey, ['true', 'false'], 'true') !== 'false'
  ));

  const handleSelectPipsTimeframe = (tfId) => {
    setPipsTimeframe(tfId);
    writeStoredOption(pipsTfStorageKey, tfId);
  };

  const handleSelectProfitTimeframe = (tfId) => {
    setProfitTimeframe(tfId);
    writeStoredOption(profitTfStorageKey, tfId);
  };

  const handleToggleSmooth = () => {
    setIsSmooth((prev) => {
      const next = !prev;
      writeStoredOption(smoothStorageKey, next ? 'true' : 'false');
      return next;
    });
  };

  // Mouse / Touch Dragging State for Panning
  const [isPipsDragging, setIsPipsDragging] = useState(false);
  const pipsDragRef = useRef(null);

  const [isProfitDragging, setIsProfitDragging] = useState(false);
  const profitDragRef = useRef(null);

  // SVG Refs for Non-Passive Wheel Event Listeners (stops page scroll during chart wheel zoom)
  const pipsSvgRef = useRef(null);
  const profitSvgRef = useRef(null);

  // Zoom range indices states
  const [pipsZoom, setPipsZoom] = useState({ start: 0, end: 0 });
  const [profitZoom, setProfitZoom] = useState({ start: 0, end: 0 });

  // Helper to parse trade timestamps consistently
  const getTradeTimestamp = (p) => {
    if (!p?.date) return 0;
    try {
      const timePart = p.time && /^\d{1,2}:\d{2}/.test(p.time) ? p.time : '12:00';
      const parsed = new Date(`${p.date}T${timePart}:00`).getTime();
      if (!isNaN(parsed) && parsed > 0) return parsed;
      const fallback = new Date(p.date).getTime();
      return !isNaN(fallback) && fallback > 0 ? fallback : 0;
    } catch {
      return 0;
    }
  };

  // Dynamic timeframes based on real-time current date
  const dynamicTimeframes = useMemo(() => {
    if (!curve || curve.length === 0) {
      return [{ id: 'ALL', label: 'ALL', count: 0, disabled: false }];
    }

    const now = Date.now();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const startOfTodayTs = startOfToday.getTime();

    const timestamps = curve.map(getTradeTimestamp).filter(t => t > 0);
    const countAll = timestamps.length;

    const count1D = timestamps.filter(t => t >= startOfTodayTs).length;
    const count7D = timestamps.filter(t => t >= now - 7 * 86400000).length;
    const count30D = timestamps.filter(t => t >= now - 30 * 86400000).length;
    const count90D = timestamps.filter(t => t >= now - 90 * 86400000).length;

    return [
      { id: '1D', label: '1D', count: count1D, disabled: false },
      { id: '7D', label: '7D', count: count7D, disabled: false },
      { id: '30D', label: '30D', count: count30D, disabled: false },
      { id: '90D', label: '90D', count: count90D, disabled: false },
      { id: 'ALL', label: 'ALL', count: countAll, disabled: false }
    ];
  }, [curve]);

  // Process data for a given timeframe
  const processCurveForTimeframe = (rawCurve, tf) => {
    if (!rawCurve.length) return [];

    let filtered = [...rawCurve];

    if (tf !== 'ALL') {
      const now = Date.now();
      const startOfToday = new Date();
      startOfToday.setHours(0, 0, 0, 0);
      const startOfTodayTs = startOfToday.getTime();

      let cutoff = 0;
      if (tf === '1D') cutoff = startOfTodayTs;
      else if (tf === '7D') cutoff = now - 7 * 86400000;
      else if (tf === '30D') cutoff = now - 30 * 86400000;
      else if (tf === '90D') cutoff = now - 90 * 86400000;

      filtered = rawCurve.filter(p => getTradeTimestamp(p) >= cutoff);
    }

    if (filtered.length === 0) return [];

    let runningPips = 0;
    let runningProfit = 0;

    return filtered.map((p, idx) => {
      let rawPips = Number(p.pips !== undefined && p.pips !== null ? p.pips : 0);
      if (isNaN(rawPips)) rawPips = 0;
      if (p.result === 'LOSS' && rawPips > 0) rawPips = -rawPips;
      else if (p.result === 'WIN' && rawPips < 0) rawPips = Math.abs(rawPips);
      else if (p.result === 'BE') rawPips = 0;

      const rawProfitUSD = getPointTakeProfitUSD(p);
      const rawProfit = convert(rawProfitUSD);

      runningPips += rawPips;
      runningProfit += rawProfit;

      return {
        ...p,
        tradeIndex: idx + 1,
        pips: Number(rawPips.toFixed(1)),
        pipsGain: rawPips > 0 ? Number(rawPips.toFixed(1)) : 0,
        loosePips: rawPips < 0 ? Number(Math.abs(rawPips).toFixed(1)) : 0,
        cumulativePips: Number(runningPips.toFixed(1)),

        profitUSD: Math.round(rawProfit),
        profitGainUSD: rawProfit > 0 ? Math.round(rawProfit) : 0,
        looseProfitUSD: rawProfit < 0 ? Math.abs(Math.round(rawProfit)) : 0,
        cumulativeProfitUSD: Math.round(runningProfit)
      };
    });
  };

  const processedPipsData = useMemo(() => processCurveForTimeframe(curve, pipsTimeframe), [curve, pipsTimeframe]);
  const processedProfitData = useMemo(() => processCurveForTimeframe(curve, profitTimeframe), [curve, profitTimeframe, convert]);
  const pipsDrawProgress = useCountUp(processedPipsData.length > 0 ? 1 : 0, {
    duration: 2000,
    decimals: 4,
    easing: 'chart',
    resetKey: pipsTimeframe
  });
  const profitDrawProgress = useCountUp(processedProfitData.length > 0 ? 1 : 0, {
    duration: 2000,
    decimals: 4,
    easing: 'chart',
    resetKey: profitTimeframe
  });

  // Baseline data points starting at 0 Pips / $0
  const pipsDataPoints = useMemo(() => [
    {
      tradeIndex: 0,
      date: processedPipsData[0]?.date || 'Start',
      tradeName: 'Starting Balance',
      instrument: 'Baseline',
      result: 'BE',
      pips: 0,
      pipsGain: 0,
      loosePips: 0,
      cumulativePips: 0,
      profitUSD: 0,
      profitGainUSD: 0,
      looseProfitUSD: 0,
      cumulativeProfitUSD: 0
    },
    ...processedPipsData
  ], [processedPipsData]);

  const profitDataPoints = useMemo(() => [
    {
      tradeIndex: 0,
      date: processedProfitData[0]?.date || 'Start',
      tradeName: 'Starting Balance',
      instrument: 'Baseline',
      result: 'BE',
      pips: 0,
      pipsGain: 0,
      loosePips: 0,
      cumulativePips: 0,
      profitUSD: 0,
      profitGainUSD: 0,
      looseProfitUSD: 0,
      cumulativeProfitUSD: 0
    },
    ...processedProfitData
  ], [processedProfitData]);

  // Reset zoom indices when underlying dataset changes
  useEffect(() => {
    if (pipsDataPoints.length > 0) {
      setPipsZoom({ start: 0, end: pipsDataPoints.length - 1 });
    }
  }, [pipsDataPoints.length, pipsTimeframe]);

  useEffect(() => {
    if (profitDataPoints.length > 0) {
      setProfitZoom({ start: 0, end: profitDataPoints.length - 1 });
    }
  }, [profitDataPoints.length, profitTimeframe]);

  // Visible sliced data points according to zoom state
  const visiblePipsDataPoints = useMemo(() => {
    if (!pipsDataPoints.length) return [];
    const s = Math.max(0, Math.min(pipsZoom.start, pipsDataPoints.length - 1));
    const e = Math.max(s, Math.min(pipsZoom.end, pipsDataPoints.length - 1));
    return pipsDataPoints.slice(s, e + 1);
  }, [pipsDataPoints, pipsZoom]);

  const visibleProfitDataPoints = useMemo(() => {
    if (!profitDataPoints.length) return [];
    const s = Math.max(0, Math.min(profitZoom.start, profitDataPoints.length - 1));
    const e = Math.max(s, Math.min(profitZoom.end, profitDataPoints.length - 1));
    return profitDataPoints.slice(s, e + 1);
  }, [profitDataPoints, profitZoom]);

  // Pips Zoom Handlers
  const handlePipsZoomIn = useCallback(() => {
    setPipsZoom(prev => {
      const len = prev.end - prev.start + 1;
      if (len <= 4) return prev;
      const step = Math.max(1, Math.floor(len * 0.2));
      const ns = Math.min(prev.start + step, prev.end - 3);
      const ne = Math.max(prev.end - step, ns + 3);
      return { start: ns, end: ne };
    });
  }, []);

  const handlePipsZoomOut = useCallback(() => {
    setPipsZoom(prev => {
      const maxEnd = pipsDataPoints.length - 1;
      const len = prev.end - prev.start + 1;
      if (prev.start === 0 && prev.end === maxEnd) return prev;
      const step = Math.max(1, Math.floor(len * 0.25));
      const ns = Math.max(0, prev.start - step);
      const ne = Math.min(maxEnd, prev.end + step);
      return { start: ns, end: ne };
    });
  }, [pipsDataPoints.length]);

  const handlePipsResetZoom = useCallback(() => {
    setPipsZoom({ start: 0, end: pipsDataPoints.length - 1 });
  }, [pipsDataPoints.length]);

  const handlePipsPanBy = useCallback((indexDelta) => {
    setPipsZoom(prev => {
      const maxIndex = pipsDataPoints.length - 1;
      if (maxIndex <= 0) return prev;
      const winSize = prev.end - prev.start;
      if (winSize >= maxIndex) return prev;

      let newStart = prev.start + indexDelta;
      let newEnd = prev.end + indexDelta;

      if (newStart < 0) {
        newStart = 0;
        newEnd = winSize;
      }
      if (newEnd > maxIndex) {
        newEnd = maxIndex;
        newStart = Math.max(0, maxIndex - winSize);
      }

      return { start: newStart, end: newEnd };
    });
  }, [pipsDataPoints.length]);

  // Profit Zoom Handlers
  const handleProfitZoomIn = useCallback(() => {
    setProfitZoom(prev => {
      const len = prev.end - prev.start + 1;
      if (len <= 4) return prev;
      const step = Math.max(1, Math.floor(len * 0.2));
      const ns = Math.min(prev.start + step, prev.end - 3);
      const ne = Math.max(prev.end - step, ns + 3);
      return { start: ns, end: ne };
    });
  }, []);

  const handleProfitZoomOut = useCallback(() => {
    setProfitZoom(prev => {
      const maxEnd = profitDataPoints.length - 1;
      const len = prev.end - prev.start + 1;
      if (prev.start === 0 && prev.end === maxEnd) return prev;
      const step = Math.max(1, Math.floor(len * 0.25));
      const ns = Math.max(0, prev.start - step);
      const ne = Math.min(maxEnd, prev.end + step);
      return { start: ns, end: ne };
    });
  }, [profitDataPoints.length]);

  const handleProfitResetZoom = useCallback(() => {
    setProfitZoom({ start: 0, end: profitDataPoints.length - 1 });
  }, [profitDataPoints.length]);

  const handleProfitPanBy = useCallback((indexDelta) => {
    setProfitZoom(prev => {
      const maxIndex = profitDataPoints.length - 1;
      if (maxIndex <= 0) return prev;
      const winSize = prev.end - prev.start;
      if (winSize >= maxIndex) return prev;

      let newStart = prev.start + indexDelta;
      let newEnd = prev.end + indexDelta;

      if (newStart < 0) {
        newStart = 0;
        newEnd = winSize;
      }
      if (newEnd > maxIndex) {
        newEnd = maxIndex;
        newStart = Math.max(0, maxIndex - winSize);
      }

      return { start: newStart, end: newEnd };
    });
  }, [profitDataPoints.length]);

  // Interactive Drag Panning Handlers for Pips Chart
  const handlePipsPointerDown = useCallback((e) => {
    if (pipsZoom.start === 0 && pipsZoom.end === pipsDataPoints.length - 1) return;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    setIsPipsDragging(true);
    pipsDragRef.current = {
      startX: clientX,
      startZoom: { ...pipsZoom }
    };
  }, [pipsZoom, pipsDataPoints.length]);

  const handlePipsPointerMove = useCallback((e) => {
    if (!isPipsDragging || !pipsDragRef.current) {
      if (visiblePipsDataPoints.length > 1 && pipsSvgRef.current) {
        const clientX = e.touches ? e.touches[0].clientX : e.clientX;
        const rect = pipsSvgRef.current.getBoundingClientRect();
        if (rect.width > 0) {
          const svgX = ((clientX - rect.left) / rect.width) * CHART_WIDTH;
          const rel = Math.max(0, Math.min(1, (svgX - CHART_PADDING_X) / CHART_GRAPH_WIDTH));
          const idx = Math.round(rel * (visiblePipsDataPoints.length - 1));
          const pt = visiblePipsDataPoints[idx];
          if (pt && pt.tradeIndex > 0) {
            setHoveredPipsPoint(pt);
          } else {
            setHoveredPipsPoint(null);
          }
        }
      }
      return;
    }
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const dx = clientX - pipsDragRef.current.startX;

    const winSize = pipsDragRef.current.startZoom.end - pipsDragRef.current.startZoom.start;
    if (winSize <= 0) return;

    const pixelsPerTrade = CHART_GRAPH_WIDTH / winSize;
    const tradeOffset = Math.round(-dx / pixelsPerTrade);

    const maxIndex = pipsDataPoints.length - 1;
    let newStart = pipsDragRef.current.startZoom.start + tradeOffset;
    let newEnd = pipsDragRef.current.startZoom.end + tradeOffset;

    if (newStart < 0) {
      newStart = 0;
      newEnd = winSize;
    }
    if (newEnd > maxIndex) {
      newEnd = maxIndex;
      newStart = Math.max(0, maxIndex - winSize);
    }

    setPipsZoom({ start: newStart, end: newEnd });
  }, [isPipsDragging, pipsDataPoints.length, visiblePipsDataPoints]);

  const handlePipsPointerUp = useCallback(() => {
    setIsPipsDragging(false);
    pipsDragRef.current = null;
  }, []);

  // Interactive Drag Panning Handlers for Profit Chart
  const handleProfitPointerDown = useCallback((e) => {
    if (profitZoom.start === 0 && profitZoom.end === profitDataPoints.length - 1) return;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    setIsProfitDragging(true);
    profitDragRef.current = {
      startX: clientX,
      startZoom: { ...profitZoom }
    };
  }, [profitZoom, profitDataPoints.length]);

  const handleProfitPointerMove = useCallback((e) => {
    if (!isProfitDragging || !profitDragRef.current) {
      if (visibleProfitDataPoints.length > 1 && profitSvgRef.current) {
        const clientX = e.touches ? e.touches[0].clientX : e.clientX;
        const rect = profitSvgRef.current.getBoundingClientRect();
        if (rect.width > 0) {
          const svgX = ((clientX - rect.left) / rect.width) * CHART_WIDTH;
          const rel = Math.max(0, Math.min(1, (svgX - CHART_PADDING_X) / CHART_GRAPH_WIDTH));
          const idx = Math.round(rel * (visibleProfitDataPoints.length - 1));
          const pt = visibleProfitDataPoints[idx];
          if (pt && pt.tradeIndex > 0) {
            setHoveredProfitPoint(pt);
          } else {
            setHoveredProfitPoint(null);
          }
        }
      }
      return;
    }
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const dx = clientX - profitDragRef.current.startX;

    const winSize = profitDragRef.current.startZoom.end - profitDragRef.current.startZoom.start;
    if (winSize <= 0) return;

    const pixelsPerTrade = CHART_GRAPH_WIDTH / winSize;
    const tradeOffset = Math.round(-dx / pixelsPerTrade);

    const maxIndex = profitDataPoints.length - 1;
    let newStart = profitDragRef.current.startZoom.start + tradeOffset;
    let newEnd = profitDragRef.current.startZoom.end + tradeOffset;

    if (newStart < 0) {
      newStart = 0;
      newEnd = winSize;
    }
    if (newEnd > maxIndex) {
      newEnd = maxIndex;
      newStart = Math.max(0, maxIndex - winSize);
    }

    setProfitZoom({ start: newStart, end: newEnd });
  }, [isProfitDragging, profitDataPoints.length, visibleProfitDataPoints]);

  const handleProfitPointerUp = useCallback(() => {
    setIsProfitDragging(false);
    profitDragRef.current = null;
  }, []);

  // Global mouse release safety
  useEffect(() => {
    const handleGlobalRelease = () => {
      setIsPipsDragging(false);
      pipsDragRef.current = null;
      setIsProfitDragging(false);
      profitDragRef.current = null;
    };
    window.addEventListener('mouseup', handleGlobalRelease);
    window.addEventListener('touchend', handleGlobalRelease);
    return () => {
      window.removeEventListener('mouseup', handleGlobalRelease);
      window.removeEventListener('touchend', handleGlobalRelease);
    };
  }, []);

  // Wheel event listener (Zoom in/out + Pan Left/Right with Shift/Trackpad)
  useEffect(() => {
    const el = pipsSvgRef.current;
    if (!el) return;

    const onWheel = (e) => {
      e.preventDefault();
      e.stopPropagation();

      const absX = Math.abs(e.deltaX);
      const absY = Math.abs(e.deltaY);

      if (e.shiftKey || absX > absY) {
        const delta = (e.deltaX || e.deltaY) > 0 ? 1 : -1;
        handlePipsPanBy(delta);
      } else {
        if (e.deltaY < 0) {
          handlePipsZoomIn();
        } else if (e.deltaY > 0) {
          handlePipsZoomOut();
        }
      }
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [handlePipsZoomIn, handlePipsZoomOut, handlePipsPanBy]);

  useEffect(() => {
    const el = profitSvgRef.current;
    if (!el) return;

    const onWheel = (e) => {
      e.preventDefault();
      e.stopPropagation();

      const absX = Math.abs(e.deltaX);
      const absY = Math.abs(e.deltaY);

      if (e.shiftKey || absX > absY) {
        const delta = (e.deltaX || e.deltaY) > 0 ? 1 : -1;
        handleProfitPanBy(delta);
      } else {
        if (e.deltaY < 0) {
          handleProfitZoomIn();
        } else if (e.deltaY > 0) {
          handleProfitZoomOut();
        }
      }
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [handleProfitZoomIn, handleProfitZoomOut, handleProfitPanBy]);


  // 1. Pips HUD statistics
  const totalPipsGain = Number(processedPipsData.reduce((sum, p) => sum + (p.pipsGain || 0), 0).toFixed(1));
  const totalLoosePips = Number(processedPipsData.reduce((sum, p) => sum + (p.loosePips || 0), 0).toFixed(1));
  const netPips = Number((processedPipsData[processedPipsData.length - 1]?.cumulativePips ?? 0).toFixed(1));
  const isPipsProfitable = netPips >= 0;
  const validCumPipsValsFull = pipsDataPoints.map(p => Number(p.cumulativePips) || 0);
  const peakPips = Math.max(0, ...validCumPipsValsFull);

  let maxPipsDD = 0;
  let runningPeakPips = 0;
  for (const p of pipsDataPoints) {
    const val = Number(p.cumulativePips) || 0;
    if (val > runningPeakPips) runningPeakPips = val;
    const dd = runningPeakPips - val;
    if (dd > maxPipsDD) maxPipsDD = dd;
  }

  // 2. Profit USD HUD statistics
  const totalGrossProfitUSD = processedProfitData.reduce((sum, p) => sum + (p.profitGainUSD || 0), 0);
  const totalGrossLossUSD = processedProfitData.reduce((sum, p) => sum + (p.looseProfitUSD || 0), 0);
  const netProfitUSD = processedProfitData[processedProfitData.length - 1]?.cumulativeProfitUSD ?? 0;
  const isProfitUSDProfitable = netProfitUSD >= 0;
  const validCumProfitValsFull = profitDataPoints.map(p => Number(p.cumulativeProfitUSD) || 0);
  const peakProfitUSD = Math.max(0, ...validCumProfitValsFull);

  let maxProfitDD = 0;
  let runningPeakProfit = 0;
  for (const p of profitDataPoints) {
    const val = Number(p.cumulativeProfitUSD) || 0;
    if (val > runningPeakProfit) runningPeakProfit = val;
    const dd = runningPeakProfit - val;
    if (dd > maxProfitDD) maxProfitDD = dd;
  }

  // Chart Canvas Dimensions
  const width = CHART_WIDTH;
  const height = CHART_HEIGHT;
  const paddingX = CHART_PADDING_X;
  const paddingY = CHART_PADDING_Y;
  const graphWidth = CHART_GRAPH_WIDTH;
  const graphHeight = CHART_GRAPH_HEIGHT;

  // Dynamic X-Scales based on visible dataset
  const getXPips = (index) => paddingX + (index / (visiblePipsDataPoints.length - 1 || 1)) * graphWidth;
  const getXProfit = (index) => paddingX + (index / (visibleProfitDataPoints.length - 1 || 1)) * graphWidth;

  // Pips Y-Scale Math (scaled cleanly on cumulative trajectory, never pulled negative by delta bars)
  const validCumPipsVals = visiblePipsDataPoints.map(p => Number(p.cumulativePips) || 0);
  const minPipsVal = Math.min(0, ...validCumPipsVals);
  const maxPipsVal = Math.max(10, ...validCumPipsVals);
  const pipsTopPad = Math.max(8, (maxPipsVal - minPipsVal) * 0.1);
  const pipsBottomPad = minPipsVal < 0
    ? Math.max(8, (maxPipsVal - minPipsVal) * 0.1)
    : Math.max(4, (maxPipsVal - minPipsVal) * 0.06);
  const chartMinPips = minPipsVal - pipsBottomPad;
  const chartMaxPips = maxPipsVal + pipsTopPad;
  const rangePips = (chartMaxPips - chartMinPips) || 1;

  const getPipsY = (val) => {
    const safeVal = Number(val) || 0;
    return paddingY + graphHeight - ((safeVal - chartMinPips) / rangePips) * graphHeight;
  };

  const pipsZeroY = getPipsY(0);
  const pipsTopY = getPipsY(maxPipsVal);
  const pipsBotY = getPipsY(minPipsVal);
  const showPipsTopRef = maxPipsVal > 0 && Math.abs(pipsTopY - pipsZeroY) >= 20;
  const showPipsBotRef = minPipsVal < 0 && Math.abs(pipsBotY - pipsZeroY) >= 20 && (!showPipsTopRef || Math.abs(pipsBotY - pipsTopY) >= 20);
  const pipsCoordPoints = useMemo(() => {
    return visiblePipsDataPoints.map((p, i) => ({
      x: getXPips(i),
      y: getPipsY(p.cumulativePips)
    }));
  }, [visiblePipsDataPoints, getXPips, getPipsY]);

  const pipsPathD = useMemo(() => createSmoothPathD(pipsCoordPoints, isSmooth ? 0.22 : 0), [pipsCoordPoints, isSmooth]);
  const pipsAreaPathD = useMemo(() => createSmoothAreaPathD(pipsCoordPoints, pipsZeroY, isSmooth ? 0.22 : 0), [pipsCoordPoints, pipsZeroY, isSmooth]);

  // Intermediate Horizontal Grid Ticks for Pips Chart
  const pipsGridTicks = useMemo(() => {
    const count = 5;
    const step = (chartMaxPips - chartMinPips) / count;
    return Array.from({ length: count + 1 }, (_, i) => chartMinPips + i * step);
  }, [chartMinPips, chartMaxPips]);

  // Profit USD Y-Scale Math (scaled cleanly on cumulative trajectory)
  const validCumProfitVals = visibleProfitDataPoints.map(p => Number(p.cumulativeProfitUSD) || 0);
  const minProfitVal = Math.min(0, ...validCumProfitVals);
  const maxProfitVal = Math.max(100, ...validCumProfitVals);
  const profitTopPad = Math.max(25, (maxProfitVal - minProfitVal) * 0.1);
  const profitBottomPad = minProfitVal < 0
    ? Math.max(25, (maxProfitVal - minProfitVal) * 0.1)
    : Math.max(10, (maxProfitVal - minProfitVal) * 0.06);
  const chartMinProfit = minProfitVal - profitBottomPad;
  const chartMaxProfit = maxProfitVal + profitTopPad;
  const rangeProfit = (chartMaxProfit - chartMinProfit) || 1;

  const getProfitY = (val) => {
    const safeVal = Number(val) || 0;
    return paddingY + graphHeight - ((safeVal - chartMinProfit) / rangeProfit) * graphHeight;
  };

  const profitZeroY = getProfitY(0);
  const profitTopY = getProfitY(maxProfitVal);
  const profitBotY = getProfitY(minProfitVal);
  const showProfitTopRef = maxProfitVal > 0 && Math.abs(profitTopY - profitZeroY) >= 20;
  const showProfitBotRef = minProfitVal < 0 && Math.abs(profitBotY - profitZeroY) >= 20 && (!showProfitTopRef || Math.abs(profitBotY - profitTopY) >= 20);
  const profitCoordPoints = useMemo(() => {
    return visibleProfitDataPoints.map((p, i) => ({
      x: getXProfit(i),
      y: getProfitY(p.cumulativeProfitUSD)
    }));
  }, [visibleProfitDataPoints, getXProfit, getProfitY]);

  const profitPathD = useMemo(() => createSmoothPathD(profitCoordPoints, isSmooth ? 0.22 : 0), [profitCoordPoints, isSmooth]);
  const profitAreaPathD = useMemo(() => createSmoothAreaPathD(profitCoordPoints, profitZeroY, isSmooth ? 0.22 : 0), [profitCoordPoints, profitZeroY, isSmooth]);

  // Intermediate Horizontal Grid Ticks for Profit Chart
  const profitGridTicks = useMemo(() => {
    const count = 5;
    const step = (chartMaxProfit - chartMinProfit) / count;
    return Array.from({ length: count + 1 }, (_, i) => chartMinProfit + i * step);
  }, [chartMinProfit, chartMaxProfit]);

  // Zoom badges calculations
  const isPipsZoomed = pipsZoom.start > 0 || pipsZoom.end < pipsDataPoints.length - 1;
  const pipsZoomRatio = pipsDataPoints.length > 0 ? Math.round((pipsDataPoints.length / (visiblePipsDataPoints.length || 1)) * 100) : 100;

  const isProfitZoomed = profitZoom.start > 0 || profitZoom.end < profitDataPoints.length - 1;
  const profitZoomRatio = profitDataPoints.length > 0 ? Math.round((profitDataPoints.length / (visibleProfitDataPoints.length || 1)) * 100) : 100;

  if (!curve || curve.length === 0) {
    return (
      <div className="dashboard-panel poppins-page equity-trajectory-page">
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Activity size={20} color="var(--profit)" />
            <h3 style={{ fontWeight: '600' }}>Trajectory</h3>
          </div>
        </div>
        <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '50px 0', fontWeight: '400' }}>
          No closed trades yet to generate trajectory curves. Add trades to track cumulative pips and USD profit performance.
        </p>
      </div>
    );
  }

  const renderPipsChart = () => (
    /* =========================================================================
        CHART: PIPS GROWTH & TRAJECTORY CURVE
        ========================================================================= */
    <div className="dashboard-panel" style={{ position: 'relative', overflow: 'hidden' }}>
      {/* Top Header & Metrics HUD */}
      <div className="panel-header" style={{ flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h3 style={{ fontSize: '1.25rem', fontWeight: '600' }}>
            Pips Growth & Trajectory Curve
          </h3>
        </div>

        {/* Timeframe picker, Zoom Controls, and Pips Stats HUD */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
          {/* Timeframe picker */}
          <div className="pips-timeframe-picker">
            {dynamicTimeframes.map(tf => {
              const isActive = pipsTimeframe === tf.id;
              return (
                <button
                  key={tf.id}
                  type="button"
                  disabled={tf.disabled}
                  className={`pips-tf-btn ${isActive ? 'active' : ''}`}
                  title={tf.disabled ? 'No trades in this timeframe' : `${tf.count} trades in ${tf.label}`}
                  onClick={() => !tf.disabled && handleSelectPipsTimeframe(tf.id)}
                >
                  <span>{tf.label}</span>
                  {tf.count !== undefined && tf.count > 0 && (
                    <span className="pips-tf-count">{tf.count}</span>
                  )}
                </button>
              );
            })}

            <button
              type="button"
              className={`pips-tf-btn ${isSmooth ? 'active' : ''}`}
              onClick={handleToggleSmooth}
              title={isSmooth ? "Switch to Straight Linear Graph" : "Switch to Smooth Curved Graph"}
              style={{ display: 'flex', alignItems: 'center', gap: '5px', marginLeft: '6px' }}
            >
              <Sparkles size={12} color={isSmooth ? 'var(--accent-cyan)' : 'var(--text-muted)'} />
              <span>{isSmooth ? 'Smooth' : 'Straight'}</span>
            </button>
          </div>



        </div>
      </div>        {/* Super Box HUD Container - Full Row Width */}
      <div className="hud-super-box">
        <div className="hud-super-grid">
          {/* Box 1: NET PIPS */}
          <div className={`hud-stat-box ${isPipsProfitable ? 'profit' : 'loss'}`}>
            <span className="hud-stat-title">
              Net Pips
            </span>
            <p className={`hud-stat-value ${isPipsProfitable ? 'profit' : 'loss'}`}>
              {netPips >= 0 ? '+' : ''}{netPips.toFixed(1)} <span style={{ fontSize: '0.74rem', fontWeight: '400' }}>PIPS</span>
            </p>
          </div>

          {/* Box 2: PIPS GAIN */}
          <div className="hud-stat-box profit">
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <ArrowUpRight size={13} color="var(--profit)" />
              <span className="hud-stat-title profit">
                Pips Gain
              </span>
            </div>
            <p className="hud-stat-value profit">
              +{totalPipsGain.toFixed(1)}
            </p>
          </div>

          {/* Box 3: LOOSE PIPS */}
          <div className="hud-stat-box loss">
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <ArrowDownRight size={13} color="var(--loss)" />
              <span className="hud-stat-title loss">
                Loose Pips
              </span>
            </div>
            <p className="hud-stat-value loss">
              -{totalLoosePips.toFixed(1)}
            </p>
          </div>

          {/* Box 4: PEAK HIGH */}
          <div className="hud-stat-box cyan">
            <span className="hud-stat-title">
              Peak High
            </span>
            <p className="hud-stat-value cyan">
              +{peakPips.toFixed(1)}
            </p>
          </div>

          {/* Box 5: MAX DRAWDOWN */}
          <div className="hud-stat-box loss">
            <span className="hud-stat-title">
              Max Drawdown
            </span>
            <p className="hud-stat-value loss">
              -{maxPipsDD.toFixed(1)}
            </p>
          </div>
        </div>
      </div>

      {/* Visual Legend Bar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '20px', marginTop: '10px', fontSize: '0.78rem', fontWeight: '400', color: 'var(--text-secondary)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: 'var(--profit)', boxShadow: '0 0 8px rgba(0,245,155,0.4)' }} />
          <span>Pips Gain (Winning Trades)</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: 'var(--loss)', boxShadow: '0 0 8px rgba(255,51,102,0.4)' }} />
          <span>Loose Pips (Losing Trades)</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ width: '18px', height: '2px', background: isPipsProfitable ? 'var(--profit)' : 'var(--loss)', borderRadius: '1px' }} />
          <span>Cumulative Net Pips Trajectory</span>
        </div>
      </div>

      {/* Interactive SVG Pips Chart Canvas */}
      <div style={{ width: '100%', position: 'relative', marginTop: '16px' }}>
        {processedPipsData.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--text-muted)' }}>
            <Calendar size={32} style={{ margin: '0 auto 10px', opacity: 0.5, display: 'block' }} color="var(--accent-cyan)" />
            <p style={{ fontSize: '0.95rem', fontWeight: '600', color: 'var(--text-white)', margin: '0 0 6px' }}>
              No trades recorded for {pipsTimeframe} timeframe
            </p>
            <p style={{ fontSize: '0.82rem', fontWeight: '400', margin: 0 }}>
              Select another timeframe (7D, 30D, ALL) or click + Quick Add Trade to record execution.
            </p>
          </div>
        ) : (
          <>
            <svg
              ref={pipsSvgRef}
              viewBox={`0 0 ${width} ${height}`}
              style={{
                width: '100%',
                height: 'auto',
                overflow: 'visible',
                cursor: isPipsDragging ? 'grabbing' : isPipsZoomed ? 'grab' : 'crosshair',
                touchAction: 'none',
                userSelect: 'none'
              }}
              onMouseDown={handlePipsPointerDown}
              onMouseMove={handlePipsPointerMove}
              onMouseUp={handlePipsPointerUp}
              onTouchStart={handlePipsPointerDown}
              onTouchMove={handlePipsPointerMove}
              onTouchEnd={handlePipsPointerUp}
              onMouseLeave={() => {
                handlePipsPointerUp();
                setHoveredPipsPoint(null);
              }}
            >
              <defs>
                <linearGradient id="pipsEquityFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#00d2ff" stopOpacity="0.28" />
                  <stop offset="60%" stopColor="#00d2ff" stopOpacity="0.06" />
                  <stop offset="100%" stopColor="#00d2ff" stopOpacity="0.0" />
                </linearGradient>

                <linearGradient id="gainBarGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#00f59b" stopOpacity="0.8" />
                  <stop offset="100%" stopColor="#00f59b" stopOpacity="0.1" />
                </linearGradient>

                <linearGradient id="lossBarGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#ff3366" stopOpacity="0.1" />
                  <stop offset="100%" stopColor="#ff3366" stopOpacity="0.8" />
                </linearGradient>

                <clipPath id="pipsDrawRevealClip">
                  <rect
                    x={paddingX - 4}
                    y="0"
                    width={Math.max(0, (graphWidth + 12) * pipsDrawProgress)}
                    height={height}
                  />
                </clipPath>
              </defs>

              {/* Faded Horizontal Grid Lines */}
              {pipsGridTicks.map((val, i) => {
                const y = getPipsY(val);
                if (y < paddingY - 5 || y > height - paddingY + 5) return null;

                const isTooCloseToZero = Math.abs(y - pipsZeroY) < 19;
                const isTooCloseToTop = showPipsTopRef && Math.abs(y - pipsTopY) < 19;
                const isTooCloseToBot = showPipsBotRef && Math.abs(y - pipsBotY) < 19;
                const hideText = isTooCloseToZero || isTooCloseToTop || isTooCloseToBot;

                return (
                  <g key={`pips-hgrid-${i}`}>
                    <line
                      className="chart-grid-line"
                      x1={paddingX}
                      y1={y}
                      x2={width - paddingX}
                      y2={y}
                      strokeWidth="1"
                      strokeDasharray="3 3"
                    />
                    {!hideText && (
                      <text
                        className="chart-axis-text"
                        x={paddingX - 10}
                        y={y + 3}
                        fontSize="10"
                        textAnchor="end"
                        fontFamily="var(--font-mono)"
                      >
                        {Math.round(val)}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Faded Vertical Grid Lines */}
              {visiblePipsDataPoints.map((p, i) => {
                const vStep = visiblePipsDataPoints.length > 36 ? Math.ceil(visiblePipsDataPoints.length / 18) : 1;
                const isHovered = hoveredPipsPoint === p;
                if (!isHovered && i % vStep !== 0 && i !== visiblePipsDataPoints.length - 1) return null;
                const cx = getXPips(i);
                return (
                  <line
                    key={`pips-vgrid-${i}`}
                    className={`chart-vgrid-line ${isHovered ? 'hovered' : ''}`}
                    x1={cx}
                    y1={paddingY}
                    x2={cx}
                    y2={height - paddingY}
                    strokeDasharray={isHovered ? "none" : "3 3"}
                  />
                );
              })}

              {/* Zero Pips Reference Baseline */}
              <line
                className="chart-zero-line"
                x1={paddingX}
                y1={pipsZeroY}
                x2={width - paddingX}
                y2={pipsZeroY}
                strokeDasharray="4 4"
                strokeWidth="1.2"
              />
              <text
                x={paddingX - 10}
                y={pipsZeroY + 4}
                fill="var(--accent-cyan)"
                fontSize="11"
                textAnchor="end"
                fontFamily="var(--font-mono)"
                fontWeight="400"
              >
                0 Pips
              </text>

              {/* Top Maximum Reference Line */}
              {maxPipsVal > 0 && (
                <>
                  <line
                    x1={paddingX}
                    y1={pipsTopY}
                    x2={width - paddingX}
                    y2={pipsTopY}
                    stroke="rgba(0, 245, 155, 0.25)"
                    strokeWidth="1"
                    strokeDasharray="2 3"
                  />
                  {showPipsTopRef && (
                    <text
                      x={paddingX - 10}
                      y={pipsTopY + 4}
                      fill="var(--profit)"
                      fontSize="11"
                      textAnchor="end"
                      fontFamily="var(--font-mono)"
                      fontWeight="400"
                    >
                      +{Math.round(maxPipsVal)}
                    </text>
                  )}
                </>
              )}

              {/* Bottom Negative Reference Line */}
              {minPipsVal < 0 && (
                <>
                  <line
                    x1={paddingX}
                    y1={pipsBotY}
                    x2={width - paddingX}
                    y2={pipsBotY}
                    stroke="rgba(255, 51, 102, 0.25)"
                    strokeWidth="1"
                    strokeDasharray="2 3"
                  />
                  {showPipsBotRef && (
                    <text
                      x={paddingX - 10}
                      y={pipsBotY + 4}
                      fill="var(--loss)"
                      fontSize="11"
                      textAnchor="end"
                      fontFamily="var(--font-mono)"
                      fontWeight="400"
                    >
                      {Math.round(minPipsVal)}
                    </text>
                  )}
                </>
              )}

              <g clipPath="url(#pipsDrawRevealClip)">
                {/* Per-Trade Pips Pillars */}
                {visiblePipsDataPoints.map((p, i) => {
                  const cx = getXPips(i);
                  const isGain = p.pips > 0;
                  const maxUpH = Math.max(4, pipsZeroY - paddingY);
                  const maxDownH = Math.max(4, height - paddingY - pipsZeroY);
                  const rawBarH = (Math.abs(p.pips) / rangePips) * graphHeight;
                  const barHeight = isGain
                    ? Math.min(maxUpH * 0.35, rawBarH)
                    : Math.min(maxDownH * 0.72, rawBarH);
                  const pillarW = Math.max(1.2, Math.min(10, (graphWidth / Math.max(1, visiblePipsDataPoints.length)) * 0.56));

                  if (p.pips === 0) return null;

                  return (
                    <g key={`pips-pillar-${i}`} opacity={hoveredPipsPoint === p ? 0.85 : 0.36}>
                      {isGain ? (
                        <rect
                          x={cx - pillarW / 2}
                          y={pipsZeroY - barHeight}
                          width={pillarW}
                          height={barHeight}
                          rx={Math.min(3, pillarW / 2)}
                          fill="url(#gainBarGrad)"
                        />
                      ) : (
                        <rect
                          x={cx - pillarW / 2}
                          y={pipsZeroY}
                          width={pillarW}
                          height={barHeight}
                          rx={Math.min(3, pillarW / 2)}
                          fill="url(#lossBarGrad)"
                        />
                      )}
                    </g>
                  );
                })}

                {/* Shaded Area under Cumulative Pips Curve */}
                <path d={pipsAreaPathD} fill="url(#pipsEquityFill)" />

                {/* Cumulative Pips Smooth Thin Blue Curve */}
                <path
                  className="chart-curve-path"
                  d={pipsPathD}
                  fill="none"
                  stroke="var(--accent-cyan)"
                  strokeWidth={CURVE_STROKE_WIDTH}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>

              {/* Data Point Dots & Hover Interactivity */}
              {visiblePipsDataPoints.map((p, i) => {
                const dotStep = visiblePipsDataPoints.length > 120 ? Math.ceil(visiblePipsDataPoints.length / 80) : 1;
                const isHovered = hoveredPipsPoint === p;
                const isBaseline = p.tradeIndex === 0;
                const isLast = i === visiblePipsDataPoints.length - 1;
                if (!isHovered && !isBaseline && !isLast && i % dotStep !== 0) return null;
                const cx = getXPips(i);
                const pipsRevealRightX = (paddingX - 4) + (graphWidth + 12) * pipsDrawProgress;
                if (pipsDrawProgress < 0.999 && cx > pipsRevealRightX) return null;
                const cy = getPipsY(p.cumulativePips);
                const isWin = p.result === 'WIN';
                const isLoss = p.result === 'LOSS';

                return (
                  <g
                    key={`pips-dot-${i}`}
                    onMouseEnter={() => !isBaseline && setHoveredPipsPoint(p)}
                    style={{ cursor: !isBaseline ? 'pointer' : 'default' }}
                  >
                    {isLast && !isBaseline && pipsDrawProgress >= 0.985 && (
                      <WavePulseMarker
                        cx={cx}
                        cy={cy}
                        color={p.cumulativePips >= 0 ? 'var(--accent-cyan)' : 'var(--loss)'}
                      />
                    )}
                    {!isBaseline && (
                      <circle cx={cx} cy={cy} r={7} fill="transparent" stroke="none" />
                    )}
                    <circle
                      className="chart-data-dot"
                      cx={cx}
                      cy={cy}
                      r={getPointRadius(isHovered, isBaseline, isLast, visiblePipsDataPoints.length)}
                      fill={isBaseline ? 'var(--accent-cyan)' : isWin ? 'var(--profit)' : isLoss ? 'var(--loss)' : 'var(--warning)'}
                      strokeWidth={isHovered ? 1.5 : 0.75}
                      style={{ transition: 'all 0.15s ease' }}
                    />
                  </g>
                );
              })}

              {/* Dynamic Date X-Axis Labels */}
              {getSpacedDateLabelIndices(visiblePipsDataPoints, getXPips).map((i) => {
                const p = visiblePipsDataPoints[i];
                const cx = getXPips(i);
                return (
                  <text
                    key={`pips-xlabel-${i}`}
                    x={cx}
                    y={height - 10}
                    fill="var(--text-muted)"
                    fontSize="10"
                    textAnchor="middle"
                    fontFamily="var(--font-mono)"
                  >
                    {p?.date ? (p.date.length > 5 ? p.date.slice(5).replace('-', '/') : p.date) : ''}
                  </text>
                );
              })}
            </svg>

            {/* Floating Hover Tooltip for Pips Chart */}
            {hoveredPipsPoint && (
              <div
                className="chart-floating-tooltip"
                style={{
                  top: `${Math.max(10, getPipsY(hoveredPipsPoint.cumulativePips) - 70)}px`,
                  left: `${Math.min(width - 220, Math.max(20, getXPips(visiblePipsDataPoints.indexOf(hoveredPipsPoint)) - 90))}px`
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                  <span style={{ fontWeight: '600', color: 'var(--text-white)' }}>{hoveredPipsPoint.tradeName}</span>
                  <span
                    style={{
                      fontSize: '0.68rem',
                      fontWeight: '500',
                      padding: '1px 6px',
                      borderRadius: '4px',
                      background: hoveredPipsPoint.result === 'WIN' ? 'rgba(0,245,155,0.18)' : hoveredPipsPoint.result === 'LOSS' ? 'rgba(255,51,102,0.18)' : 'rgba(245,158,11,0.18)',
                      color: hoveredPipsPoint.result === 'WIN' ? '#00f59b' : hoveredPipsPoint.result === 'LOSS' ? '#ff3366' : '#f59e0b'
                    }}
                  >
                    {hoveredPipsPoint.result}
                  </span>
                </div>
                <div style={{ fontSize: '0.75rem', fontWeight: '400', color: 'var(--text-secondary)' }}>
                  {hoveredPipsPoint.date} • {hoveredPipsPoint.instrument}
                </div>
                <div style={{ marginTop: '4px', fontSize: '0.78rem', fontWeight: '400', fontFamily: 'var(--font-mono)' }}>
                  Outcome Pips: <span style={{ fontWeight: '500', color: hoveredPipsPoint.pips >= 0 ? 'var(--profit)' : 'var(--loss)' }}>{hoveredPipsPoint.pips >= 0 ? '+' : ''}{hoveredPipsPoint.pips}</span>
                </div>
                <div style={{ fontSize: '0.78rem', fontWeight: '400', fontFamily: 'var(--font-mono)', color: 'var(--accent-cyan)' }}>
                  Cumulative Pips: <span style={{ fontWeight: '500' }}>{hoveredPipsPoint.cumulativePips >= 0 ? '+' : ''}{hoveredPipsPoint.cumulativePips}</span>
                </div>
              </div>
            )}
          </>
        )}
      </div>


    </div>
  );

  const renderProfitChart = () => (
    /* =========================================================================
        CHART: PROFIT GROWTH & TRAJECTORY CURVE (USD)
        ========================================================================= */
    <div className="dashboard-panel" style={{ position: 'relative', overflow: 'hidden' }}>
      {/* Top Header & USD Metrics HUD */}
      <div className="panel-header" style={{ flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h3 style={{ fontSize: '1.25rem', fontWeight: '600' }}>
            Profit Growth & Trajectory Curve (USD)
          </h3>
        </div>

        {/* Timeframe picker, Zoom Controls, and Profit Stats HUD */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
          {/* Timeframe picker */}
          <div className="pips-timeframe-picker">
            {dynamicTimeframes.map(tf => {
              const isActive = profitTimeframe === tf.id;
              return (
                <button
                  key={tf.id}
                  type="button"
                  disabled={tf.disabled}
                  className={`pips-tf-btn ${isActive ? 'active' : ''}`}
                  title={tf.disabled ? 'No trades in this timeframe' : `${tf.count} trades in ${tf.label}`}
                  onClick={() => !tf.disabled && handleSelectProfitTimeframe(tf.id)}
                >
                  <span>{tf.label}</span>
                  {tf.count !== undefined && tf.count > 0 && (
                    <span className="pips-tf-count">{tf.count}</span>
                  )}
                </button>
              );
            })}

            <button
              type="button"
              className={`pips-tf-btn ${isSmooth ? 'active' : ''}`}
              onClick={handleToggleSmooth}
              title={isSmooth ? "Switch to Straight Linear Graph" : "Switch to Smooth Curved Graph"}
              style={{ display: 'flex', alignItems: 'center', gap: '5px', marginLeft: '6px' }}
            >
              <Sparkles size={12} color={isSmooth ? 'var(--accent-cyan)' : 'var(--text-muted)'} />
              <span>{isSmooth ? 'Smooth' : 'Straight'}</span>
            </button>
          </div>



        </div>
      </div>

      {/* Super Box HUD Container - Full Row Width */}
      <div className="hud-super-box">
        <div className="hud-super-grid">
          {/* Box 1: NET LOSS / PROFIT */}
          <div className={`hud-stat-box ${isProfitUSDProfitable ? 'profit' : 'loss'}`}>
            <span className="hud-stat-title">
              Net Loss / Profit
            </span>
            <p className={`hud-stat-value ${isProfitUSDProfitable ? 'profit' : 'loss'}`}>
              {formatUSDMetric(netProfitUSD, true, symbol)}
            </p>
          </div>

          {/* Box 2: TOTAL PROFIT */}
          <div className="hud-stat-box profit">
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <ArrowUpRight size={13} color="var(--profit)" />
              <span className="hud-stat-title profit">
                Total Profit
              </span>
            </div>
            <p className="hud-stat-value profit">
              +{formatUSDMetric(totalGrossProfitUSD, false, symbol)}
            </p>
          </div>

          {/* Box 3: TOTAL LOSS */}
          <div className="hud-stat-box loss">
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <ArrowDownRight size={13} color="var(--loss)" />
              <span className="hud-stat-title loss">
                Total Loss
              </span>
            </div>
            <p className="hud-stat-value loss">
              -{formatUSDMetric(totalGrossLossUSD, false, symbol)}
            </p>
          </div>

          {/* Box 4: MAX PROFIT */}
          <div className="hud-stat-box cyan">
            <span className="hud-stat-title">
              Max Profit
            </span>
            <p className="hud-stat-value cyan">
              +{formatUSDMetric(peakProfitUSD, false, symbol)}
            </p>
          </div>

          {/* Box 5: MAX LOSS */}
          <div className="hud-stat-box loss">
            <span className="hud-stat-title">
              Max Loss
            </span>
            <p className="hud-stat-value loss">
              -{formatUSDMetric(maxProfitDD, false, symbol)}
            </p>
          </div>
        </div>
      </div>

      {/* Visual Legend Bar for Profit Curve */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '20px', marginTop: '10px', fontSize: '0.78rem', fontWeight: '400', color: 'var(--text-secondary)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: 'var(--profit)', boxShadow: '0 0 8px rgba(0,245,155,0.4)' }} />
          <span>Profit Gain ({symbol}) (Winning Trades)</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: 'var(--loss)', boxShadow: '0 0 8px rgba(255,51,102,0.4)' }} />
          <span>Loss Drag ({symbol}) (Losing Trades)</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ width: '18px', height: '2px', background: isProfitUSDProfitable ? 'var(--profit)' : 'var(--loss)', borderRadius: '1px' }} />
          <span>Cumulative Net Profit ({currency}) Trajectory</span>
        </div>
      </div>

      {/* Interactive SVG Profit Chart Canvas */}
      <div style={{ width: '100%', position: 'relative', marginTop: '16px' }}>
        <svg
          ref={profitSvgRef}
          viewBox={`0 0 ${width} ${height}`}
          style={{
            width: '100%',
            height: 'auto',
            overflow: 'visible',
            cursor: isProfitDragging ? 'grabbing' : isProfitZoomed ? 'grab' : 'crosshair',
            touchAction: 'none',
            userSelect: 'none'
          }}
          onMouseDown={handleProfitPointerDown}
          onMouseMove={handleProfitPointerMove}
          onMouseUp={handleProfitPointerUp}
          onTouchStart={handleProfitPointerDown}
          onTouchMove={handleProfitPointerMove}
          onTouchEnd={handleProfitPointerUp}
          onMouseLeave={() => {
            handleProfitPointerUp();
            setHoveredProfitPoint(null);
          }}
        >
          <defs>
            <linearGradient id="profitEquityFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#00d2ff" stopOpacity="0.28" />
              <stop offset="60%" stopColor="#00d2ff" stopOpacity="0.06" />
              <stop offset="100%" stopColor="#00d2ff" stopOpacity="0.0" />
            </linearGradient>

            <linearGradient id="profitGainBarGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#00f59b" stopOpacity="0.8" />
              <stop offset="100%" stopColor="#00f59b" stopOpacity="0.1" />
            </linearGradient>

            <linearGradient id="profitLossBarGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ff3366" stopOpacity="0.1" />
              <stop offset="100%" stopColor="#ff3366" stopOpacity="0.8" />
            </linearGradient>

            <clipPath id="profitDrawRevealClip">
              <rect
                x={paddingX - 4}
                y="0"
                width={Math.max(0, (graphWidth + 12) * profitDrawProgress)}
                height={height}
              />
            </clipPath>
          </defs>

          {/* Faded Horizontal Grid Lines */}
          {profitGridTicks.map((val, i) => {
            const y = getProfitY(val);
            if (y < paddingY - 5 || y > height - paddingY + 5) return null;

            const isTooCloseToZero = Math.abs(y - profitZeroY) < 19;
            const isTooCloseToTop = showProfitTopRef && Math.abs(y - profitTopY) < 19;
            const isTooCloseToBot = showProfitBotRef && Math.abs(y - profitBotY) < 19;
            const hideText = isTooCloseToZero || isTooCloseToTop || isTooCloseToBot;

            return (
              <g key={`profit-hgrid-${i}`}>
                <line
                  className="chart-grid-line"
                  x1={paddingX}
                  y1={y}
                  x2={width - paddingX}
                  y2={y}
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                {!hideText && (
                  <text
                    className="chart-axis-text"
                    x={paddingX - 10}
                    y={y + 3}
                    fontSize="10"
                    textAnchor="end"
                    fontFamily="var(--font-mono)"
                  >
                    {formatUSDMetric(val, false, symbol)}
                  </text>
                )}
              </g>
            );
          })}

          {/* Faded Vertical Grid Lines */}
          {visibleProfitDataPoints.map((p, i) => {
            const vStep = visibleProfitDataPoints.length > 36 ? Math.ceil(visibleProfitDataPoints.length / 18) : 1;
            const isHovered = hoveredProfitPoint === p;
            if (!isHovered && i % vStep !== 0 && i !== visibleProfitDataPoints.length - 1) return null;
            const cx = getXProfit(i);
            return (
              <line
                key={`profit-vgrid-${i}`}
                className={`chart-vgrid-line ${isHovered ? 'hovered' : ''}`}
                x1={cx}
                y1={paddingY}
                x2={cx}
                y2={height - paddingY}
                strokeDasharray={isHovered ? "none" : "3 3"}
              />
            );
          })}

          {/* Zero Reference Baseline */}
          <line
            className="chart-zero-line"
            x1={paddingX}
            y1={profitZeroY}
            x2={width - paddingX}
            y2={profitZeroY}
            strokeDasharray="4 4"
            strokeWidth="1.2"
          />
          <text
            x={paddingX - 10}
            y={profitZeroY + 4}
            fill="var(--accent-cyan)"
            fontSize="11"
            textAnchor="end"
            fontFamily="var(--font-mono)"
            fontWeight="400"
          >
            {symbol}0
          </text>

          {/* Top Maximum Reference Line */}
          {maxProfitVal > 0 && (
            <>
              <line
                x1={paddingX}
                y1={profitTopY}
                x2={width - paddingX}
                y2={profitTopY}
                stroke="rgba(0, 245, 155, 0.25)"
                strokeWidth="1"
                strokeDasharray="2 3"
              />
              {showProfitTopRef && (
                <text
                  x={paddingX - 10}
                  y={profitTopY + 4}
                  fill="var(--profit)"
                  fontSize="11"
                  textAnchor="end"
                  fontFamily="var(--font-mono)"
                  fontWeight="400"
                >
                  +{formatUSDMetric(maxProfitVal, false, symbol)}
                </text>
              )}
            </>
          )}

          {/* Bottom Negative Reference Line */}
          {minProfitVal < 0 && (
            <>
              <line
                x1={paddingX}
                y1={profitBotY}
                x2={width - paddingX}
                y2={profitBotY}
                stroke="rgba(255, 51, 102, 0.25)"
                strokeWidth="1"
                strokeDasharray="2 3"
              />
              {showProfitBotRef && (
                <text
                  x={paddingX - 10}
                  y={profitBotY + 4}
                  fill="var(--loss)"
                  fontSize="11"
                  textAnchor="end"
                  fontFamily="var(--font-mono)"
                  fontWeight="400"
                >
                  -{formatUSDMetric(Math.abs(minProfitVal), false, symbol)}
                </text>
              )}
            </>
          )}

          <g clipPath="url(#profitDrawRevealClip)">
            {/* Per-Trade USD Pillars */}
            {visibleProfitDataPoints.map((p, i) => {
              const cx = getXProfit(i);
              const isGain = p.profitUSD > 0;
              const maxUpH = Math.max(4, profitZeroY - paddingY);
              const maxDownH = Math.max(4, height - paddingY - profitZeroY);
              const rawBarH = (Math.abs(p.profitUSD) / rangeProfit) * graphHeight;
              const barHeight = isGain
                ? Math.min(maxUpH * 0.35, rawBarH)
                : Math.min(maxDownH * 0.72, rawBarH);
              const pillarW = Math.max(1.2, Math.min(10, (graphWidth / Math.max(1, visibleProfitDataPoints.length)) * 0.56));

              if (p.profitUSD === 0) return null;

              return (
                <g key={`profit-pillar-${i}`} opacity={hoveredProfitPoint === p ? 0.85 : 0.36}>
                  {isGain ? (
                    <rect
                      x={cx - pillarW / 2}
                      y={profitZeroY - barHeight}
                      width={pillarW}
                      height={barHeight}
                      rx={Math.min(3, pillarW / 2)}
                      fill="url(#profitGainBarGrad)"
                    />
                  ) : (
                    <rect
                      x={cx - pillarW / 2}
                      y={profitZeroY}
                      width={pillarW}
                      height={barHeight}
                      rx={Math.min(3, pillarW / 2)}
                      fill="url(#profitLossBarGrad)"
                    />
                  )}
                </g>
              );
            })}

            {/* Shaded Area under Cumulative USD Profit Curve */}
            <path d={profitAreaPathD} fill="url(#profitEquityFill)" />

            {/* Cumulative USD Profit Smooth Thin Blue Curve */}
            <path
              className="chart-curve-path"
              d={profitPathD}
              fill="none"
              stroke="var(--accent-cyan)"
              strokeWidth={CURVE_STROKE_WIDTH}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>

          {/* Data Point Dots & Hover Interactivity */}
          {visibleProfitDataPoints.map((p, i) => {
            const dotStep = visibleProfitDataPoints.length > 120 ? Math.ceil(visibleProfitDataPoints.length / 80) : 1;
            const isHovered = hoveredProfitPoint === p;
            const isBaseline = p.tradeIndex === 0;
            const isLast = i === visibleProfitDataPoints.length - 1;
            if (!isHovered && !isBaseline && !isLast && i % dotStep !== 0) return null;
            const cx = getXProfit(i);
            const profitRevealRightX = (paddingX - 4) + (graphWidth + 12) * profitDrawProgress;
            if (profitDrawProgress < 0.999 && cx > profitRevealRightX) return null;
            const cy = getProfitY(p.cumulativeProfitUSD);
            const isWin = p.result === 'WIN';
            const isLoss = p.result === 'LOSS';

            return (
              <g
                key={`profit-dot-${i}`}
                onMouseEnter={() => !isBaseline && setHoveredProfitPoint(p)}
                style={{ cursor: !isBaseline ? 'pointer' : 'default' }}
              >
                {isLast && !isBaseline && profitDrawProgress >= 0.985 && (
                  <WavePulseMarker
                    cx={cx}
                    cy={cy}
                    color={p.cumulativeProfitUSD >= 0 ? 'var(--accent-cyan)' : 'var(--loss)'}
                  />
                )}
                {!isBaseline && (
                  <circle cx={cx} cy={cy} r={7} fill="transparent" stroke="none" />
                )}
                <circle
                  className="chart-data-dot"
                  cx={cx}
                  cy={cy}
                  r={getPointRadius(isHovered, isBaseline, isLast, visibleProfitDataPoints.length)}
                  fill={isBaseline ? 'var(--accent-cyan)' : isWin ? 'var(--profit)' : isLoss ? 'var(--loss)' : 'var(--warning)'}
                  strokeWidth={isHovered ? 1.5 : 0.75}
                  style={{ transition: 'all 0.15s ease' }}
                />
              </g>
            );
          })}

          {/* Dynamic Date X-Axis Labels */}
          {getSpacedDateLabelIndices(visibleProfitDataPoints, getXProfit).map((i) => {
            const p = visibleProfitDataPoints[i];
            const cx = getXProfit(i);
            return (
              <text
                key={`profit-xlabel-${i}`}
                x={cx}
                y={height - 10}
                fill="var(--text-muted)"
                fontSize="10"
                textAnchor="middle"
                fontFamily="var(--font-mono)"
              >
                {p?.date ? (p.date.length > 5 ? p.date.slice(5).replace('-', '/') : p.date) : ''}
              </text>
            );
          })}
        </svg>

        {/* Floating Hover Tooltip for Profit Chart */}
        {hoveredProfitPoint && (
          <div
            className="chart-floating-tooltip"
            style={{
              top: `${Math.max(10, getProfitY(hoveredProfitPoint.cumulativeProfitUSD) - 70)}px`,
              left: `${Math.min(width - 220, Math.max(20, getXProfit(visibleProfitDataPoints.indexOf(hoveredProfitPoint)) - 90))}px`
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
              <span style={{ fontWeight: '600', color: 'var(--text-white)' }}>{hoveredProfitPoint.tradeName}</span>
              <span
                style={{
                  fontSize: '0.68rem',
                  fontWeight: '500',
                  padding: '1px 6px',
                  borderRadius: '4px',
                  background: hoveredProfitPoint.result === 'WIN' ? 'rgba(0,245,155,0.18)' : hoveredProfitPoint.result === 'LOSS' ? 'rgba(255,51,102,0.18)' : 'rgba(245,158,11,0.18)',
                  color: hoveredProfitPoint.result === 'WIN' ? '#00f59b' : hoveredProfitPoint.result === 'LOSS' ? '#ff3366' : '#f59e0b'
                }}
              >
                {hoveredProfitPoint.result}
              </span>
            </div>
            <div style={{ fontSize: '0.75rem', fontWeight: '400', color: 'var(--text-secondary)' }}>
              {hoveredProfitPoint.date} • {hoveredProfitPoint.instrument}
            </div>
            <div style={{ marginTop: '4px', fontSize: '0.78rem', fontWeight: '400', fontFamily: 'var(--font-mono)' }}>
              Trade Profit: <span style={{ fontWeight: '500', color: hoveredProfitPoint.profitUSD >= 0 ? 'var(--profit)' : 'var(--loss)' }}>{formatUSDMetric(hoveredProfitPoint.profitUSD, true, symbol)}</span>
            </div>
            <div style={{ fontSize: '0.78rem', fontWeight: '400', fontFamily: 'var(--font-mono)', color: 'var(--accent-cyan)' }}>
              Cumulative Profit: <span style={{ fontWeight: '500' }}>{formatUSDMetric(hoveredProfitPoint.cumulativeProfitUSD, true, symbol)}</span>
            </div>
          </div>
        )}
      </div>


    </div>
  );

  return (
    <div className="poppins-page equity-trajectory-page" style={{ display: 'grid', gap: '24px' }}>
      {renderProfitChart()}
      {renderPipsChart()}
    </div>
  );
};
