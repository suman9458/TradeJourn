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
  UploadCloud,
  Maximize2,
  LayoutGrid,
  List,
  Plus,
  Download,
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
import { TradeAuditModal } from './tradeAudit/TradeAuditModal';
import { processAndUploadChartImage, getTradeImages } from '../utils/imageHelper';
import {
  normalizeTradeResult,
  normalizeSetupRating,
  getTradeProfitUSD,
  getTradeDisplaySide,
  getTradePips,
  getTradeR,
  getLocalTodayDateString,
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
  const [selectedTrade, setSelectedTrade] = useState(() => {
    if (typeof window !== 'undefined' && window.location.search.includes('openDetail=true')) {
      return (Array.isArray(initialTrades) && initialTrades[0]) ? initialTrades[0] : null;
    }
    return null;
  });
  const [openAuditInNotes, setOpenAuditInNotes] = useState(() => {
    return typeof window !== 'undefined' && window.location.search.includes('editNotes=true');
  });
  const [layoutMode, setLayoutMode] = useState('table'); // 'table' | 'gallery'
  const [lightboxImage, setLightboxImage] = useState(null);
  const [activeChartTrade, setActiveChartTrade] = useState(null);
  const [activeChartImageIndex, setActiveChartImageIndex] = useState(0);
  const [uploadingChart, setUploadingChart] = useState(false);
  const [chartUrlInput, setChartUrlInput] = useState('');
  const [isChartDragging, setIsChartDragging] = useState(false);
  const chartUploadInputRef = useRef(null);
  const [chartZoomScale, setChartZoomScale] = useState(1);

  useEffect(() => {
    setChartZoomScale(1);
  }, [activeChartTrade, activeChartImageIndex]);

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

  const openTradeDetails = (trade) => {
    setOpenAuditInNotes(false);
    setSelectedTrade(trade);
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
                        {(() => {
                          const grade = normalizeSetupRating(trade.setupRating, '');
                          return grade ? (
                            <span className={`pill-grade ${grade.toLowerCase().replace(/[^a-z]/g, '')}`}>
                              {grade}
                            </span>
                          ) : null;
                        })()}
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
                          <div><span>Setup Grade</span><strong>{normalizeSetupRating(trade.setupRating, '') || '-'}</strong></div>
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
                          {(() => {
                            const grade = normalizeSetupRating(trade.setupRating, '');
                            return (
                              <span className={`pill-grade ${grade.toLowerCase().replace(/[^a-z]/g, '')}`}>
                                {grade || '-'}
                              </span>
                            );
                          })()}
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

      {/* Trade Audit View Modal */}
      <TradeAuditModal
        trade={selectedTrade}
        user={user}
        initialFocusNotes={openAuditInNotes}
        onClose={() => {
          setSelectedTrade(null);
          setOpenAuditInNotes(false);
        }}
        onTradeSynced={(updatedTrade, { refetchLedger } = {}) => {
          const updatedId = updatedTrade?._id || updatedTrade?.id;
          setSelectedTrade(updatedTrade);
          if (updatedId) {
            setTrades((prev) => prev.map((t) => ((t._id || t.id) === updatedId ? updatedTrade : t)));
            setMasterTrades((prev) => prev.map((t) => ((t._id || t.id) === updatedId ? updatedTrade : t)));
            if (activeChartTrade && (activeChartTrade._id || activeChartTrade.id) === updatedId) {
              setActiveChartTrade(updatedTrade);
            }
          }
          if (refetchLedger) {
            fetchTrades();
          }
          if (onTradeUpdated) onTradeUpdated(updatedTrade);
        }}
      />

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
