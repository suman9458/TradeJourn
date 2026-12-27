import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Search,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Trash2,
  Filter,
  Eye,
  ArrowUpDown,
  X,
  FileText,
  Camera,
  Image as ImageIcon,
  UploadCloud,
  Maximize2,
  LayoutGrid,
  List,
  Plus,
  Download,
  Edit3,
  Check,
  ZoomIn,
  ZoomOut,
  AlertTriangle,
  RefreshCw,
  CopyCheck
} from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useCurrency } from '../context/CurrencyContext';
import { useToast } from '../context/ToastContext';
import { exportTradeHistoryPDF } from '../utils/exportPDF';
import { compressImageFile, processAndUploadChartImage, getTradeImages, processAndUploadMultipleImages } from '../utils/imageHelper';
import {
  normalizeTradeResult,
  getTradeProfitUSD,
  getTradeDisplaySide,
  getTradePips,
  getTradeR,
  getLocalTodayDateString,
  isValidCalendarDate,
  isValidTimeHHmm,
  normalizeTimeHHmm,
  hasNonCanonicalTradeIdentifiers,
  INITIAL_LEDGER_FILTERS,
  LEDGER_FILTER_GROUPS,
  matchesStructuredTradeFilters,
  computeStructuredFilterCounts
} from '../utils/tradeClassification';

const formatR = (val) => {
  const num = Number(val || 0);
  return `${num >= 0 ? '+' : ''}${num.toFixed(2)}R`;
};

const isFinePointerDevice = () => (
  typeof window !== 'undefined'
  && typeof window.matchMedia === 'function'
  && window.matchMedia('(hover: hover) and (pointer: fine)').matches
);

export const TradesTableView = ({
  initialTrades = [],
  onTradeDeleted,
  onTradeUpdated,
  title = 'Trades',
  onClose,
  isFullScreen = false
}) => {
  const { user } = useAuth();
  const { currency, symbol, convert, format } = useCurrency();
  const { showToast } = useToast();

  const formatPnL = (trade) => {
    const pnlVal = getTradeProfitUSD(trade);
    return format(pnlVal, { showSign: true, decimals: currency === 'JPY' ? 0 : 2 });
  };
  const [masterTrades, setMasterTrades] = useState(() => Array.isArray(initialTrades) && initialTrades.length > 0 ? initialTrades : []);
  const [trades, setTrades] = useState(() => Array.isArray(initialTrades) && initialTrades.length > 0 ? initialTrades : []);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(() => Array.isArray(initialTrades) ? initialTrades.length : 0);
  const [serverStructuredCounts, setServerStructuredCounts] = useState(null);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filters, setFilters] = useState(INITIAL_LEDGER_FILTERS);
  const [isFilterMenuOpen, setIsFilterMenuOpen] = useState(false);
  const [openSubmenuKey, setOpenSubmenuKey] = useState(null);
  const filterDropdownRef = useRef(null);
  const [sortBy, setSortBy] = useState('date');
  const [order, setOrder] = useState('desc');
  const [updatingDirectionId, setUpdatingDirectionId] = useState(null);
  const [expandedCardIds, setExpandedCardIds] = useState({});
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [suspectedDuplicates, setSuspectedDuplicates] = useState(null);
  const [checkingDuplicates, setCheckingDuplicates] = useState(false);
  const fetchAbortRef = useRef(null);
  const fetchSeqRef = useRef(0);
  const standardizedOnceRef = useRef(false);
  const [isEditingMeta, setIsEditingMeta] = useState(false);
  const [editedInstrument, setEditedInstrument] = useState('');
  const [editedDate, setEditedDate] = useState('');
  const [editedTime, setEditedTime] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);
  const [selectedTrade, setSelectedTrade] = useState(() => {
    if (typeof window !== 'undefined' && window.location.search.includes('openDetail=true')) {
      return (Array.isArray(initialTrades) && initialTrades[0]) ? initialTrades[0] : null;
    }
    return null;
  });
  const [isEditingNotes, setIsEditingNotes] = useState(() => {
    return typeof window !== 'undefined' && window.location.search.includes('editNotes=true');
  });
  const [editedNotes, setEditedNotes] = useState(() => {
    if (typeof window !== 'undefined' && window.location.search.includes('openDetail=true')) {
      const trade = (Array.isArray(initialTrades) && initialTrades[0]) ? initialTrades[0] : null;
      return trade?.notes || '';
    }
    return '';
  });
  const [savingNotes, setSavingNotes] = useState(false);
  const [detailZoom, setDetailZoom] = useState(false);
  const [detailZoomIndex, setDetailZoomIndex] = useState(0);
  const [updatingImage, setUpdatingImage] = useState(false);
  const [layoutMode, setLayoutMode] = useState('table'); // 'table' | 'gallery'
  const [lightboxImage, setLightboxImage] = useState(null);
  const [activeChartTrade, setActiveChartTrade] = useState(null);
  const [activeChartImageIndex, setActiveChartImageIndex] = useState(0);
  const [uploadingChart, setUploadingChart] = useState(false);
  const [chartUrlInput, setChartUrlInput] = useState('');
  const [isChartDragging, setIsChartDragging] = useState(false);
  const chartUploadInputRef = useRef(null);
  const detailFileInputRef = useRef(null);
  const [chartZoomScale, setChartZoomScale] = useState(1);
  const [detailZoomScale, setDetailZoomScale] = useState(1);

  useEffect(() => {
    setChartZoomScale(1);
  }, [activeChartTrade, activeChartImageIndex]);

  useEffect(() => {
    setDetailZoomScale(1);
  }, [detailZoom, detailZoomIndex]);

  // Keyboard navigation & Clipboard paste support while Chart Modal is open
  useEffect(() => {
    if (!activeChartTrade) return;

    const handleWindowPaste = async (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const currentImgs = getTradeImages(activeChartTrade);
      if (currentImgs.length >= 3) return;

      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') !== -1) {
          const file = items[i].getAsFile();
          if (file) {
            e.preventDefault();
            handleSaveChartForTrade(activeChartTrade, file);
          }
          break;
        }
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setActiveChartTrade(null);
      } else if (e.key === 'ArrowLeft') {
        const currentImgs = getTradeImages(activeChartTrade);
        if (currentImgs.length > 1) {
          setActiveChartImageIndex(prev => (prev - 1 + currentImgs.length) % currentImgs.length);
        }
      } else if (e.key === 'ArrowRight') {
        const currentImgs = getTradeImages(activeChartTrade);
        if (currentImgs.length > 1) {
          setActiveChartImageIndex(prev => (prev + 1) % currentImgs.length);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('paste', handleWindowPaste);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('paste', handleWindowPaste);
    };
  }, [activeChartTrade]);

  const handleSaveChartForTrade = async (targetTrade, fileOrUrl) => {
    if (!targetTrade) return;
    const currentImgs = getTradeImages(targetTrade);
    if (currentImgs.length >= 3) {
      showToast('Maximum 3 images allowed per trade. Please remove an existing image first.', 'warning', { dedupeKey: 'max-images-limit' });
      return;
    }
    try {
      setUploadingChart(true);
      const cdnUrl = await processAndUploadChartImage(fileOrUrl);
      if (!cdnUrl) return;
      const updatedImages = [...currentImgs, cdnUrl].slice(0, 3);
      const updatePayload = {
        images: updatedImages,
        screenshotUrl: updatedImages[0] || '',
        imageUrl: updatedImages[0] || ''
      };
      await api.updateTrade(targetTrade._id, updatePayload);
      const updated = { ...targetTrade, ...updatePayload };
      setActiveChartTrade(updated);
      setActiveChartImageIndex(updatedImages.length - 1);
      setTrades(prev => prev.map(t => t._id === targetTrade._id ? updated : t));
      setMasterTrades(prev => prev.map(t => t._id === targetTrade._id ? updated : t));
      if (selectedTrade && selectedTrade._id === targetTrade._id) {
        setSelectedTrade(updated);
      }
      if (onTradeUpdated) onTradeUpdated(updated);
    } catch (err) {
      showToast(err.message || 'Your screenshot could not be uploaded.', 'error', { dedupeKey: 'trade-chart-save-err' });
    } finally {
      setUploadingChart(false);
      if (chartUploadInputRef.current) chartUploadInputRef.current.value = '';
    }
  };

  const handleRemoveActiveChart = async (indexToRemove = activeChartImageIndex) => {
    if (!activeChartTrade) return;
    const currentImgs = getTradeImages(activeChartTrade);
    const updatedImages = currentImgs.filter((_, idx) => idx !== indexToRemove);
    try {
      setUploadingChart(true);
      const updatePayload = {
        images: updatedImages,
        screenshotUrl: updatedImages[0] || '',
        imageUrl: updatedImages[0] || ''
      };
      await api.updateTrade(activeChartTrade._id, updatePayload);
      const updated = { ...activeChartTrade, ...updatePayload };
      setActiveChartTrade(updated);
      setActiveChartImageIndex(prev => Math.min(prev, Math.max(0, updatedImages.length - 1)));
      setTrades(prev => prev.map(t => t._id === activeChartTrade._id ? updated : t));
      setMasterTrades(prev => prev.map(t => t._id === activeChartTrade._id ? updated : t));
      if (selectedTrade && selectedTrade._id === activeChartTrade._id) {
        setSelectedTrade(updated);
      }
      if (onTradeUpdated) onTradeUpdated(updated);
    } catch (err) {
      showToast(err.message || 'Could not remove chart image.', 'error', { dedupeKey: 'trade-chart-remove-err' });
    } finally {
      setUploadingChart(false);
    }
  };

  const handleUpdateTradeImage = async (file) => {
    if (!file || !selectedTrade) return;
    const currentImgs = getTradeImages(selectedTrade);
    if (currentImgs.length >= 3) {
      showToast('Maximum 3 images allowed per trade. Please remove an existing image first.', 'warning', { dedupeKey: 'max-images-limit' });
      return;
    }
    try {
      setUpdatingImage(true);
      const cdnUrl = await processAndUploadChartImage(file);
      if (!cdnUrl) return;
      const updatedImages = [...currentImgs, cdnUrl].slice(0, 3);
      const updatePayload = {
        images: updatedImages,
        screenshotUrl: updatedImages[0] || '',
        imageUrl: updatedImages[0] || ''
      };
      await api.updateTrade(selectedTrade._id, updatePayload);
      const updated = { ...selectedTrade, ...updatePayload };
      setSelectedTrade(updated);
      setTrades(prev => prev.map(t => t._id === selectedTrade._id ? updated : t));
      setMasterTrades(prev => prev.map(t => t._id === selectedTrade._id ? updated : t));
      if (activeChartTrade && activeChartTrade._id === selectedTrade._id) {
        setActiveChartTrade(updated);
      }
      if (onTradeUpdated) onTradeUpdated(updated);
    } catch (err) {
      showToast(err.message || 'Your screenshot could not be uploaded.', 'error', { dedupeKey: 'trade-detail-img-err' });
    } finally {
      setUpdatingImage(false);
      if (detailFileInputRef.current) detailFileInputRef.current.value = '';
    }
  };

  const handleRemoveTradeImageAt = async (indexToRemove) => {
    if (!selectedTrade) return;
    const currentImgs = getTradeImages(selectedTrade);
    const updatedImages = currentImgs.filter((_, idx) => idx !== indexToRemove);
    try {
      setUpdatingImage(true);
      const updatePayload = {
        images: updatedImages,
        screenshotUrl: updatedImages[0] || '',
        imageUrl: updatedImages[0] || ''
      };
      await api.updateTrade(selectedTrade._id, updatePayload);
      const updated = { ...selectedTrade, ...updatePayload };
      setSelectedTrade(updated);
      setTrades(prev => prev.map(t => t._id === selectedTrade._id ? updated : t));
      setMasterTrades(prev => prev.map(t => t._id === selectedTrade._id ? updated : t));
      if (activeChartTrade && activeChartTrade._id === selectedTrade._id) {
        setActiveChartTrade(updated);
      }
      if (onTradeUpdated) onTradeUpdated(updated);
    } catch (err) {
      showToast(err.message || 'Could not remove trade image.', 'error', { dedupeKey: 'trade-detail-rm-err' });
    } finally {
      setUpdatingImage(false);
    }
  };

  const openTradeDetails = (trade) => {
    setSelectedTrade(trade);
    setIsEditingNotes(false);
    setEditedNotes(trade?.notes || '');
    setIsEditingMeta(false);
    setEditedInstrument(trade?.instrument || '');
    setEditedDate(trade?.date || '');
    setEditedTime(trade?.time || '00:00');
  };

  const handleSaveTradeMeta = async () => {
    if (!selectedTrade) return;
    const nextPair = String(editedInstrument || '').trim().toUpperCase();
    const nextDate = String(editedDate || '').trim();
    const nextTime = normalizeTimeHHmm(String(editedTime || '00:00').trim());

    if (!nextPair) {
      showToast('Please enter a valid pair / instrument.', 'warning');
      return;
    }
    if (!isValidCalendarDate(nextDate)) {
      showToast('Please enter a valid date (YYYY-MM-DD).', 'warning');
      return;
    }
    if (!isValidTimeHHmm(nextTime)) {
      showToast('Please enter a valid time (HH:mm).', 'warning');
      return;
    }

    try {
      setSavingMeta(true);
      const res = await api.updateTrade(selectedTrade._id, {
        instrument: nextPair,
        date: nextDate,
        time: nextTime,
        autoIdentifier: true
      });
      const updated = res?.trade || {
        ...selectedTrade,
        instrument: nextPair,
        date: nextDate,
        time: nextTime
      };
      setSelectedTrade(updated);
      setIsEditingMeta(false);
      fetchTrades();
      if (onTradeUpdated) onTradeUpdated(updated);
    } catch (err) {
      showToast(err.message || 'Failed to update trade pair, date, or time.', 'error', { dedupeKey: 'trade-meta-err' });
    } finally {
      setSavingMeta(false);
    }
  };

  const handleSaveNotes = async () => {
    if (!selectedTrade) return;
    try {
      setSavingNotes(true);
      const updatedNotes = editedNotes.trim();
      await api.updateTrade(selectedTrade._id, { notes: updatedNotes });
      const updated = { ...selectedTrade, notes: updatedNotes };
      setSelectedTrade(updated);
      setTrades(prev => prev.map(t => t._id === selectedTrade._id ? updated : t));
      setMasterTrades(prev => prev.map(t => t._id === selectedTrade._id ? updated : t));
      setIsEditingNotes(false);
      if (onTradeUpdated) onTradeUpdated(updated);
    } catch (err) {
      showToast(err.message || 'Failed to save execution notes.', 'error', { dedupeKey: 'trade-notes-err' });
    } finally {
      setSavingNotes(false);
    }
  };

  const activeFilterEntries = useMemo(() => {
    const list = [];
    for (const group of LEDGER_FILTER_GROUPS) {
      const selectedVal = filters[group.key];
      if (selectedVal) {
        const opt = group.options.find(o => o.value === selectedVal);
        list.push({
          key: group.key,
          groupLabel: group.label,
          value: selectedVal,
          label: opt ? opt.label : selectedVal
        });
      }
    }
    return list;
  }, [filters]);

  const hasActiveFilters = activeFilterEntries.length > 0;

  // Close cascading filter dropdown on outside click / tap or Escape
  useEffect(() => {
    if (!isFilterMenuOpen) return;
    const handleOutside = (e) => {
      if (filterDropdownRef.current && !filterDropdownRef.current.contains(e.target)) {
        setIsFilterMenuOpen(false);
        setOpenSubmenuKey(null);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        setIsFilterMenuOpen(false);
        setOpenSubmenuKey(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isFilterMenuOpen]);

  const handleSelectSubFilter = (groupKey, optionValue) => {
    setFilters(prev => ({
      ...prev,
      [groupKey]: prev[groupKey] === optionValue ? '' : optionValue
    }));
    setPage(1);
    setIsFilterMenuOpen(false);
    setOpenSubmenuKey(null);
  };

  const handleClearSingleFilter = (groupKey) => {
    setFilters(prev => ({ ...prev, [groupKey]: '' }));
    setPage(1);
  };

  const handleResetAllFilters = () => {
    setFilters(INITIAL_LEDGER_FILTERS);
    setPage(1);
    setIsFilterMenuOpen(false);
    setOpenSubmenuKey(null);
  };

  // Debounce search input cleanly to reduce redundant queries on large ledgers
  useEffect(() => {
    if (!search.trim()) {
      setDebouncedSearch('');
      return;
    }
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Sync initialTrades when passed or updated from parent (never overwrites full server counts)
  useEffect(() => {
    if (Array.isArray(initialTrades) && initialTrades.length > 0) {
      setMasterTrades(initialTrades);
      setTrades(prev => (prev.length === 0 && !hasActiveFilters && !debouncedSearch) ? initialTrades.slice(0, isFullScreen ? 20 : 15) : prev);
      if (window.location.search.includes('openDetail=true')) {
        setSelectedTrade(prev => prev || initialTrades[0]);
      }
    }
  }, [initialTrades, isFullScreen, hasActiveFilters, debouncedSearch]);

  const pool = useMemo(() => {
    if (Array.isArray(masterTrades) && masterTrades.length > 0) return masterTrades;
    if (Array.isArray(initialTrades) && initialTrades.length > 0) return initialTrades;
    return [];
  }, [masterTrades, initialTrades]);

  // Prefer server-side structuredCounts across ALL matching records; fall back to local pool if server hasn't answered
  const structuredCounts = useMemo(() => {
    if (serverStructuredCounts && typeof serverStructuredCounts === 'object') {
      return serverStructuredCounts;
    }
    return computeStructuredFilterCounts(pool);
  }, [serverStructuredCounts, pool]);

  useEffect(() => {
    fetchTrades();
    return () => {
      if (fetchAbortRef.current) fetchAbortRef.current.abort();
    };
  }, [page, filters, debouncedSearch, sortBy, order]);

  useEffect(() => {
    if (!user || user.isDemo) return;
    if (standardizedOnceRef.current) return;
    if (!Array.isArray(trades) || trades.length === 0) return;
    if (!hasNonCanonicalTradeIdentifiers(trades)) return;

    standardizedOnceRef.current = true;
    let cancelled = false;
    api.standardizeTrades()
      .then((res) => {
        if (!cancelled && res?.success && res.updatedCount > 0) {
          fetchTrades();
          if (onTradeUpdated) onTradeUpdated();
        }
      })
      .catch(() => {
        standardizedOnceRef.current = false;
      });

    return () => {
      cancelled = true;
    };
  }, [trades, user]);

  const fetchTrades = async () => {
    if (fetchAbortRef.current) {
      fetchAbortRef.current.abort();
    }
    const controller = new AbortController();
    fetchAbortRef.current = controller;
    const seq = ++fetchSeqRef.current;

    try {
      setLoading(true);
      const params = {
        page,
        limit: isFullScreen ? 20 : 15,
        sortBy,
        order,
        todayDate: getLocalTodayDateString()
      };
      if (debouncedSearch && debouncedSearch.trim()) {
        params.search = debouncedSearch.trim();
      }
      if (filters.timeframe) params.timeframe = filters.timeframe;
      if (filters.session) params.session = filters.session;
      if (filters.result) params.result = filters.result;
      if (filters.setupRating) params.setupRating = filters.setupRating;
      if (filters.emotion) params.emotion = filters.emotion;

      setFetchError('');
      const res = await api.getTrades(params, { signal: controller.signal });
      if (seq !== fetchSeqRef.current) return;
      if (res && res.success) {
        setTrades(Array.isArray(res.trades) ? res.trades : []);
        setTotalPages(res.totalPages || 1);
        setTotalCount(res.totalCount ?? (Array.isArray(res.trades) ? res.trades.length : 0));
        if (res.structuredCounts) {
          setServerStructuredCounts(res.structuredCounts);
        }
        if (!hasActiveFilters && !debouncedSearch && Array.isArray(res.trades) && res.trades.length > masterTrades.length) {
          setMasterTrades(res.trades);
        }
      }
    } catch (err) {
      if (err?.isAborted || err?.name === 'AbortError' || seq !== fetchSeqRef.current) return;
      const msg = err?.code === 'NETWORK_ERROR'
        ? 'Unable to connect. Please check your internet connection.'
        : (err.message || 'Unable to load ledger records. Please try again.');
      setFetchError(msg);
      showToast(msg, 'error', { dedupeKey: 'ledger-fetch-error' });
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  };

  // Shared direction toggle helper: sends ONLY { direction }, preserves independent market bias, updates from server response
  const handleToggleDirection = async (trade, e) => {
    if (e) e.stopPropagation();
    const tradeId = trade?._id || trade?.id;
    if (!tradeId || updatingDirectionId === tradeId) return;

    const currentSide = getTradeDisplaySide(trade);
    const newDir = currentSide === 'Sell' ? 'Buy' : 'Sell';

    try {
      setUpdatingDirectionId(tradeId);
      const res = await api.updateTrade(tradeId, { direction: newDir });
      const confirmed = res?.trade || { ...trade, direction: newDir };
      setTrades(prev => prev.map(t => (t._id || t.id) === tradeId ? confirmed : t));
      setMasterTrades(prev => prev.map(t => (t._id || t.id) === tradeId ? confirmed : t));
      setSelectedTrade(prev => (prev && (prev._id || prev.id) === tradeId) ? confirmed : prev);
      showToast(`Trade direction updated to ${newDir.toUpperCase()}.`, 'success', { dedupeKey: `trade-dir-${tradeId}` });
      if (onTradeUpdated) onTradeUpdated(confirmed);
    } catch (err) {
      showToast(err?.message || 'Failed to update trade direction.', 'error', { dedupeKey: 'trade-dir-err' });
    } finally {
      setUpdatingDirectionId(null);
    }
  };

  const toggleMobileCardExpand = (tradeId, e) => {
    if (e) e.stopPropagation();
    setExpandedCardIds(prev => ({
      ...prev,
      [tradeId]: !prev[tradeId]
    }));
  };

  const handleSort = (field) => {
    if (sortBy === field) {
      setOrder(order === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(field);
      setOrder('desc');
    }
    setPage(1);
  };

  const handleDelete = async (id, e) => {
    e.stopPropagation();
    if (!window.confirm('Delete this trade record permanently?')) return;
    try {
      await api.deleteTrade(id);
      setMasterTrades(prev => prev.filter(t => (t._id || t.id) !== id));
      setTrades(prev => prev.filter(t => (t._id || t.id) !== id));
      showToast('Trade deleted successfully.', 'success', { dedupeKey: 'trade-delete-ok' });
      fetchTrades();
      if (onTradeDeleted) onTradeDeleted();
    } catch (err) {
      showToast(err.message || 'Could not delete trade. Please try again.', 'error', { dedupeKey: 'trade-delete-err' });
    }
  };

  const handleExportPDF = async () => {
    if (exportingPdf) return;
    try {
      setExportingPdf(true);
      let tradesToExport = [];
      try {
        const res = await api.getAllTradesForExport({
          sortBy,
          order,
          search: debouncedSearch.trim() || undefined,
          timeframe: filters.timeframe || undefined,
          session: filters.session || undefined,
          result: filters.result || undefined,
          setupRating: filters.setupRating || undefined,
          emotion: filters.emotion || undefined,
          todayDate: getLocalTodayDateString()
        });
        if (res?.success && Array.isArray(res.trades) && res.trades.length > 0) {
          tradesToExport = res.trades;
        }
      } catch (e) {
        console.warn('API fetch for PDF export failed:', e);
      }

      if (!tradesToExport || tradesToExport.length === 0) {
        if (pool && pool.length > 0) {
          tradesToExport = pool.filter(t => matchesStructuredTradeFilters(t, filters));
        }
      }
      if (!tradesToExport || tradesToExport.length === 0) {
        tradesToExport = pool.length > 0 ? pool : masterTrades.length > 0 ? masterTrades : trades;
      }

      exportTradeHistoryPDF({
        trades: tradesToExport || [],
        user,
        options: {
          currency
        }
      });
    } catch (err) {
      showToast(err.message || 'Failed to generate PDF export.', 'error', { dedupeKey: 'table-pdf-err' });
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportCSV = async () => {
    if (exportingCsv) return;
    try {
      setExportingCsv(true);
      await api.exportTradesCSV();
      showToast('CSV ledger exported cleanly.', 'success', { dedupeKey: 'table-csv-ok' });
    } catch (err) {
      showToast(err?.message || 'Failed to export CSV ledger.', 'error', { dedupeKey: 'table-csv-err' });
    } finally {
      setExportingCsv(false);
    }
  };

  const handleCheckDuplicates = async () => {
    if (checkingDuplicates) return;
    try {
      setCheckingDuplicates(true);
      const res = await api.getSuspectedDuplicates();
      if (res?.success) {
        setSuspectedDuplicates(res.duplicateGroups || []);
        if (!res.duplicateGroups?.length) {
          showToast('No suspected duplicate executions found.', 'success', { dedupeKey: 'dup-check-clean' });
        }
      }
    } catch (err) {
      showToast(err?.message || 'Could not inspect duplicates right now.', 'error', { dedupeKey: 'dup-check-err' });
    } finally {
      setCheckingDuplicates(false);
    }
  };

  return (
    <div className={`dashboard-panel poppins-page database-ledger-page ${isFullScreen ? 'fullscreen-ledger-panel' : ''}`}>
      {fetchError && (
        <div className="tj-data-banner tj-data-banner-error" role="alert">
          <div className="tj-data-banner-left">
            <AlertTriangle size={16} style={{ flexShrink: 0 }} />
            <span>{fetchError}</span>
          </div>
          <button
            type="button"
            className="tj-data-banner-retry"
            onClick={fetchTrades}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
            <span>{loading ? 'Retrying...' : 'Retry'}</span>
          </button>
        </div>
      )}
      {/* Header & Search Bar */}
      <div className="panel-header ledger-panel-header">
        <div className="ledger-title-group">
          <h3 className="ledger-main-title">{title}</h3>
          <p className="ledger-subtitle">
            {totalCount} total audited executions in database
          </p>
        </div>

        <div className="ledger-header-controls">
          <div className="ledger-search-box">
            <Search size={15} className="search-icon" />
            <input
              type="text"
              placeholder="Search ticker, level, notes..."
              value={search}
              onChange={e => { setSearch(e.target.value); setPage(1); }}
            />
            {search && (
              <button
                type="button"
                className="btn-ghost search-clear-btn"
                onClick={() => setSearch('')}
                aria-label="Clear search input"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <div className="ledger-view-switcher">
            <button
              type="button"
              className={layoutMode === 'table' ? 'btn-primary' : 'btn-ghost'}
              onClick={() => setLayoutMode('table')}
              title="Table Ledger View"
            >
              <List size={14} />
              <span>Ledger</span>
            </button>
            <button
              type="button"
              className={layoutMode === 'gallery' ? 'btn-primary' : 'btn-ghost'}
              onClick={() => setLayoutMode('gallery')}
              title="Visual Chart Gallery View"
            >
              <LayoutGrid size={14} />
              <span>Visual Gallery</span>
            </button>
          </div>

          <button
            type="button"
            className="btn-secondary ledger-pdf-btn"
            onClick={handleExportPDF}
            disabled={exportingPdf}
            title="Download full audited trade history as PDF with proper columns & rows"
          >
            <FileText size={15} />
            <span>{exportingPdf ? 'Preparing...' : 'Download PDF'}</span>
          </button>

          <button
            type="button"
            className="btn-secondary ledger-pdf-btn ledger-csv-btn"
            onClick={handleExportCSV}
            disabled={exportingCsv}
            title="Export complete trade journal as CSV"
          >
            <Download size={15} />
            <span>{exportingCsv ? 'Exporting...' : 'CSV'}</span>
          </button>

          <button
            type="button"
            className="btn-secondary ledger-pdf-btn ledger-dup-btn"
            onClick={handleCheckDuplicates}
            disabled={checkingDuplicates}
            title="Inspect suspected duplicate records without deleting any trades"
          >
            <CopyCheck size={15} />
            <span>{checkingDuplicates ? 'Scanning...' : 'Duplicates'}</span>
          </button>
        </div>
      </div>

      {/* Non-Destructive Suspected Duplicate Review Banner */}
      {Array.isArray(suspectedDuplicates) && suspectedDuplicates.length > 0 && (
        <div className="tj-data-banner ledger-duplicate-banner" role="region" aria-label="Suspected Duplicates Review" style={{ marginBottom: '14px', flexDirection: 'column', alignItems: 'stretch', gap: '8px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <span style={{ fontWeight: '500', fontSize: '0.84rem' }}>
              Suspected Duplicate Groups Detected ({suspectedDuplicates.length}) — No trades were auto-deleted. Please review before making any changes.
            </span>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => setSuspectedDuplicates(null)}
              style={{ padding: '4px 8px', fontSize: '0.76rem' }}
            >
              Dismiss
            </button>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', fontSize: '0.78rem' }}>
            {suspectedDuplicates.slice(0, 6).map((grp, idx) => (
              <span key={idx} className="ledger-dup-chip">
                {grp._id?.instrument} • {grp._id?.date} {grp._id?.time} ({grp._id?.direction}) × {grp.count}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Cascading Filter Dropdown & Active Filter Summary */}
      <div className="ledger-filter-toolbar">
        <div
          className="ledger-filter-dropdown-wrap"
          ref={filterDropdownRef}
          onMouseLeave={() => {
            if (isFinePointerDevice()) setOpenSubmenuKey(null);
          }}
        >
          <button
            type="button"
            className={`ledger-filter-trigger ${isFilterMenuOpen || hasActiveFilters ? 'active' : ''}`}
            onClick={() => {
              setIsFilterMenuOpen(prev => {
                const next = !prev;
                if (!next) setOpenSubmenuKey(null);
                return next;
              });
            }}
            aria-expanded={isFilterMenuOpen}
            aria-haspopup="menu"
          >
            <Filter size={14} />
            <span>Filters</span>
            {hasActiveFilters && (
              <span className="ledger-filter-trigger-badge">{activeFilterEntries.length}</span>
            )}
            <ChevronDown size={14} className={`ledger-filter-trigger-chevron ${isFilterMenuOpen ? 'open' : ''}`} />
          </button>

          {isFilterMenuOpen && (
            <div className="ledger-filter-menu" role="menu" aria-label="Trade filter categories">
              {LEDGER_FILTER_GROUPS.map((group) => {
                const isSubOpen = openSubmenuKey === group.key;
                const selectedVal = filters[group.key];
                const selectedOption = selectedVal
                  ? group.options.find(o => o.value === selectedVal)
                  : null;
                const groupCounts = structuredCounts[group.key] || {};

                return (
                  <div
                    key={group.key}
                    className={`ledger-filter-category-item ${isSubOpen ? 'open' : ''}`}
                    onMouseEnter={() => {
                      if (isFinePointerDevice()) setOpenSubmenuKey(group.key);
                    }}
                  >
                    <button
                      type="button"
                      className={`ledger-filter-category-btn ${selectedVal ? 'has-selection' : ''} ${isSubOpen ? 'open' : ''}`}
                      aria-expanded={isSubOpen}
                      aria-haspopup="menu"
                      onClick={() => {
                        if (isFinePointerDevice()) {
                          setOpenSubmenuKey(group.key);
                        } else {
                          setOpenSubmenuKey(prev => (prev === group.key ? null : group.key));
                        }
                      }}
                    >
                      <span className="ledger-cat-label">{group.label}</span>
                      <span className="ledger-cat-right">
                        {selectedOption && (
                          <span className="ledger-cat-selected-tag">{selectedOption.label}</span>
                        )}
                        <ChevronRight size={14} className={`ledger-cat-arrow ${isSubOpen ? 'rotated' : ''}`} />
                      </span>
                    </button>

                    {isSubOpen && (
                      <div className="ledger-filter-submenu" role="menu" aria-label={`${group.label} options`}>
                        {group.options.map((opt) => {
                          const isSelected = selectedVal === opt.value;
                          const optCount = groupCounts[opt.value] ?? 0;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              role="menuitemradio"
                              aria-checked={isSelected}
                              className={`ledger-submenu-item ${isSelected ? 'selected' : ''}`}
                              onClick={() => handleSelectSubFilter(group.key, opt.value)}
                            >
                              <span className="ledger-sub-left">
                                <span className={`ledger-sub-check ${isSelected ? 'visible' : ''}`}>
                                  <Check size={12} />
                                </span>
                                <span>{opt.label}</span>
                              </span>
                              <span className="ledger-sub-count">{optCount}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}

              <div className="ledger-filter-menu-footer">
                <button
                  type="button"
                  className="ledger-filter-reset-menu-btn"
                  onClick={handleResetAllFilters}
                  disabled={!hasActiveFilters}
                >
                  <span>All Trades</span>
                  <span className="ledger-sub-count">{structuredCounts.all ?? pool.length}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Active Filter Indicator Chips */}
        <div className="ledger-active-chips">
          {!hasActiveFilters ? (
            <span className="ledger-all-trades-badge">
              <span>All Trades</span>
              <span className="ledger-sub-count">{structuredCounts.all ?? pool.length}</span>
            </span>
          ) : (
            <>
              {activeFilterEntries.map(entry => (
                <button
                  key={entry.key}
                  type="button"
                  className="ledger-active-chip"
                  onClick={() => handleClearSingleFilter(entry.key)}
                  title={`Clear ${entry.groupLabel}: ${entry.label}`}
                >
                  <span className="chip-group">{entry.groupLabel}:</span>
                  <span className="chip-val">{entry.label}</span>
                  <X size={12} className="chip-close" />
                </button>
              ))}
              <button
                type="button"
                className="ledger-clear-all-btn"
                onClick={handleResetAllFilters}
              >
                Reset
              </button>
            </>
          )}
        </div>
      </div>

      {/* Visual Presentation: Table Ledger OR Visual Gallery */}
      {layoutMode === 'gallery' ? (
        <div style={{ marginBottom: '24px' }}>
          {loading ? (
            <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>Querying MongoDB ledger...</div>
          ) : trades.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-muted)', background: 'var(--bg-card)', borderRadius: '12px', border: '1px solid var(--border-subtle)' }}>
              <p style={{ margin: 0, fontSize: '0.92rem', color: '#94a3b8' }}>No trade records match your filter criteria.</p>
            </div>
          ) : (
            <div className="gallery-grid">
              {trades.map(trade => {
                const tradeImages = getTradeImages(trade);
                const hasImg = tradeImages.length > 0;
                const normRes = normalizeTradeResult(trade);
                const isWin = normRes === 'WIN';
                const isLoss = normRes === 'LOSS';
                const effR = getTradeR(trade);
                const effPips = getTradePips(trade);
                return (
                  <div
                    key={trade._id}
                    onClick={() => openTradeDetails(trade)}
                    className="gallery-trade-card"
                  >
                    {/* Chart Banner */}
                    <div className="gallery-chart-box">
                      {hasImg ? (
                        <>
                          <img
                            src={tradeImages[0]}
                            alt={trade.tradeName}
                            className="gallery-chart-img"
                          />
                          {tradeImages.length > 1 && (
                            <span style={{
                              position: 'absolute',
                              bottom: '8px',
                              left: '8px',
                              background: 'rgba(3, 6, 11, 0.85)',
                              border: '1px solid var(--border-bright)',
                              color: 'var(--accent-cyan)',
                              fontSize: '0.68rem',
                              fontWeight: '500',
                              padding: '2px 8px',
                              borderRadius: 'var(--radius-pill)',
                              backdropFilter: 'blur(6px)',
                              zIndex: 2,
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px'
                            }}>
                              <Camera size={11} /> {tradeImages.length} Charts
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveChartTrade(trade);
                              setActiveChartImageIndex(0);
                            }}
                            title="Click to view charts"
                            className="gallery-view-chart-btn"
                          >
                            <Maximize2 size={12} /> View {tradeImages.length > 1 ? `${tradeImages.length} Charts` : 'Chart'}
                          </button>
                        </>
                      ) : (
                        <div
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveChartTrade(trade);
                            setActiveChartImageIndex(0);
                          }}
                          className="gallery-chart-empty"
                        >
                          <div className="gallery-empty-icon-wrap">
                            <Camera size={16} />
                            <Plus size={12} strokeWidth={3} />
                          </div>
                          <span className="gallery-empty-label">+ Add Chart (up to 3)</span>
                        </div>
                      )}

                      {/* Result Badge */}
                      <div className="gallery-badge-result">
                        <span className={`badge ${isWin ? 'badge-win' : isLoss ? 'badge-loss' : 'badge-be'}`}>
                          {normRes} {formatR(effR)}
                        </span>
                      </div>

                      {/* Setup Quality Pill */}
                      <div className="gallery-badge-grade">
                        <span className={`pill-grade ${(trade.setupRating || '').toLowerCase().replace(/[^a-z]/g, '')}`}>
                          {trade.setupRating}
                        </span>
                      </div>
                    </div>

                    {/* Card Content */}
                    <div className="gallery-card-content">
                      <div>
                        <div className="gallery-card-header">
                          <strong className="gallery-instrument">
                            {trade.instrument}
                          </strong>
                          <span className="gallery-datetime">
                            {trade.date} {trade.time}
                          </span>
                        </div>
                        <p className="gallery-trade-title" title={trade.tradeName}>
                          {trade.tradeName}
                        </p>
                      </div>

                      {/* Metrics Bar */}
                      <div className="gallery-metrics-bar">
                        <div className="gallery-metric-cell">
                          <span className="gallery-metric-label">P&L</span>
                          <strong className={`gallery-metric-value ${isWin ? 'metric-win' : isLoss ? 'metric-loss' : 'metric-muted'}`}>
                            {formatPnL(trade)}
                          </strong>
                        </div>
                        <div className="gallery-metric-cell">
                          <span className="gallery-metric-label">PIPS</span>
                          <strong className="gallery-metric-value metric-pips">
                            {effPips}
                          </strong>
                        </div>
                        <div className="gallery-metric-cell">
                          <span className="gallery-metric-label">DISCIPLINE</span>
                          <strong className={`gallery-metric-value ${trade.disciplineScore >= 75 ? 'metric-win' : 'metric-warn'}`}>
                            {trade.disciplineScore}/100
                          </strong>
                        </div>
                      </div>

                      {/* Notes snippet */}
                      {trade.notes && (
                        <p className="gallery-trade-notes">
                          {trade.notes}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Table View (Desktop / Tablet with smooth horizontal scroll) + Compact Expandable Cards on Small Screens */
        <>
          <div className="ledger-mobile-cards" role="list">
            {loading ? (
              <div style={{ textAlign: 'center', padding: '28px', color: 'var(--text-muted)' }}>Querying MongoDB ledger...</div>
            ) : trades.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '32px 16px', color: 'var(--text-muted)' }}>
                <p style={{ margin: 0, fontSize: '0.9rem' }}>No trade records match your filter criteria.</p>
              </div>
            ) : (
              trades.map((trade) => {
                const tradeId = trade._id || trade.id;
                const normRes = normalizeTradeResult(trade);
                const side = getTradeDisplaySide(trade);
                const effR = getTradeR(trade);
                const effPips = getTradePips(trade);
                const tradeImages = getTradeImages(trade);
                const isExpanded = Boolean(expandedCardIds[tradeId]);
                const isSwitching = updatingDirectionId === tradeId;

                return (
                  <div
                    key={tradeId}
                    role="listitem"
                    className="ledger-mobile-card"
                    onClick={() => openTradeDetails(trade)}
                  >
                    <div className="ledger-mobile-card-top">
                      <div className="ledger-mobile-card-ident">
                        <span className="ledger-mobile-ticker">{trade.instrument}</span>
                        <button
                          type="button"
                          className={`badge ${side === 'Sell' ? 'badge-loss' : 'badge-win'} ledger-side-toggle`}
                          onClick={(e) => handleToggleDirection(trade, e)}
                          disabled={isSwitching}
                          title="Tap to switch BUY / SELL"
                        >
                          {isSwitching ? '...' : (side === 'Sell' ? '▼ SELL' : '▲ BUY')}
                        </button>
                        <span className={`badge ${normRes === 'WIN' ? 'badge-win' : normRes === 'LOSS' ? 'badge-loss' : 'badge-be'}`}>
                          {normRes}
                        </span>
                      </div>
                      <div className="ledger-mobile-pnl-wrap">
                        <span
                          className="ledger-mobile-pnl"
                          style={{ color: normRes === 'WIN' ? 'var(--profit)' : normRes === 'LOSS' ? 'var(--loss)' : 'var(--text-muted)' }}
                        >
                          {formatPnL(trade)}
                        </span>
                        <span
                          className="ledger-mobile-r"
                          style={{ color: effR >= 0 ? 'var(--profit)' : 'var(--loss)' }}
                        >
                          {formatR(effR)}
                        </span>
                      </div>
                    </div>

                    <div className="ledger-mobile-card-sub">
                      <span className="ledger-mobile-name">{trade.tradeName}</span>
                      <span className="ledger-mobile-date">{trade.date} {trade.time}</span>
                    </div>

                    <div className="ledger-mobile-card-actions" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="btn-ghost ledger-mobile-action-btn"
                        onClick={() => {
                          setActiveChartTrade(trade);
                          setActiveChartImageIndex(0);
                        }}
                      >
                        <Camera size={14} />
                        <span>{tradeImages.length > 0 ? `Chart (${tradeImages.length})` : '+ Chart'}</span>
                      </button>
                      <button
                        type="button"
                        className="btn-ghost ledger-mobile-action-btn"
                        onClick={(e) => toggleMobileCardExpand(tradeId, e)}
                        aria-expanded={isExpanded}
                      >
                        {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        <span>{isExpanded ? 'Hide Details' : 'Details'}</span>
                      </button>
                      <button
                        type="button"
                        className="btn-ghost ledger-mobile-action-btn ledger-mobile-delete-btn"
                        onClick={(e) => handleDelete(tradeId, e)}
                        aria-label="Delete trade"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>

                    {isExpanded && (
                      <div className="ledger-mobile-card-expanded" onClick={(e) => e.stopPropagation()}>
                        <div className="ledger-mobile-detail-grid">
                          <div><span>Session</span><strong>{trade.session || '-'}</strong></div>
                          <div><span>Setup Grade</span><strong>{trade.setupRating || '-'}</strong></div>
                          <div><span>Pips</span><strong>{effPips}</strong></div>
                          <div><span>Macro Bias</span><strong>{trade.bias || '-'}</strong></div>
                          <div><span>Discipline</span><strong>{trade.disciplineScore ?? 0}/100</strong></div>
                          <div><span>Emotion</span><strong>{trade.emotion || '-'}</strong></div>
                        </div>
                        {trade.notes && (
                          <p className="ledger-mobile-expanded-notes">{trade.notes}</p>
                        )}
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ width: '100%', minHeight: '40px', marginTop: '8px', justifyContent: 'center' }}
                          onClick={() => openTradeDetails(trade)}
                        >
                          <Eye size={14} />
                          <span>Open Full Trade Audit</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="table-responsive ledger-desktop-table-wrap">
            <table>
              <thead>
                <tr>
                  <th style={{ width: '58px', textAlign: 'center' }}>Chart</th>
                  <th onClick={() => handleSort('tradeName')} style={{ cursor: 'pointer' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      Trade Identifier <ArrowUpDown size={12} />
                    </span>
                  </th>
                  <th onClick={() => handleSort('date')} style={{ cursor: 'pointer' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      Timestamp <ArrowUpDown size={12} />
                    </span>
                  </th>
                  <th onClick={() => handleSort('instrument')} style={{ cursor: 'pointer' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      Ticker <ArrowUpDown size={12} />
                    </span>
                  </th>
                  <th>Side</th>
                  <th>Session</th>
                  <th>Setup Quality</th>
                  <th onClick={() => handleSort('takeProfitUSD')} style={{ cursor: 'pointer' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      P&amp;L ({symbol}) <ArrowUpDown size={12} />
                    </span>
                  </th>
                  <th onClick={() => handleSort('rResult')} style={{ cursor: 'pointer' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      Net R <ArrowUpDown size={12} />
                    </span>
                  </th>
                  <th>Pips</th>
                  <th>Discipline</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan="12" style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>Querying MongoDB ledger...</td></tr>
                ) : trades.length === 0 ? (
                  <tr>
                    <td colSpan="12" style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-muted)' }}>
                      <p style={{ margin: 0, fontSize: '0.92rem', color: '#94a3b8' }}>No trade records match your filter criteria.</p>
                    </td>
                  </tr>
                ) : (
                  trades.map(trade => {
                    const normRes = normalizeTradeResult(trade);
                    const side = getTradeDisplaySide(trade);
                    const effR = getTradeR(trade);
                    const effPips = getTradePips(trade);
                    const isSwitching = updatingDirectionId === trade._id;
                    return (
                      <tr
                        key={trade._id}
                        onClick={() => openTradeDetails(trade)}
                        style={{ cursor: 'pointer' }}
                      >
                        {/* Dedicated Chart Column: Only chart view or add icon */}
                        <td style={{ width: '58px', padding: '6px 8px', textAlign: 'center' }}>
                          {(() => {
                            const tradeImages = getTradeImages(trade);
                            if (tradeImages.length > 0) {
                              return (
                                <div
                                  className="table-chart-thumb"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setActiveChartTrade(trade);
                                    setActiveChartImageIndex(0);
                                  }}
                                  title={tradeImages.length > 1 ? `${tradeImages.length} chart images attached • Click to view all` : 'Click to view chart'}
                                >
                                  <img
                                    src={tradeImages[0]}
                                    alt="Trade Chart"
                                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                                  />
                                  {tradeImages.length > 1 && (
                                    <span className="table-chart-count-badge">
                                      {tradeImages.length}
                                    </span>
                                  )}
                                </div>
                              );
                            }
                            return (
                              <div
                                className="table-chart-add-btn"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveChartTrade(trade);
                                  setActiveChartImageIndex(0);
                                }}
                                title="Add chart image (up to 3)"
                              >
                                <Camera size={13} />
                                <Plus size={10} strokeWidth={3} />
                              </div>
                            );
                          })()}
                        </td>

                        <td style={{ color: 'var(--text-white)' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                            <span>{trade.tradeName}</span>
                            {trade.isFromMT5 && (
                              <span style={{
                                fontSize: '0.62rem',
                                fontWeight: '500',
                                padding: '1px 5px',
                                borderRadius: '4px',
                                background: 'rgba(14, 165, 233, 0.15)',
                                color: 'var(--accent-cyan)',
                                border: '1px solid rgba(14, 165, 233, 0.3)'
                              }}>
                                MT5 #{trade.mt5PositionId || ''}
                              </span>
                            )}
                            {trade.mt5DataChanged && (
                              <span style={{
                                fontSize: '0.60rem',
                                fontWeight: '500',
                                padding: '1px 4px',
                                borderRadius: '4px',
                                background: 'rgba(245, 158, 11, 0.15)',
                                color: 'var(--warning)',
                                border: '1px solid rgba(245, 158, 11, 0.3)'
                              }}>
                                Adjusted
                              </span>
                            )}
                            {(trade.integrityStatus === 'TAMPERED' || trade.integrityStatus === 'UNVERIFIED') && (
                              <span
                                title="Cryptographic integrity verification failed. Excluded from trusted analytics."
                                style={{
                                  fontSize: '0.60rem',
                                  fontWeight: '600',
                                  padding: '1px 5px',
                                  borderRadius: '4px',
                                  background: 'rgba(239, 68, 68, 0.16)',
                                  color: '#ef4444',
                                  border: '1px solid rgba(239, 68, 68, 0.38)'
                                }}
                              >
                                {trade.integrityStatus === 'TAMPERED' ? 'Tampered' : 'Unverified'}
                              </span>
                            )}
                          </div>
                        </td>
                        <td style={{ color: 'var(--text-secondary)', fontSize: '0.82rem' }}>{trade.date} {trade.time}</td>
                        <td>
                          <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-cyan)' }}>
                            {trade.instrument}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className={`badge ${side === 'Sell' ? 'badge-loss' : 'badge-win'} ledger-side-toggle`}
                            onClick={(e) => handleToggleDirection(trade, e)}
                            disabled={isSwitching}
                            title="Click to toggle BUY / SELL"
                            style={{ fontSize: '0.72rem', padding: '2px 7px', fontWeight: '400', letterSpacing: '0.02em', cursor: 'pointer', border: 'none' }}
                          >
                            {isSwitching ? '...' : (side === 'Sell' ? '▼ SELL' : '▲ BUY')}
                          </button>
                        </td>
                        <td>{trade.session}</td>
                        <td>
                          <span className={`pill-grade ${(trade.setupRating || '').toLowerCase().replace(/[^a-z]/g, '')}`}>
                            {trade.setupRating}
                          </span>
                        </td>
                        <td style={{ fontFamily: 'var(--font-mono)', fontWeight: '500', color: normRes === 'WIN' ? 'var(--profit)' : normRes === 'LOSS' ? 'var(--loss)' : 'var(--text-muted)' }}>
                          {(normRes === 'PENDING' || normRes === 'DRAFT') ? (
                            <span className="badge badge-be">{normRes}</span>
                          ) : formatPnL(trade)}
                        </td>
                        <td style={{ fontFamily: 'var(--font-mono)', color: effR >= 0 ? 'var(--profit)' : 'var(--loss)' }}>
                          {formatR(effR)}
                        </td>
                        <td style={{ fontFamily: 'var(--font-mono)' }}>{effPips}</td>
                        <td>
                          <span style={{ fontSize: '0.82rem', fontFamily: 'var(--font-mono)', color: trade.disciplineScore >= 75 ? 'var(--profit)' : 'var(--warning)' }}>
                            {trade.disciplineScore}/100
                          </span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <button
                            className="btn-ghost"
                            onClick={(e) => handleDelete(trade._id, e)}
                            style={{ padding: '6px', color: 'var(--text-muted)' }}
                            title="Delete Trade"
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Pagination Footer */}
      <div className="ledger-pagination-footer">
        <span className="ledger-pagination-info">
          Displaying page {page} of {totalPages} ({totalCount} verified records)
        </span>
        <div className="ledger-pagination-btns">
          <button
            className="btn-secondary"
            disabled={page <= 1}
            onClick={() => setPage(p => Math.max(1, p - 1))}
          >
            <ChevronLeft size={16} />
            <span>Previous</span>
          </button>
          <button
            className="btn-secondary"
            disabled={page >= totalPages}
            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
          >
            <span>Next</span>
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      {/* Trade Detail Slide-Over Modal */}
      {selectedTrade && (
        <div className="modal-overlay" onClick={() => setSelectedTrade(null)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '680px' }}>
            <div className="modal-header">
              <div style={{ flex: 1 }}>
                <h3 style={{ fontSize: '1.25rem' }}>{selectedTrade.tradeName}</h3>
                {isEditingMeta ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', marginTop: '8px' }}>
                    <input
                      type="text"
                      aria-label="Pair"
                      value={editedInstrument}
                      onChange={e => setEditedInstrument(e.target.value)}
                      placeholder="Pair (e.g. GOLD)"
                      style={{
                        width: '120px',
                        padding: '5px 8px',
                        borderRadius: '6px',
                        border: '1px solid var(--border-color)',
                        background: 'var(--bg-secondary)',
                        color: 'var(--text-primary)',
                        fontSize: '0.8rem'
                      }}
                    />
                    <input
                      type="date"
                      aria-label="Trade Date"
                      value={editedDate}
                      onChange={e => setEditedDate(e.target.value)}
                      style={{
                        padding: '5px 8px',
                        borderRadius: '6px',
                        border: '1px solid var(--border-color)',
                        background: 'var(--bg-secondary)',
                        color: 'var(--text-primary)',
                        fontSize: '0.8rem'
                      }}
                    />
                    <input
                      type="time"
                      aria-label="Trade Time"
                      value={editedTime}
                      onChange={e => setEditedTime(e.target.value)}
                      style={{
                        padding: '5px 8px',
                        borderRadius: '6px',
                        border: '1px solid var(--border-color)',
                        background: 'var(--bg-secondary)',
                        color: 'var(--text-primary)',
                        fontSize: '0.8rem'
                      }}
                    />
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={savingMeta}
                      onClick={handleSaveTradeMeta}
                      style={{ padding: '5px 10px', fontSize: '0.76rem' }}
                    >
                      {savingMeta ? 'Saving...' : 'Save'}
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={savingMeta}
                      onClick={() => setIsEditingMeta(false)}
                      style={{ padding: '5px 10px', fontSize: '0.76rem' }}
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', marginTop: '3px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span>{selectedTrade.date} at {selectedTrade.time} • {selectedTrade.instrument} ({selectedTrade.session})</span>
                    {!user?.isDemo && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditedInstrument(selectedTrade.instrument || '');
                          setEditedDate(selectedTrade.date || '');
                          setEditedTime(selectedTrade.time || '00:00');
                          setIsEditingMeta(true);
                        }}
                        style={{
                          background: 'transparent',
                          border: '1px solid var(--border-color)',
                          borderRadius: '6px',
                          padding: '2px 7px',
                          fontSize: '0.72rem',
                          color: 'var(--text-secondary)',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px'
                        }}
                      >
                        <Edit3 size={11} /> Edit Pair / Date / Time
                      </button>
                    )}
                  </p>
                )}
              </div>
              <button className="btn-close" onClick={() => setSelectedTrade(null)}>
                <X size={20} />
              </button>
            </div>

            {/* Quick Metrics */}
            {(() => {
              const normModalRes = normalizeTradeResult(selectedTrade);
              const effModalR = getTradeR(selectedTrade);
              const modalSide = getTradeDisplaySide(selectedTrade);
              const isSwitchingModal = updatingDirectionId === (selectedTrade._id || selectedTrade.id);
              return (
                <>
                  <div className="detail-stat-grid">
                    <div className="detail-stat-card">
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: '400' }}>PnL Return</span>
                      <p style={{ fontSize: '1.15rem', fontWeight: '500', color: normModalRes === 'WIN' ? 'var(--profit)' : normModalRes === 'LOSS' ? 'var(--loss)' : 'var(--text-muted)' }}>
                        {normModalRes} ({formatR(effModalR)}) • {formatPnL(selectedTrade)}
                      </p>
                    </div>

                    <div className="detail-stat-card">
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: '400' }}>Discipline Audit</span>
                      <p style={{ fontSize: '1.3rem', fontWeight: '500', color: selectedTrade.disciplineScore >= 75 ? 'var(--profit)' : 'var(--warning)' }}>
                        {selectedTrade.disciplineScore}/100 ({selectedTrade.tradeGrade})
                      </p>
                    </div>

                    <div className="detail-stat-card">
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: '400' }}>Setup & Emotion</span>
                      <p className="detail-stat-white-text" style={{ fontSize: '1.15rem', fontWeight: '500', color: 'var(--text-white)' }}>
                        {selectedTrade.setupRating} • {selectedTrade.emotion}
                      </p>
                    </div>
                  </div>

                  {/* Comprehensive Execution Breakdown */}
                  <div className="detail-breakdown-card detail-breakdown-grid">
                    <p>
                      <strong>Trade Side:</strong>{' '}
                      <button
                        type="button"
                        disabled={isSwitchingModal}
                        onClick={(e) => handleToggleDirection(selectedTrade, e)}
                        title="Click to toggle BUY / SELL (preserves macro bias)"
                        style={{
                          background: 'none',
                          border: 'none',
                          cursor: 'pointer',
                          padding: 0,
                          marginLeft: '4px'
                        }}
                      >
                        <span className={`badge ${modalSide === 'Sell' ? 'badge-loss' : 'badge-win'}`} style={{ cursor: 'pointer', padding: '3px 8px' }}>
                          {isSwitchingModal
                            ? 'Updating...'
                            : (modalSide === 'Sell' ? '▼ SELL (Click to switch)' : '▲ BUY (Click to switch)')}
                        </span>
                      </button>
                    </p>
                    <p><strong>Macro Bias:</strong> <span style={{ color: 'var(--text-secondary)' }}>{selectedTrade.bias || 'Bullish'}</span></p>
                    <p><strong>Session:</strong> <span style={{ color: 'var(--text-secondary)' }}>{selectedTrade.session}</span></p>
                    <p><strong>Technical Level:</strong> <span style={{ color: 'var(--text-secondary)' }}>{selectedTrade.levelTraded || '-'}</span></p>
                    <p><strong>Entry Trigger:</strong> <span style={{ color: 'var(--text-secondary)' }}>{selectedTrade.entryType}</span></p>
                    <p><strong>Take Profit ({currency}):</strong> <span style={{ color: 'var(--profit)', fontFamily: 'var(--font-mono)', fontWeight: '500' }}>
                      {(() => {
                        let tp = selectedTrade.takeProfit ?? selectedTrade.takeProfitUSD;
                        if (!tp) {
                          try {
                            const overrides = JSON.parse(localStorage.getItem('tradejourn_tp_overrides') || '{}');
                            tp = overrides[selectedTrade._id] || overrides[`${selectedTrade.tradeName}_${selectedTrade.date}_${selectedTrade.time || '00:00'}`] || overrides[`${selectedTrade.date}_${selectedTrade.time || '00:00'}`];
                          } catch (e) { }
                        }
                        return format(tp || 0, { showSign: false, decimals: currency === 'JPY' ? 0 : 2 });
                      })()}
                    </span></p>
                    <p><strong>Market Regime:</strong> <span style={{ color: 'var(--text-secondary)' }}>{selectedTrade.marketCondition}</span></p>
                    <p><strong>Early Exit Catalyst:</strong> <span style={{ color: 'var(--text-secondary)' }}>{selectedTrade.reasonEarlyExit}</span></p>
                    <p><strong>Mistakes Recorded:</strong> <span style={{ color: '#ff6685' }}>{(selectedTrade.mistakes || []).join(', ') || 'None (Clean Execution)'}</span></p>
                  </div>
                </>
              );
            })()}

            {/* Notes Section */}
            <div className="detail-notes-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <p className="detail-notes-title">
                    Trader Execution Notes
                  </p>
                  {selectedTrade.notes && (
                    <span className="detail-notes-badge">
                      Logged
                    </span>
                  )}
                </div>

                {!isEditingNotes && (
                  <button
                    type="button"
                    className="detail-notes-action-btn"
                    onClick={() => {
                      setEditedNotes(selectedTrade.notes || '');
                      setIsEditingNotes(true);
                    }}
                  >
                    <Edit3 size={13} /> {selectedTrade.notes ? 'Edit Notes' : '+ Add Note'}
                  </button>
                )}
              </div>

              {isEditingNotes ? (
                <div style={{ marginTop: '8px' }}>
                  <textarea
                    className="detail-notes-textarea"
                    value={editedNotes}
                    onChange={(e) => setEditedNotes(e.target.value)}
                    placeholder="Enter your post-trade execution analysis, emotional state, psychology notes, or lessons learned..."
                    rows={4}
                    autoFocus
                  />
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '10px' }}>
                    <button
                      type="button"
                      className="detail-notes-cancel-btn"
                      onClick={() => setIsEditingNotes(false)}
                      disabled={savingNotes}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="detail-notes-save-btn"
                      onClick={handleSaveNotes}
                      disabled={savingNotes}
                    >
                      <Check size={14} /> {savingNotes ? 'Saving...' : 'Save Notes'}
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  {selectedTrade.notes ? (
                    <p className="detail-notes-content-text">
                      {selectedTrade.notes}
                    </p>
                  ) : (
                    <div
                      className="detail-notes-empty-box"
                      onClick={() => {
                        setEditedNotes('');
                        setIsEditingNotes(true);
                      }}
                    >
                      <p className="detail-notes-empty-text">
                        No execution notes entered for this trade.
                      </p>
                      <span className="detail-notes-empty-action">
                        <Plus size={13} /> Click here to add post-trade execution notes
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Chart Screenshot & Technical Execution Card */}
            <div className="detail-chart-card" style={{ marginTop: '16px', padding: '16px', borderRadius: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Camera size={16} className="detail-chart-icon" style={{ color: 'var(--accent-cyan)' }} />
                  <span className="detail-chart-title" style={{ fontSize: '0.78rem', color: 'var(--accent-cyan)', textTransform: 'uppercase', fontWeight: '600' }}>
                    Technical Charts & Screenshots
                  </span>
                  <span style={{
                    fontSize: '0.68rem',
                    background: getTradeImages(selectedTrade).length === 3 ? 'rgba(0, 245, 155, 0.15)' : 'rgba(0, 210, 255, 0.15)',
                    color: getTradeImages(selectedTrade).length === 3 ? 'var(--profit)' : 'var(--accent-cyan)',
                    padding: '2px 8px',
                    borderRadius: 'var(--radius-pill)',
                    fontWeight: '500'
                  }}>
                    {getTradeImages(selectedTrade).length}/3 IMAGES
                  </span>
                </div>

                <div style={{ display: 'flex', gap: '8px' }}>
                  <input
                    type="file"
                    ref={detailFileInputRef}
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={e => e.target.files?.[0] && handleUpdateTradeImage(e.target.files[0])}
                  />
                  {getTradeImages(selectedTrade).length < 3 && (
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ fontSize: '0.74rem', padding: '4px 10px', display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--accent-cyan)' }}
                      onClick={() => detailFileInputRef.current?.click()}
                      disabled={updatingImage}
                    >
                      <UploadCloud size={13} /> {updatingImage ? 'Attaching...' : `+ Attach Chart (${3 - getTradeImages(selectedTrade).length} left)`}
                    </button>
                  )}
                </div>
              </div>

              {(() => {
                const detailImages = getTradeImages(selectedTrade);
                if (detailImages.length > 0) {
                  return (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px' }}>
                      {detailImages.map((imgUrl, idx) => (
                        <div
                          key={idx}
                          style={{
                            position: 'relative',
                            borderRadius: '8px',
                            overflow: 'hidden',
                            border: '1px solid var(--border-bright)',
                            background: '#04080e',
                            display: 'flex',
                            flexDirection: 'column'
                          }}
                        >
                          <div style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '5px 8px',
                            background: 'rgba(3, 6, 11, 0.9)',
                            borderBottom: '1px solid var(--border-subtle)',
                            fontSize: '0.7rem',
                            color: 'var(--accent-cyan)',
                            fontWeight: '500'
                          }}>
                            <span>Chart {idx + 1}</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveTradeImageAt(idx)}
                              disabled={updatingImage}
                              title="Remove this image"
                              style={{ background: 'none', border: 'none', color: 'var(--loss)', cursor: 'pointer', padding: '2px' }}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>

                          <div
                            style={{
                              height: '130px',
                              position: 'relative',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: 'pointer',
                              background: '#020509'
                            }}
                            onClick={() => {
                              setDetailZoomIndex(idx);
                              setDetailZoom(true);
                            }}
                          >
                            <img
                              src={imgUrl}
                              alt={`Trade Chart ${idx + 1}`}
                              crossOrigin="anonymous"
                              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                            />
                            <div style={{ position: 'absolute', bottom: '6px', right: '6px', background: 'rgba(0,0,0,0.75)', padding: '2px 6px', borderRadius: '4px', fontSize: '0.65rem', color: '#fff', display: 'flex', alignItems: 'center', gap: '3px' }}>
                              <Maximize2 size={11} /> Expand
                            </div>
                          </div>
                        </div>
                      ))}

                      {detailImages.length < 3 && (
                        <div
                          onClick={() => detailFileInputRef.current?.click()}
                          style={{
                            borderRadius: '8px',
                            border: '1.5px dashed var(--border-medium)',
                            background: 'rgba(0, 210, 255, 0.02)',
                            padding: '16px',
                            textAlign: 'center',
                            cursor: 'pointer',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            minHeight: '150px',
                            transition: 'all 0.15s ease'
                          }}
                        >
                          <Camera size={20} style={{ color: 'var(--accent-cyan)', marginBottom: '6px' }} />
                          <strong style={{ fontSize: '0.8rem', color: 'var(--text-white)', marginBottom: '2px' }}>
                            + Add Chart {detailImages.length + 1} of 3
                          </strong>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Click to upload</span>
                        </div>
                      )}
                    </div>
                  );
                }
                return (
                  <div
                    className="detail-chart-empty"
                    onClick={() => detailFileInputRef.current?.click()}
                    style={{
                      borderRadius: '8px',
                      padding: '20px',
                      textAlign: 'center',
                      cursor: 'pointer'
                    }}
                  >
                    <Camera size={22} style={{ color: 'var(--text-muted)', margin: '0 auto 6px', display: 'block' }} />
                    <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: 0 }}>
                      No chart image attached yet. Click to attach up to 3 screenshots.
                    </p>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Lightbox Modal for Detail Zoom with Multi-Image Navigation */}
      {detailZoom && selectedTrade && (
        <div
          className="modal-overlay"
          style={{
            zIndex: 130000,
            padding: 'clamp(8px, 1.5vh, 16px)',
            overflowY: 'auto',
            display: 'flex',
            alignItems: 'safe center',
            justifyContent: 'center',
            boxSizing: 'border-box'
          }}
          onClick={() => {
            setDetailZoom(false);
            setDetailZoomScale(1);
          }}
        >
          {(() => {
            const zoomImages = getTradeImages(selectedTrade);
            const activeImg = zoomImages[detailZoomIndex] || zoomImages[0];
            return (
              <div
                className="chart-preview-modal-card"
                style={{
                  maxWidth: 'min(96vw, 1400px)',
                  maxHeight: '92vh',
                  position: 'relative',
                  background: 'var(--bg-card, #04080e)',
                  padding: '12px 16px',
                  borderRadius: '14px',
                  border: '1px solid var(--border-bright)',
                  boxShadow: '0 20px 50px rgba(0,0,0,0.95)',
                  display: 'flex',
                  flexDirection: 'column',
                  boxSizing: 'border-box',
                  margin: 'auto'
                }}
                onClick={e => e.stopPropagation()}
              >
                <div style={{ flex: '0 0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', minHeight: '32px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '0.85rem', fontWeight: '500', color: 'var(--text-white)' }}>
                      Chart {detailZoomIndex + 1} of {zoomImages.length}
                    </span>
                    {zoomImages.length > 1 && (
                      <div style={{ display: 'flex', gap: '5px' }}>
                        {zoomImages.map((_, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              setDetailZoomIndex(idx);
                              setDetailZoomScale(1);
                            }}
                            style={{
                              width: '24px',
                              height: '24px',
                              borderRadius: '6px',
                              border: '1px solid',
                              borderColor: detailZoomIndex === idx ? 'var(--accent-cyan)' : 'var(--border-subtle)',
                              background: detailZoomIndex === idx ? 'var(--accent-cyan-soft)' : 'rgba(255,255,255,0.05)',
                              color: detailZoomIndex === idx ? 'var(--accent-cyan)' : 'var(--text-muted)',
                              fontSize: '0.72rem',
                              fontWeight: '500',
                              cursor: 'pointer'
                            }}
                          >
                            {idx + 1}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    {/* Zoom In / Out Pill */}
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
                        onClick={() => setDetailZoomScale(prev => Math.max(0.6, +(prev - 0.2).toFixed(1)))}
                        disabled={detailZoomScale <= 0.6}
                        title="Zoom Out (-)"
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: detailZoomScale <= 0.6 ? 'var(--text-dim)' : 'var(--text-secondary)',
                          cursor: detailZoomScale <= 0.6 ? 'not-allowed' : 'pointer',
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
                        onClick={() => setDetailZoomScale(1)}
                        title="Reset to Fit (100%)"
                        style={{
                          background: detailZoomScale === 1 ? 'transparent' : 'var(--accent-cyan-soft)',
                          border: 'none',
                          color: detailZoomScale === 1 ? 'var(--text-muted)' : 'var(--accent-cyan)',
                          fontWeight: '500',
                          fontSize: '0.72rem',
                          cursor: 'pointer',
                          padding: '2px 6px',
                          borderRadius: '4px'
                        }}
                      >
                        {Math.round(detailZoomScale * 100)}%
                      </button>
                      <button
                        type="button"
                        onClick={() => setDetailZoomScale(prev => Math.min(3, +(prev + 0.2).toFixed(1)))}
                        disabled={detailZoomScale >= 3}
                        title="Zoom In (+)"
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: detailZoomScale >= 3 ? 'var(--text-dim)' : 'var(--text-secondary)',
                          cursor: detailZoomScale >= 3 ? 'not-allowed' : 'pointer',
                          padding: '3px 5px',
                          borderRadius: '4px',
                          display: 'flex',
                          alignItems: 'center'
                        }}
                      >
                        <ZoomIn size={13} />
                      </button>
                    </div>

                    <button
                      type="button"
                      className="btn-close"
                      onClick={() => {
                        setDetailZoom(false);
                        setDetailZoomScale(1);
                      }}
                    >
                      <X size={18} />
                    </button>
                  </div>
                </div>

                <div
                  className="chart-preview-viewport"
                  style={{
                    flex: '1 1 auto',
                    position: 'relative',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: detailZoomScale > 1 ? 'auto' : 'hidden',
                    borderRadius: '10px',
                    padding: '6px',
                    background: '#020509',
                    boxSizing: 'border-box',
                    maxHeight: 'calc(92vh - 75px)',
                    minHeight: '200px'
                  }}
                >
                  {zoomImages.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        setDetailZoomIndex(prev => (prev - 1 + zoomImages.length) % zoomImages.length);
                        setDetailZoomScale(1);
                      }}
                      style={{
                        position: 'absolute',
                        left: '12px',
                        zIndex: 3,
                        width: '36px',
                        height: '36px',
                        borderRadius: '50%',
                        background: 'rgba(3, 6, 11, 0.8)',
                        border: '1px solid var(--border-bright)',
                        color: 'var(--text-white)',
                        display: 'grid',
                        placeItems: 'center',
                        cursor: 'pointer'
                      }}
                    >
                      <ChevronLeft size={20} />
                    </button>
                  )}

                  <img
                    src={activeImg}
                    alt={`Trade Chart Setup ${detailZoomIndex + 1}`}
                    crossOrigin="anonymous"
                    style={{
                      maxWidth: detailZoomScale > 1 ? 'none' : '100%',
                      maxHeight: detailZoomScale > 1 ? 'none' : 'calc(92vh - 85px)',
                      width: detailZoomScale > 1 ? `${detailZoomScale * 100}%` : 'auto',
                      height: 'auto',
                      objectFit: 'contain',
                      display: 'block',
                      margin: 'auto',
                      borderRadius: '6px',
                      transition: 'width 0.15s ease'
                    }}
                  />

                  {zoomImages.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        setDetailZoomIndex(prev => (prev + 1) % zoomImages.length);
                        setDetailZoomScale(1);
                      }}
                      style={{
                        position: 'absolute',
                        right: '12px',
                        zIndex: 3,
                        width: '36px',
                        height: '36px',
                        borderRadius: '50%',
                        background: 'rgba(3, 6, 11, 0.8)',
                        border: '1px solid var(--border-bright)',
                        color: 'var(--text-white)',
                        display: 'grid',
                        placeItems: 'center',
                        cursor: 'pointer'
                      }}
                    >
                      <ChevronRight size={20} />
                    </button>
                  )}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* =========================================================================
          DEDICATED CHART MODAL - SHOWS UP TO 3 CHARTS WITH TAB/SELECTOR NAVIGATION,
          DOWNLOAD, REMOVE, AND DIRECT ADD/ATTACH FLOW FOR RECORDED TRADES
          ========================================================================= */}
      {activeChartTrade && (
        <div
          className="modal-overlay"
          style={{
            zIndex: 125000,
            padding: 'clamp(8px, 1.5vh, 16px)',
            overflowY: 'auto',
            display: 'flex',
            alignItems: 'safe center',
            justifyContent: 'center',
            boxSizing: 'border-box'
          }}
          onClick={() => {
            setActiveChartTrade(null);
            setChartZoomScale(1);
          }}
        >
          {(() => {
            const chartImages = getTradeImages(activeChartTrade);
            const currentImg = chartImages[activeChartImageIndex] || chartImages[0];
            return (
              <div
                className="chart-preview-modal-card"
                onClick={e => e.stopPropagation()}
                style={{
                  maxWidth: chartImages.length > 0 ? 'min(96vw, 1440px)' : '520px',
                  width: '100%',
                  maxHeight: '92vh',
                  position: 'relative',
                  padding: chartImages.length > 0 ? '12px 16px' : '20px 22px',
                  borderRadius: '14px',
                  display: 'flex',
                  flexDirection: 'column',
                  boxSizing: 'border-box',
                  margin: 'auto'
                }}
              >
                {/* Hidden file input for this trade */}
                <input
                  type="file"
                  ref={chartUploadInputRef}
                  accept="image/*"
                  multiple
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const files = Array.from(e.target.files || []);
                    if (files.length > 0) handleSaveChartForTrade(activeChartTrade, files[0]);
                  }}
                />

                {chartImages.length > 0 ? (
                  /* SHOW CHARTS WITH MULTI-IMAGE CAROUSEL & ACTIONS */
                  <>
                    {/* Top Control Bar with Image Switcher Tabs & Controls */}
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
                      {/* Left: Image Tabs */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', gap: '4px' }}>
                          {chartImages.map((_, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => {
                                setActiveChartImageIndex(idx);
                                setChartZoomScale(1);
                              }}
                              style={{
                                border: '1px solid',
                                borderColor: activeChartImageIndex === idx ? 'var(--accent-cyan)' : 'var(--border-subtle)',
                                background: activeChartImageIndex === idx ? 'var(--accent-cyan-soft)' : 'rgba(255, 255, 255, 0.04)',
                                color: activeChartImageIndex === idx ? 'var(--accent-cyan)' : 'var(--text-secondary)',
                                fontSize: '0.75rem',
                                fontWeight: '500',
                                padding: '4px 10px',
                                borderRadius: '6px',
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
                            onClick={() => chartUploadInputRef.current?.click()}
                            disabled={uploadingChart}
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
                            onClick={() => setChartZoomScale(prev => Math.max(0.6, +(prev - 0.2).toFixed(1)))}
                            disabled={chartZoomScale <= 0.6}
                            title="Zoom Out (-)"
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: chartZoomScale <= 0.6 ? 'var(--text-dim)' : 'var(--text-secondary)',
                              cursor: chartZoomScale <= 0.6 ? 'not-allowed' : 'pointer',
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
                            onClick={() => setChartZoomScale(1)}
                            title="Reset to Fit (100%)"
                            style={{
                              background: chartZoomScale === 1 ? 'transparent' : 'var(--accent-cyan-soft)',
                              border: 'none',
                              color: chartZoomScale === 1 ? 'var(--text-muted)' : 'var(--accent-cyan)',
                              fontWeight: '500',
                              fontSize: '0.72rem',
                              cursor: 'pointer',
                              padding: '2px 6px',
                              borderRadius: '4px'
                            }}
                          >
                            {Math.round(chartZoomScale * 100)}%
                          </button>
                          <button
                            type="button"
                            onClick={() => setChartZoomScale(prev => Math.min(3, +(prev + 0.2).toFixed(1)))}
                            disabled={chartZoomScale >= 3}
                            title="Zoom In (+)"
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: chartZoomScale >= 3 ? 'var(--text-dim)' : 'var(--text-secondary)',
                              cursor: chartZoomScale >= 3 ? 'not-allowed' : 'pointer',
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
                          download={`trade-chart-${activeChartTrade.tradeName || 'chart'}-${activeChartImageIndex + 1}.png`}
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
                          onClick={() => handleRemoveActiveChart(activeChartImageIndex)}
                          disabled={uploadingChart}
                          title="Remove this Chart Screenshot"
                          style={{ fontSize: '0.75rem', padding: '5px 10px', color: 'var(--loss)', display: 'flex', alignItems: 'center', gap: '4px' }}
                        >
                          <Trash2 size={13} /> Remove
                        </button>
                        <button
                          type="button"
                          className="btn-close"
                          onClick={() => {
                            setActiveChartTrade(null);
                            setChartZoomScale(1);
                          }}
                          title="Close"
                          style={{ marginLeft: '2px' }}
                        >
                          <X size={18} />
                        </button>
                      </div>
                    </div>

                    {/* Viewport with Keyboard & Arrow Navigation */}
                    <div
                      className="chart-preview-viewport"
                      style={{
                        flex: '1 1 auto',
                        position: 'relative',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        overflow: chartZoomScale > 1 ? 'auto' : 'hidden',
                        borderRadius: '10px',
                        padding: '6px',
                        background: '#020509',
                        boxSizing: 'border-box',
                        maxHeight: chartImages.length > 1 ? 'calc(92vh - 120px)' : 'calc(92vh - 75px)',
                        minHeight: '200px'
                      }}
                    >
                      {chartImages.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveChartImageIndex(prev => (prev - 1 + chartImages.length) % chartImages.length);
                            setChartZoomScale(1);
                          }}
                          style={{
                            position: 'absolute',
                            left: '12px',
                            zIndex: 4,
                            width: '36px',
                            height: '36px',
                            borderRadius: '50%',
                            background: 'rgba(3, 6, 11, 0.85)',
                            border: '1px solid var(--border-bright)',
                            color: 'var(--text-white)',
                            display: 'grid',
                            placeItems: 'center',
                            cursor: 'pointer'
                          }}
                          title="Previous Chart"
                        >
                          <ChevronLeft size={20} />
                        </button>
                      )}

                      <img
                        src={currentImg}
                        alt={`Trade Chart ${activeChartImageIndex + 1}`}
                        crossOrigin="anonymous"
                        style={{
                          maxWidth: chartZoomScale > 1 ? 'none' : '100%',
                          maxHeight: chartZoomScale > 1 ? 'none' : (chartImages.length > 1 ? 'calc(92vh - 130px)' : 'calc(92vh - 85px)'),
                          width: chartZoomScale > 1 ? `${chartZoomScale * 100}%` : 'auto',
                          height: 'auto',
                          objectFit: 'contain',
                          borderRadius: '6px',
                          display: 'block',
                          margin: 'auto',
                          transition: 'width 0.15s ease'
                        }}
                      />

                      {chartImages.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveChartImageIndex(prev => (prev + 1) % chartImages.length);
                            setChartZoomScale(1);
                          }}
                          style={{
                            position: 'absolute',
                            right: '12px',
                            zIndex: 4,
                            width: '36px',
                            height: '36px',
                            borderRadius: '50%',
                            background: 'rgba(3, 6, 11, 0.85)',
                            border: '1px solid var(--border-bright)',
                            color: 'var(--text-white)',
                            display: 'grid',
                            placeItems: 'center',
                            cursor: 'pointer'
                          }}
                          title="Next Chart"
                        >
                          <ChevronRight size={20} />
                        </button>
                      )}
                    </div>

                    {/* Bottom Mini Thumbnails Bar */}
                    <div
                      style={{
                        flex: '0 0 auto',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '8px',
                        marginTop: '8px',
                        minHeight: '36px'
                      }}
                    >
                      {chartImages.map((img, idx) => (
                        <div
                          key={idx}
                          onClick={() => {
                            setActiveChartImageIndex(idx);
                            setChartZoomScale(1);
                          }}
                          style={{
                            width: '52px',
                            height: '34px',
                            borderRadius: '6px',
                            overflow: 'hidden',
                            border: '2px solid',
                            borderColor: activeChartImageIndex === idx ? 'var(--accent-cyan)' : 'transparent',
                            cursor: 'pointer',
                            opacity: activeChartImageIndex === idx ? 1 : 0.6,
                            transition: 'all 0.15s ease'
                          }}
                        >
                          <img src={img} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        </div>
                      ))}

                      {chartImages.length < 3 && (
                        <button
                          type="button"
                          onClick={() => chartUploadInputRef.current?.click()}
                          disabled={uploadingChart}
                          style={{
                            width: '52px',
                            height: '34px',
                            borderRadius: '6px',
                            border: '1px dashed var(--border-medium)',
                            background: 'rgba(0, 210, 255, 0.05)',
                            color: 'var(--accent-cyan)',
                            display: 'grid',
                            placeItems: 'center',
                            cursor: 'pointer'
                          }}
                          title="Add another chart image"
                        >
                          <Plus size={15} />
                        </button>
                      )}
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
                        <h4 style={{ margin: 0, fontSize: '1rem', color: 'var(--text-white)', fontWeight: '600' }}>
                          Add Chart Images (Up to 3)
                        </h4>
                      </div>
                      <button
                        type="button"
                        className="btn-close"
                        onClick={() => setActiveChartTrade(null)}
                      >
                        <X size={18} />
                      </button>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                      {/* Drag & Drop Upload Zone */}
                      <div
                        className="chart-upload-dropzone"
                        onDragOver={(e) => { e.preventDefault(); setIsChartDragging(true); }}
                        onDragLeave={(e) => { e.preventDefault(); setIsChartDragging(false); }}
                        onDrop={(e) => {
                          e.preventDefault();
                          setIsChartDragging(false);
                          const file = e.dataTransfer.files?.[0];
                          if (file) handleSaveChartForTrade(activeChartTrade, file);
                        }}
                        onClick={() => chartUploadInputRef.current?.click()}
                        style={{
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
                        <strong style={{ display: 'block', fontSize: '1rem', color: 'var(--text-white)', marginBottom: '6px' }}>
                          {uploadingChart ? 'Uploading chart screenshot...' : 'Click to Upload or Drag & Drop Chart'}
                        </strong>
                        <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                          PNG, JPG, WebP • Or press <kbd style={{ background: 'rgba(255,255,255,0.1)', padding: '2px 5px', borderRadius: '4px', fontFamily: 'var(--font-mono)' }}>Ctrl+V</kbd> to paste
                        </p>
                      </div>

                      {/* Direct Image URL Option */}
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <input
                          type="url"
                          placeholder="Or paste chart image URL (TradingView, Imgur link)..."
                          value={chartUrlInput}
                          onChange={e => setChartUrlInput(e.target.value)}
                          style={{ flex: 1, fontSize: '0.84rem' }}
                        />
                        <button
                          type="button"
                          className="btn-primary"
                          disabled={!chartUrlInput.trim() || uploadingChart}
                          onClick={() => {
                            if (chartUrlInput.trim()) {
                              handleSaveChartForTrade(activeChartTrade, chartUrlInput.trim());
                              setChartUrlInput('');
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
            );
          })()}
        </div>
      )}
    </div>
  );
};
