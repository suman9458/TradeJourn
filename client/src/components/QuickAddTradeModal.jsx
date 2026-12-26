import React, { useState, useRef, useEffect } from 'react';
import {
  Plus,
  X,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Calculator,
  FileText,
  Camera,
  Image as ImageIcon,
  UploadCloud,
  Link as LinkIcon,
  Trash2,
  Maximize2,
  Eye,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Search,
  Check
} from 'lucide-react';
import { api } from '../services/api';
import { compressImageFile, processAndUploadChartImage, processAndUploadMultipleImages } from '../utils/imageHelper';
import { useCurrency } from '../context/CurrencyContext';
import {
  isValidCalendarDate,
  isValidTimeHHmm,
  normalizeDirection,
  normalizeTradeResult,
  getLocalTodayDateString,
  getLocalCurrentTimeString,
  buildBaseTradeIdentifier,
  INSTRUMENT_OPTIONS,
  filterInstrumentSymbols
} from '../utils/tradeClassification';

const PENDING_SUBMIT_KEY = 'tradejourn_pending_trade_submit';

export const PRESET_INSTRUMENTS = INSTRUMENT_OPTIONS.map((opt) => opt.value);

const getInitialFormState = () => {
  const now = new Date();
  const todayStr = getLocalTodayDateString(now);
  const timeStr = getLocalCurrentTimeString(now);

  return {
    tradeName: '',
    date: todayStr,
    time: timeStr,
    direction: 'Buy',
    instrument: 'EURUSD',
    levelTraded: 'Support',
    session: 'London',
    bias: 'Bullish',
    result: 'WIN',
    rr: 1.5,
    pips: 20,
    takeProfit: 150,
    setupRating: 'A+',
    entryType: 'Confirmation',
    confirmation: 'Yes',
    emotion: 'Calm',
    reasonEarlyExit: 'None',
    marketCondition: 'Trending',
    mistakes: ['None'],
    notes: '',
    screenshotUrl: '',
    images: [],
    isPropTrade: true
  };
};

export const QuickAddTradeModal = ({ isOpen, onClose, onTradeSaved }) => {
  const { currency, symbol, convertFrom } = useCurrency();

  const [form, setForm] = useState(() => getInitialFormState());

  const [isOtherInstrument, setIsOtherInstrument] = useState(false);
  const [customInstrument, setCustomInstrument] = useState('');
  const [instrumentQuery, setInstrumentQuery] = useState('EURUSD');
  const [isInstrumentDropdownOpen, setIsInstrumentDropdownOpen] = useState(false);
  const [imageMode, setImageMode] = useState('upload'); // 'upload' | 'url'
  const [urlInput, setUrlInput] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isPreviewZoomOpen, setIsPreviewZoomOpen] = useState(false);
  const [previewZoomIndex, setPreviewZoomIndex] = useState(0);
  const fileInputRef = useRef(null);
  const mistakesDropdownRef = useRef(null);
  const instrumentDropdownRef = useRef(null);
  const instrumentInputRef = useRef(null);
  const submitLockRef = useRef(false);
  const draftRequestIdRef = useRef('');
  const manualDateEditedRef = useRef(false);
  const manualTimeEditedRef = useRef(false);

  const [isMistakesDropdownOpen, setIsMistakesDropdownOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [recoveredInterruptedDraft, setRecoveredInterruptedDraft] = useState(false);

  const createDraftRequestId = () => (
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `tr_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
  );

  const clearPendingSubmitStorage = () => {
    try {
      sessionStorage.removeItem(PENDING_SUBMIT_KEY);
    } catch (e) {}
  };

  const resetModalState = () => {
    setForm(getInitialFormState());
    setIsOtherInstrument(false);
    setCustomInstrument('');
    setInstrumentQuery('EURUSD');
    setIsInstrumentDropdownOpen(false);
    setImageMode('upload');
    setUrlInput('');
    setIsDragging(false);
    setIsCompressing(false);
    setIsPreviewZoomOpen(false);
    setPreviewZoomIndex(0);
    setIsMistakesDropdownOpen(false);
    setError('');
    setRecoveredInterruptedDraft(false);
    draftRequestIdRef.current = createDraftRequestId();
    submitLockRef.current = false;
    manualDateEditedRef.current = false;
    manualTimeEditedRef.current = false;
    clearPendingSubmitStorage();
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Reset on open, OR restore an in-flight interrupted submission so refresh preserves idempotency key + form values
  useEffect(() => {
    if (isOpen) {
      try {
        const raw = sessionStorage.getItem(PENDING_SUBMIT_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          const isRecent = parsed?.ts && (Date.now() - parsed.ts < 15 * 60 * 1000);
          if (isRecent && parsed?.form && parsed?.clientRequestId) {
            setForm(parsed.form);
            setInstrumentQuery(parsed.form.instrument || 'EURUSD');
            setIsInstrumentDropdownOpen(false);
            if (parsed.form.instrument && !PRESET_INSTRUMENTS.includes(parsed.form.instrument)) {
              setIsOtherInstrument(true);
              setCustomInstrument(parsed.form.instrument);
            } else {
              setIsOtherInstrument(false);
              setCustomInstrument('');
            }
            draftRequestIdRef.current = parsed.clientRequestId;
            manualDateEditedRef.current = true;
            manualTimeEditedRef.current = true;
            setRecoveredInterruptedDraft(true);
            setError('A previous save did not finish confirming before reload. Your entries and duplicate-protection ID have been restored — please check your journal before submitting again.');
            return;
          }
        }
      } catch (e) {}
      resetModalState();
    } else {
      setIsMistakesDropdownOpen(false);
      setIsInstrumentDropdownOpen(false);
      setIsPreviewZoomOpen(false);
    }
  }, [isOpen]);

  // Keep unedited Date/Time fields aligned with the current clock minute while modal is open
  useEffect(() => {
    if (!isOpen) return undefined;

    const syncCurrentClock = () => {
      if (manualDateEditedRef.current && manualTimeEditedRef.current) return;
      const now = new Date();
      const nextDate = getLocalTodayDateString(now);
      const nextTime = getLocalCurrentTimeString(now);
      setForm((prev) => {
        const updateDate = !manualDateEditedRef.current && prev.date !== nextDate;
        const updateTime = !manualTimeEditedRef.current && prev.time !== nextTime;
        if (!updateDate && !updateTime) return prev;
        return {
          ...prev,
          ...(updateDate ? { date: nextDate } : {}),
          ...(updateTime ? { time: nextTime } : {})
        };
      });
    };

    const timer = setInterval(syncCurrentClock, 10000);
    return () => clearInterval(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isMistakesDropdownOpen) return;
    const handleClickOutside = (e) => {
      if (mistakesDropdownRef.current && !mistakesDropdownRef.current.contains(e.target)) {
        setIsMistakesDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isMistakesDropdownOpen]);

  useEffect(() => {
    if (!isInstrumentDropdownOpen) return undefined;
    const handleInstrumentOutside = (e) => {
      if (instrumentDropdownRef.current && !instrumentDropdownRef.current.contains(e.target)) {
        setIsInstrumentDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleInstrumentOutside);
    return () => document.removeEventListener('mousedown', handleInstrumentOutside);
  }, [isInstrumentDropdownOpen]);

  // Paste image directly from clipboard (e.g. TradingView copy screenshot / Snipping tool)
  useEffect(() => {
    if (!isOpen) return;

    const handleWindowPaste = async (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      // Check current images count
      const currentImages = Array.isArray(form.images) ? form.images : [];
      if (currentImages.length >= 3) return;

      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') !== -1) {
          const file = items[i].getAsFile();
          if (file) {
            e.preventDefault();
            try {
              setIsCompressing(true);
              setError('');
              const cdnUrl = await processAndUploadChartImage(file);
              if (cdnUrl) {
                setForm(prev => {
                  const curr = Array.isArray(prev.images) ? prev.images : [];
                  if (curr.length >= 3) return prev;
                  const nextImages = [...curr, cdnUrl].slice(0, 3);
                  return {
                    ...prev,
                    images: nextImages,
                    screenshotUrl: nextImages[0] || ''
                  };
                });
              }
            } catch (err) {
              setError(err.message || 'Your screenshot could not be uploaded.');
            } finally {
              setIsCompressing(false);
            }
          }
          break;
        }
      }
    };

    window.addEventListener('paste', handleWindowPaste);
    return () => window.removeEventListener('paste', handleWindowPaste);
  }, [isOpen, form.images]);

  const handleFileSelect = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const currentImages = Array.isArray(form.images) ? form.images : [];
    if (currentImages.length >= 3) {
      setError('Maximum 3 images allowed per trade. Please remove an existing image first.');
      return;
    }
    try {
      setIsCompressing(true);
      setError('');
      const uploaded = await processAndUploadMultipleImages(files, currentImages.length, 3);
      if (uploaded.length > 0) {
        setForm(prev => {
          const curr = Array.isArray(prev.images) ? prev.images : [];
          const nextImages = [...curr, ...uploaded].slice(0, 3);
          return {
            ...prev,
            images: nextImages,
            screenshotUrl: nextImages[0] || ''
          };
        });
      }
    } catch (err) {
      if (Array.isArray(err?.partialResults) && err.partialResults.length > 0) {
        setForm(prev => {
          const curr = Array.isArray(prev.images) ? prev.images : [];
          const nextImages = [...curr, ...err.partialResults].slice(0, 3);
          return {
            ...prev,
            images: nextImages,
            screenshotUrl: nextImages[0] || ''
          };
        });
      }
      setError(err.message || 'Your screenshot could not be uploaded.');
    } finally {
      setIsCompressing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = async (e) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length === 0) return;
    const currentImages = Array.isArray(form.images) ? form.images : [];
    if (currentImages.length >= 3) {
      setError('Maximum 3 images allowed per trade. Please remove an existing image first.');
      return;
    }
    try {
      setIsCompressing(true);
      setError('');
      const uploaded = await processAndUploadMultipleImages(files, currentImages.length, 3);
      if (uploaded.length > 0) {
        setForm(prev => {
          const curr = Array.isArray(prev.images) ? prev.images : [];
          const nextImages = [...curr, ...uploaded].slice(0, 3);
          return {
            ...prev,
            images: nextImages,
            screenshotUrl: nextImages[0] || ''
          };
        });
      }
    } catch (err) {
      if (Array.isArray(err?.partialResults) && err.partialResults.length > 0) {
        setForm(prev => {
          const curr = Array.isArray(prev.images) ? prev.images : [];
          const nextImages = [...curr, ...err.partialResults].slice(0, 3);
          return {
            ...prev,
            images: nextImages,
            screenshotUrl: nextImages[0] || ''
          };
        });
      }
      setError(err.message || 'Your screenshot could not be uploaded.');
    } finally {
      setIsCompressing(false);
    }
  };

  const handleApplyUrl = () => {
    const cleanUrl = urlInput.trim();
    if (!cleanUrl) return;
    if (!/^https?:\/\/.+/i.test(cleanUrl)) {
      setError('Please enter a valid screenshot URL starting with http:// or https://.');
      return;
    }
    const currentImages = Array.isArray(form.images) ? form.images : [];
    if (currentImages.length >= 3) {
      setError('Maximum 3 images allowed per trade. Please remove an existing image first.');
      return;
    }
    setError('');
    setForm(prev => {
      const curr = Array.isArray(prev.images) ? prev.images : [];
      const nextImages = [...curr, cleanUrl].slice(0, 3);
      return {
        ...prev,
        images: nextImages,
        screenshotUrl: nextImages[0] || ''
      };
    });
    setUrlInput('');
  };

  const handleRemoveImage = (indexToRemove) => {
    setForm(prev => {
      const curr = Array.isArray(prev.images) ? prev.images : [];
      const nextImages = curr.filter((_, idx) => idx !== indexToRemove);
      return {
        ...prev,
        images: nextImages,
        screenshotUrl: nextImages[0] || ''
      };
    });
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  if (!isOpen) return null;



  const handleMistakeToggle = (val) => {
    if (val === 'None') {
      setForm({ ...form, mistakes: ['None'] });
      return;
    }

    let updated = form.mistakes.filter(m => m !== 'None');
    if (updated.includes(val)) {
      updated = updated.filter(m => m !== val);
    } else {
      updated.push(val);
    }

    if (updated.length === 0) updated = ['None'];
    setForm({ ...form, mistakes: updated });
  };

  const handleNumberChange = (field, value) => {
    let cleanVal = value;
    if (typeof cleanVal === 'string' && /^0[0-9]+/.test(cleanVal)) {
      cleanVal = cleanVal.replace(/^0+/, '');
    }
    setForm(prev => ({ ...prev, [field]: cleanVal }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitLockRef.current || saving) return;

    if (isOtherInstrument && (!customInstrument.trim() || customInstrument.trim().toUpperCase() === 'OTHER')) {
      setError('Please enter your custom market name (e.g. RELIANCE, NIFTY 25000 CE, MIDCAP)');
      return;
    }

    const typedSymbol = instrumentQuery.trim().toUpperCase();
    const matchedPreset = PRESET_INSTRUMENTS.find((sym) => sym === typedSymbol);
    if (!isOtherInstrument && !matchedPreset) {
      setError('Please select a matching pair/symbol from the dropdown list or add it as a custom symbol.');
      return;
    }

    if (!form.date || !isValidCalendarDate(String(form.date).trim())) {
      setError('Please enter a valid calendar date in YYYY-MM-DD format (e.g. invalid dates like 2026-02-31 are not permitted).');
      return;
    }

    if (form.time && !isValidTimeHHmm(String(form.time).trim())) {
      setError('Please enter a valid 24-hour execution time in HH:mm format (00:00 to 23:59).');
      return;
    }

    const rrNum = form.rr === '' || form.rr === undefined ? 0 : Number(form.rr);
    const pipsNum = form.pips === '' || form.pips === undefined ? 0 : Number(form.pips);
    const tpNum = form.takeProfit === '' || form.takeProfit === undefined ? 0 : Number(form.takeProfit);
    if (!Number.isFinite(rrNum) || !Number.isFinite(pipsNum) || !Number.isFinite(tpNum)) {
      setError('Please enter valid numeric values for Risk-to-Reward, Pips, and P&L.');
      return;
    }
    setError('');

    const resolvedInstrument = isOtherInstrument
      ? (customInstrument.trim().toUpperCase() || 'OTHER')
      : (matchedPreset || form.instrument || 'EURUSD');

    const normalizedDir = normalizeDirection(form.direction);
    const normalizedResult = normalizeTradeResult(form.result);
    const baseUsdVal = (currency && currency !== 'USD') ? convertFrom(tpNum, currency) : tpNum;
    const finalImages = Array.isArray(form.images)
      ? form.images.filter(img => typeof img === 'string' && img.trim() !== '').slice(0, 3)
      : [];

    if (!draftRequestIdRef.current) {
      draftRequestIdRef.current = createDraftRequestId();
    }

    const normalizedDate = String(form.date).trim();
    const normalizedTime = String(form.time || '00:00').trim();

    const autoTradeName = buildBaseTradeIdentifier(resolvedInstrument, normalizedDate, normalizedTime);

    const payload = {
      ...form,
      tradeName: autoTradeName,
      autoIdentifier: true,
      date: normalizedDate,
      time: normalizedTime,
      direction: normalizedDir,
      result: normalizedResult,
      clientRequestId: draftRequestIdRef.current,
      instrument: resolvedInstrument,
      images: finalImages,
      screenshotUrl: finalImages[0] || form.screenshotUrl || '',
      imageUrl: finalImages[0] || form.screenshotUrl || '',
      isPropTrade: form.isPropTrade !== false,
      rr: rrNum,
      pips: normalizedResult === 'BE' || normalizedResult === 'PENDING' || normalizedResult === 'DRAFT' ? 0 : pipsNum,
      takeProfit: normalizedResult === 'BE' || normalizedResult === 'PENDING' || normalizedResult === 'DRAFT' ? 0 : baseUsdVal,
      takeProfitUSD: normalizedResult === 'BE' || normalizedResult === 'PENDING' || normalizedResult === 'DRAFT' ? 0 : baseUsdVal
    };

    const persistLocalOverride = (resTrade) => {
      try {
        const overrides = JSON.parse(localStorage.getItem('tradejourn_tp_overrides') || '{}');
        const effectiveTpVal = payload.takeProfit;
        if (resTrade && resTrade._id) {
          overrides[resTrade._id] = effectiveTpVal;
        }
        const sig = `${payload.tradeName}_${payload.date}_${payload.time || '00:00'}`;
        overrides[sig] = effectiveTpVal;
        const dateKey = `${payload.date}_${payload.time || '00:00'}`;
        overrides[dateKey] = effectiveTpVal;
        localStorage.setItem('tradejourn_tp_overrides', JSON.stringify(overrides));
      } catch (err) {
        console.warn('Local storage override error:', err);
      }
    };

    // Persist in-flight draft + idempotency key so a page refresh mid-request never causes silent duplicate retries
    try {
      sessionStorage.setItem(PENDING_SUBMIT_KEY, JSON.stringify({
        clientRequestId: draftRequestIdRef.current,
        form: { ...form, date: normalizedDate, time: normalizedTime, direction: normalizedDir, result: normalizedResult, instrument: resolvedInstrument },
        ts: Date.now()
      }));
    } catch (e) {}

    submitLockRef.current = true;
    try {
      setSaving(true);
      const res = await api.createTrade(payload, { idempotencyKey: draftRequestIdRef.current });
      persistLocalOverride(res?.trade);
      resetModalState();
      if (onTradeSaved) onTradeSaved();
      onClose();
    } catch (err) {
      if (err?.isAmbiguous) {
        setError('We could not confirm whether your trade was saved. Please check your journal before submitting again.');
      } else {
        if (err?.status >= 400 && err?.status < 500 && err?.status !== 409) {
          clearPendingSubmitStorage();
        }
        setError(err?.message || 'Unable to save trade right now. Your form entries have been kept.');
      }
    } finally {
      submitLockRef.current = false;
      setSaving(false);
    }
  };

  const mistakesOptions = [
    'Early Entry',
    'Late Entry',
    'Early Exit',
    'Late Exit',
    'Overtrading',
    'Revenge Trading',
    'FOMO',
    'Moved SL',
    'Moved TP',
    'Ignored Bias',
    'Ignored Confirmation',
    'Poor RR',
    'Entered Without Setup',
    'Traded During News',
    'Emotional Decision',
    'Overleveraged',
    'None'
  ];

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={e => e.stopPropagation()}>
        {/* Header with Live Discipline Meter */}
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <div className="modal-title-icon" style={{ width: '42px', height: '42px', borderRadius: '12px', background: 'var(--profit-soft)', border: '1px solid rgba(0, 245, 155, 0.3)', display: 'grid', placeItems: 'center', color: 'var(--profit)' }}>
              <Plus size={22} />
            </div>
            <div>
              <h3 style={{ fontSize: '1.25rem', fontWeight: '800' }}>Execute & Log Trade</h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
                Capture comprehensive execution, psychological, and market context
              </p>
            </div>
          </div>

          <button className="btn-close" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        {error && (
          <div className="tj-inline-error" role="alert" style={{ marginBottom: '16px', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
              <AlertTriangle size={18} style={{ flexShrink: 0 }} />
              <span>{error}</span>
            </span>
            {recoveredInterruptedDraft && (
              <button
                type="button"
                className="btn-ghost"
                onClick={resetModalState}
                style={{ fontSize: '0.76rem', padding: '4px 10px' }}
              >
                Discard Draft
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: '20px' }}>
          {/* Section 1: Identification & Market */}
          <div className="form-grid-4">
            <div
              className="span-full"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '8px',
                padding: '9px 12px',
                borderRadius: '10px',
                background: 'var(--bg-secondary)',
                border: '1px solid var(--border-color)',
                fontSize: '0.82rem',
                color: 'var(--text-secondary)'
              }}
            >
              <span>Auto Trade ID (Pair + DDMMYYYY + HHmm)</span>
              <code
                style={{
                  fontWeight: 500,
                  color: 'var(--text-primary)',
                  letterSpacing: '0.02em'
                }}
              >
                {buildBaseTradeIdentifier(
                  isOtherInstrument
                    ? (customInstrument.trim() || 'TRADE')
                    : (instrumentQuery.trim() || form.instrument || 'EURUSD'),
                  form.date,
                  form.time
                )}
              </code>
            </div>

            <label>
              <span>Date *</span>
              <input
                type="date"
                required
                value={form.date}
                onChange={e => {
                  manualDateEditedRef.current = true;
                  setForm({ ...form, date: e.target.value });
                }}
              />
            </label>

            <label>
              <span>Time *</span>
              <input
                type="time"
                required
                value={form.time}
                onChange={e => {
                  manualTimeEditedRef.current = true;
                  setForm({ ...form, time: e.target.value });
                }}
              />
            </label>

            <div className="instrument-combobox-field" ref={instrumentDropdownRef}>
              <label style={{ display: 'block', marginBottom: isOtherInstrument ? '6px' : '0' }}>
                <span>Instrument / Market *</span>
                <div className="instrument-input-wrap">
                  <Search size={14} className="instrument-search-icon" />
                  <input
                    ref={instrumentInputRef}
                    type="text"
                    required
                    className="instrument-search-input"
                    placeholder="Type symbol (e.g. EURUSD, XAUUSD, NIFTY50)"
                    value={instrumentQuery}
                    autoComplete="off"
                    role="combobox"
                    aria-expanded={isInstrumentDropdownOpen}
                    aria-autocomplete="list"
                    onFocus={(e) => {
                      e.target.select();
                    }}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase();
                      const hasTyped = val.trim().length > 0;
                      setInstrumentQuery(val);
                      setIsInstrumentDropdownOpen(hasTyped);
                      setIsOtherInstrument(false);
                      setCustomInstrument('');
                      const exact = PRESET_INSTRUMENTS.find((sym) => sym === val.trim());
                      if (exact) {
                        setForm(prev => ({ ...prev, instrument: exact }));
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setIsInstrumentDropdownOpen(false);
                      } else if (e.key === 'Enter' && isInstrumentDropdownOpen) {
                        const matches = filterInstrumentSymbols(instrumentQuery);
                        const firstMatch = matches[0];
                        if (firstMatch) {
                          e.preventDefault();
                          setIsOtherInstrument(false);
                          setCustomInstrument('');
                          setForm(prev => ({ ...prev, instrument: firstMatch.value }));
                          setInstrumentQuery(firstMatch.value);
                          setIsInstrumentDropdownOpen(false);
                        }
                      }
                    }}
                  />
                  {instrumentQuery && (
                    <button
                      type="button"
                      className="instrument-clear-btn"
                      title="Clear symbol"
                      aria-label="Clear instrument search"
                      onClick={() => {
                        setInstrumentQuery('');
                        setIsInstrumentDropdownOpen(false);
                        setIsOtherInstrument(false);
                        setCustomInstrument('');
                        if (instrumentInputRef.current) {
                          instrumentInputRef.current.focus();
                        }
                      }}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              </label>

              {isInstrumentDropdownOpen && instrumentQuery.trim().length > 0 && (() => {
                const matches = filterInstrumentSymbols(instrumentQuery);
                const customCandidate = instrumentQuery.trim().toUpperCase();
                return (
                  <div className="instrument-dropdown-menu" role="listbox" aria-label="Matching Symbols">
                    {matches.length === 0 ? (
                      <div className="instrument-dropdown-empty-wrap">
                        <div className="instrument-dropdown-empty">No matching pair/symbol</div>
                        {customCandidate && customCandidate !== 'OTHER' && (
                          <button
                            type="button"
                            className="instrument-custom-btn"
                            onClick={() => {
                              setIsOtherInstrument(true);
                              setCustomInstrument(customCandidate);
                              setForm(prev => ({ ...prev, instrument: customCandidate }));
                              setInstrumentQuery(customCandidate);
                              setIsInstrumentDropdownOpen(false);
                            }}
                          >
                            + Use &quot;{customCandidate}&quot; as custom symbol
                          </button>
                        )}
                      </div>
                    ) : (
                      matches.map((opt) => {
                        const isSelected = !isOtherInstrument && form.instrument === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            className={`instrument-dropdown-option${isSelected ? ' selected' : ''}`}
                            onClick={() => {
                              setIsOtherInstrument(false);
                              setCustomInstrument('');
                              setForm(prev => ({ ...prev, instrument: opt.value }));
                              setInstrumentQuery(opt.value);
                              setIsInstrumentDropdownOpen(false);
                            }}
                          >
                            <span>{opt.value}</span>
                            {isSelected && <Check size={14} />}
                          </button>
                        );
                      })
                    )}
                  </div>
                );
              })()}

              {/* Manual Custom Market Input if custom symbol is chosen */}
              {isOtherInstrument && (
                <div style={{ marginTop: '6px' }}>
                  <label>
                    <span style={{ fontSize: '0.72rem', fontWeight: '700', color: 'var(--accent-cyan)', display: 'block', marginBottom: '4px' }}>
                      Custom Market / Ticker *
                    </span>
                    <input
                      type="text"
                      required
                      placeholder="e.g. RELIANCE, NIFTY 25000 CE, TATAMOTORS, SOLUSDT..."
                      value={customInstrument}
                      onChange={(e) => {
                        const val = e.target.value.toUpperCase();
                        setCustomInstrument(val);
                        setInstrumentQuery(val);
                        setForm(prev => ({ ...prev, instrument: val }));
                      }}
                      style={{
                        borderColor: 'var(--accent-cyan)',
                        background: 'rgba(0, 210, 255, 0.06)',
                        color: 'var(--text-white)',
                        fontWeight: '600'
                      }}
                    />
                  </label>
                </div>
              )}
            </div>

            <label>
              <span>Session</span>
              <select value={form.session} onChange={e => setForm({ ...form, session: e.target.value })}>
                <option>London</option>
                <option>New York</option>
                <option>Asian</option>
                <option>London + New York</option>
                <option>Other</option>
              </select>
            </label>

            <label>
              <span>Technical Level</span>
              <input
                type="text"
                placeholder="e.g. Previous Day High, Support"
                value={form.levelTraded}
                onChange={e => setForm({ ...form, levelTraded: e.target.value })}
              />
            </label>

            <label>
              <span>Trade Direction *</span>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: '4px' }}>
                <button
                  type="button"
                  onClick={() => setForm(prev => ({
                    ...prev,
                    direction: 'Buy',
                    bias: prev.bias === 'Bearish' ? 'Bullish' : prev.bias
                  }))}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-sm)',
                    border: (form.direction === 'Buy' || !form.direction) ? '2px solid var(--profit)' : '1px solid var(--border-medium)',
                    background: (form.direction === 'Buy' || !form.direction) ? 'rgba(0, 245, 155, 0.15)' : 'var(--bg-input)',
                    color: (form.direction === 'Buy' || !form.direction) ? 'var(--profit)' : 'var(--text-secondary)',
                    fontWeight: '800',
                    fontSize: '0.88rem',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                >
                  ▲ BUY (Long)
                </button>
                <button
                  type="button"
                  onClick={() => setForm(prev => ({
                    ...prev,
                    direction: 'Sell',
                    bias: prev.bias === 'Bullish' ? 'Bearish' : prev.bias
                  }))}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-sm)',
                    border: form.direction === 'Sell' ? '2px solid var(--loss)' : '1px solid var(--border-medium)',
                    background: form.direction === 'Sell' ? 'rgba(255, 51, 102, 0.15)' : 'var(--bg-input)',
                    color: form.direction === 'Sell' ? 'var(--loss)' : 'var(--text-secondary)',
                    fontWeight: '800',
                    fontSize: '0.88rem',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                >
                  ▼ SELL (Short)
                </button>
              </div>
            </label>

            <label>
              <span>Macro / HTF Bias</span>
              <select value={form.bias} onChange={e => setForm({ ...form, bias: e.target.value })}>
                <option>Bullish</option>
                <option>Bearish</option>
                <option>Neutral</option>
              </select>
            </label>

            <label>
              <span>Execution Result *</span>
              <select
                value={form.result}
                onChange={e => setForm({ ...form, result: e.target.value })}
                style={{
                  color: form.result === 'WIN' ? 'var(--profit)' : form.result === 'LOSS' ? 'var(--loss)' : 'var(--warning)',
                  fontWeight: '700'
                }}
              >
                <option value="WIN">WIN (Profit Target)</option>
                <option value="LOSS">LOSS (Stop Hit)</option>
                <option value="BE">BE (Breakeven)</option>
                <option value="PENDING">PENDING (Open / Running)</option>
                <option value="DRAFT">DRAFT (Incomplete Setup)</option>
              </select>
            </label>

            <label>
              <span>Planned / Realized RR</span>
              <input
                type="number"
                step="0.1"
                min="-10"
                max="20"
                value={form.rr ?? ''}
                onFocus={(e) => e.target.select()}
                onChange={e => handleNumberChange('rr', e.target.value)}
              />
            </label>

            <label>
              <span>Pips Captured</span>
              <input
                type="number"
                step="1"
                value={form.pips ?? ''}
                onFocus={(e) => e.target.select()}
                onChange={e => handleNumberChange('pips', e.target.value)}
              />
            </label>

            <label>
              <span>Take Profit ({currency}) ({symbol})</span>
              <input
                type="number"
                step="any"
                placeholder={currency === 'USD' ? 'e.g. 150' : `e.g. ${symbol}1500`}
                value={form.takeProfit ?? ''}
                onFocus={(e) => e.target.select()}
                onChange={e => handleNumberChange('takeProfit', e.target.value)}
              />
            </label>

            <label>
              <span>Setup Rating</span>
              <select value={form.setupRating} onChange={e => setForm({ ...form, setupRating: e.target.value })}>
                <option value="A+">A+ (Highest Conviction)</option>
                <option value="A">A (Standard Playbook)</option>
                <option value="B+">B+ (Solid Setup)</option>
                <option value="B">B (Acceptable)</option>
                <option value="C">C (Marginal Edge)</option>
                <option value="D">D (Low Edge)</option>
                <option value="No Setup">No Setup (Impulse)</option>
              </select>
            </label>

            <label className="span-full">
              <span>Reason For Early Exit</span>
              <select value={form.reasonEarlyExit} onChange={e => setForm({ ...form, reasonEarlyExit: e.target.value })}>
                <option value="None">None (Followed Plan to Target/Stop)</option>
                <option value="TP Hit">TP Hit</option>
                <option value="SL Hit">SL Hit</option>
                <option value="Fear">Fear (Panic Closed)</option>
                <option value="Greed">Greed (Secured Pennies)</option>
                <option value="Impatience">Impatience</option>
                <option value="News Event">News Event Approaching</option>
                <option value="Market Structure Changed">Market Structure Changed</option>
                <option value="Moved SL">Moved SL Too Soon</option>
                <option value="Moved TP">Moved TP Greedily</option>
                <option value="Other">Other</option>
              </select>
            </label>
          </div>

          {/* Section 2: Mistakes Checklist Dropdown */}
          <div>
            <label style={{ marginBottom: '8px' }}>
              <span>Psychological & Execution Mistakes (Check all that occurred)</span>
            </label>
            <div className="mistakes-dropdown" ref={mistakesDropdownRef}>
              {(() => {
                const activeMistakes = form.mistakes.filter(m => m !== 'None');
                const hasMistakes = activeMistakes.length > 0;
                return (
                  <button
                    type="button"
                    className={`mistakes-dropdown-trigger ${isMistakesDropdownOpen ? 'open' : ''}`}
                    onClick={() => setIsMistakesDropdownOpen(prev => !prev)}
                    aria-expanded={isMistakesDropdownOpen}
                    aria-haspopup="listbox"
                  >
                    <span
                      className="mistakes-dropdown-value"
                      style={hasMistakes ? { color: '#ff6685', fontWeight: '700' } : undefined}
                    >
                      {hasMistakes ? activeMistakes.join(', ') : 'None'}
                    </span>
                    <span className="mistakes-dropdown-right">
                      {hasMistakes && (
                        <span className="mistakes-dropdown-count">{activeMistakes.length}</span>
                      )}
                      <ChevronDown
                        size={16}
                        className={`mistakes-dropdown-chevron ${isMistakesDropdownOpen ? 'open' : ''}`}
                      />
                    </span>
                  </button>
                );
              })()}

              {isMistakesDropdownOpen && (
                <div className="mistakes-dropdown-menu" role="listbox" aria-multiselectable="true">
                  <div className="checkbox-grid">
                    {mistakesOptions.map(m => {
                      const isSelected = form.mistakes.includes(m);
                      return (
                        <label key={m} className="checkbox-pill">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleMistakeToggle(m)}
                          />
                          <span style={{ color: isSelected && m !== 'None' ? '#ff6685' : 'inherit', fontWeight: isSelected && m !== 'None' ? '700' : '500' }}>
                            {m}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Section 3: Notes */}
          <div>
            <label>
              <span>Notes</span>
              <textarea
                rows="3"
                placeholder="What was the technical setup? Did you follow your risk parameters? What was your mindset?"
                value={form.notes}
                onChange={e => setForm({ ...form, notes: e.target.value })}
              />
            </label>
          </div>

          {/* Section 4: Trade Chart Screenshot & Setup Image (Optional) */}
          <div
            className="modal-section-card"
            style={{
              borderRadius: '12px',
              padding: '16px'
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '12px',
                flexWrap: 'wrap',
                gap: '8px'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Camera size={18} style={{ color: 'var(--accent-cyan)' }} />
                <span style={{ fontSize: '0.9rem', fontWeight: '700', color: 'var(--text-white)' }}>
                  Chart Screenshot & Technical Setup
                </span>
                <span
                  style={{
                    fontSize: '0.7rem',
                    background: 'rgba(148, 163, 184, 0.14)',
                    color: 'var(--text-secondary)',
                    padding: '2px 8px',
                    borderRadius: 'var(--radius-pill)',
                    fontWeight: '700',
                    letterSpacing: '0.04em'
                  }}
                >
                  OPTIONAL
                </span>
              </div>

              {/* Upload vs URL Toggle */}
              <div
                className="modal-toggle-tabs"
                style={{
                  display: 'flex',
                  padding: '3px',
                  borderRadius: '8px'
                }}
              >
                <button
                  type="button"
                  onClick={() => setImageMode('upload')}
                  style={{
                    border: 'none',
                    background: imageMode === 'upload' ? 'var(--accent-cyan-soft)' : 'transparent',
                    color: imageMode === 'upload' ? 'var(--accent-cyan)' : 'var(--text-muted)',
                    fontSize: '0.75rem',
                    fontWeight: '600',
                    padding: '4px 10px',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                >
                  <UploadCloud size={13} /> Upload / Paste
                </button>
                <button
                  type="button"
                  onClick={() => setImageMode('url')}
                  style={{
                    border: 'none',
                    background: imageMode === 'url' ? 'var(--accent-cyan-soft)' : 'transparent',
                    color: imageMode === 'url' ? 'var(--accent-cyan)' : 'var(--text-muted)',
                    fontSize: '0.75rem',
                    fontWeight: '600',
                    padding: '4px 10px',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                >
                  <LinkIcon size={13} /> Image URL
                </button>
              </div>
            </div>

            {/* Hidden multi-file input */}
            <input
              type="file"
              ref={fileInputRef}
              accept="image/*"
              multiple
              style={{ display: 'none' }}
              onChange={handleFileSelect}
            />

            {/* Image Slots Grid */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: (form.images && form.images.length > 0) ? 'repeat(auto-fit, minmax(170px, 1fr))' : '1fr',
                gap: '12px',
                marginBottom: (form.images && form.images.length > 0 && form.images.length < 3 && imageMode === 'url') ? '12px' : '0'
              }}
            >
              {(form.images || []).map((imgUrl, index) => {
                const label = index === 0 ? 'Chart 1 (Setup)' : index === 1 ? 'Chart 2 (Trigger)' : 'Chart 3 (Exit)';
                return (
                  <div
                    key={index}
                    style={{
                      position: 'relative',
                      borderRadius: '10px',
                      border: '1px solid var(--border-bright)',
                      background: '#04080e',
                      overflow: 'hidden',
                      display: 'flex',
                      flexDirection: 'column',
                      boxShadow: '0 4px 14px rgba(0,0,0,0.35)'
                    }}
                  >
                    {/* Slot Header Badge */}
                    <div
                      style={{
                        padding: '6px 10px',
                        background: 'rgba(3, 6, 11, 0.9)',
                        borderBottom: '1px solid var(--border-subtle)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: '0.72rem',
                        fontWeight: '700'
                      }}
                    >
                      <span style={{ color: 'var(--accent-cyan)', display: 'flex', alignItems: 'center', gap: '5px' }}>
                        <span style={{
                          width: '18px',
                          height: '18px',
                          borderRadius: '50%',
                          background: 'rgba(0, 210, 255, 0.15)',
                          display: 'grid',
                          placeItems: 'center',
                          fontSize: '0.68rem',
                          fontWeight: '800'
                        }}>
                          {index + 1}
                        </span>
                        {label}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveImage(index)}
                        title="Remove Image"
                        style={{
                          background: 'none',
                          border: 'none',
                          color: 'var(--loss)',
                          cursor: 'pointer',
                          padding: '2px',
                          display: 'grid',
                          placeItems: 'center'
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>

                    {/* Image Viewport */}
                    <div
                      style={{
                        height: '140px',
                        position: 'relative',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: '#020509',
                        cursor: 'pointer'
                      }}
                      onClick={() => {
                        setPreviewZoomIndex(index);
                        setIsPreviewZoomOpen(true);
                      }}
                    >
                      <img
                        src={imgUrl}
                        alt={`Trade Chart ${index + 1}`}
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                          display: 'block'
                        }}
                      />
                      <div
                        style={{
                          position: 'absolute',
                          bottom: '6px',
                          right: '6px',
                          background: 'rgba(0,0,0,0.75)',
                          padding: '3px 6px',
                          borderRadius: '5px',
                          fontSize: '0.66rem',
                          color: '#fff',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '3px',
                          backdropFilter: 'blur(4px)'
                        }}
                      >
                        <Maximize2 size={11} /> Zoom
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Add Image Slot (If under 3 images) */}
              {(form.images || []).length < 3 && imageMode === 'upload' && (
                <div
                  className={`modal-dropzone ${isDragging ? 'dragging' : ''}`}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current && fileInputRef.current.click()}
                  style={{
                    borderRadius: '10px',
                    padding: (form.images || []).length === 0 ? '28px 16px' : '20px 14px',
                    textAlign: 'center',
                    cursor: 'pointer',
                    transition: 'var(--transition-fast)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: (form.images || []).length === 0 ? 'auto' : '174px',
                    border: '1.5px dashed var(--border-medium)',
                    background: 'rgba(0, 210, 255, 0.02)'
                  }}
                >
                  <div
                    style={{
                      width: '38px',
                      height: '38px',
                      borderRadius: '50%',
                      background: 'rgba(0, 210, 255, 0.1)',
                      color: 'var(--accent-cyan)',
                      display: 'grid',
                      placeItems: 'center',
                      marginBottom: '8px'
                    }}
                  >
                    <UploadCloud size={18} />
                  </div>
                  <strong style={{ fontSize: '0.84rem', color: 'var(--text-white)', marginBottom: '3px' }}>
                    {isCompressing
                      ? 'Optimizing Chart...'
                      : (form.images || []).length === 0
                        ? 'Add Up to 3 Chart Images'
                        : `+ Add Chart ${(form.images || []).length + 1} of 3`}
                  </strong>
                  <p style={{ margin: 0, fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    Drop or click • Or <kbd className="modal-kbd">Ctrl+V</kbd> to paste
                  </p>
                </div>
              )}
            </div>

            {/* URL Input Bar when URL mode is active and under 3 images */}
            {(form.images || []).length < 3 && imageMode === 'url' && (
              <div style={{ display: 'flex', gap: '8px', marginTop: (form.images || []).length > 0 ? '8px' : '0' }}>
                <input
                  type="url"
                  placeholder={`Paste URL for Chart ${(form.images || []).length + 1} of 3 (e.g. TradingView, Discord, Imgur)`}
                  value={urlInput}
                  onChange={e => setUrlInput(e.target.value)}
                  style={{ flex: 1, fontSize: '0.82rem' }}
                />
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={!urlInput.trim()}
                  onClick={handleApplyUrl}
                  style={{ padding: '0 16px', whiteSpace: 'nowrap', fontSize: '0.8rem' }}
                >
                  Attach Image
                </button>
              </div>
            )}

            {/* Helper status text */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: '0.76rem',
                color: 'var(--text-muted)',
                marginTop: '10px'
              }}
            >
              {(form.images || []).length > 0 ? (
                <span style={{ display: 'flex', alignItems: 'center', gap: '5px', color: 'var(--profit)', fontWeight: '600' }}>
                  <CheckCircle2 size={13} /> {(form.images || []).length} of 3 chart images attached
                </span>
              ) : (
                <span>Attach multi-timeframe charts (e.g. 1H Setup, 5m Entry, Post-Exit).</span>
              )}
              {(form.images || []).length > 0 && (
                <button
                  type="button"
                  onClick={() => setForm(prev => ({ ...prev, images: [], screenshotUrl: '' }))}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#ff6685',
                    cursor: 'pointer',
                    fontSize: '0.74rem',
                    textDecoration: 'underline'
                  }}
                >
                  Clear All Images
                </button>
              )}
            </div>
          </div>

          {/* Actions */}
          {error && (
            <div className="tj-inline-error" role="alert">
              <AlertTriangle size={16} style={{ flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '8px', paddingTop: '16px', borderTop: '1px solid var(--border-subtle)' }}>
            <button type="button" className="btn-ghost" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={saving || isCompressing}>
              {saving ? 'Recording Trade...' : 'Save Trade to Journal'}
            </button>
          </div>
        </form>

        {/* Full Image Lightbox Preview Modal with Multi-Image Navigation */}
        {isPreviewZoomOpen && (form.images || []).length > 0 && (
          <div
            className="modal-overlay"
            style={{ zIndex: 110000 }}
            onClick={() => setIsPreviewZoomOpen(false)}
          >
            <div
              className="modal-lightbox-card"
              style={{
                maxWidth: '92vw',
                maxHeight: '92vh',
                position: 'relative',
                background: '#04080e',
                padding: '16px',
                borderRadius: '14px',
                border: '1px solid var(--border-bright)',
                boxShadow: '0 20px 50px rgba(0,0,0,0.95)',
                display: 'flex',
                flexDirection: 'column'
              }}
              onClick={e => e.stopPropagation()}
            >
              {/* Lightbox Header Bar */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '10px'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '0.85rem', fontWeight: '700', color: 'var(--text-white)' }}>
                    Chart Preview ({previewZoomIndex + 1} of {(form.images || []).length})
                  </span>
                  {(form.images || []).length > 1 && (
                    <div style={{ display: 'flex', gap: '6px' }}>
                      {(form.images || []).map((_, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setPreviewZoomIndex(idx)}
                          style={{
                            width: '24px',
                            height: '24px',
                            borderRadius: '6px',
                            border: '1px solid',
                            borderColor: previewZoomIndex === idx ? 'var(--accent-cyan)' : 'var(--border-subtle)',
                            background: previewZoomIndex === idx ? 'var(--accent-cyan-soft)' : 'rgba(255,255,255,0.05)',
                            color: previewZoomIndex === idx ? 'var(--accent-cyan)' : 'var(--text-muted)',
                            fontSize: '0.72rem',
                            fontWeight: '700',
                            cursor: 'pointer'
                          }}
                        >
                          {idx + 1}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  className="btn-close"
                  onClick={() => setIsPreviewZoomOpen(false)}
                >
                  <X size={20} />
                </button>
              </div>

              {/* Viewport with Optional Prev / Next Arrows */}
              <div
                style={{
                  position: 'relative',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  maxHeight: '80vh',
                  overflow: 'hidden'
                }}
              >
                {(form.images || []).length > 1 && (
                  <button
                    type="button"
                    onClick={() => setPreviewZoomIndex(prev => (prev - 1 + (form.images || []).length) % (form.images || []).length)}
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
                  src={(form.images || [])[previewZoomIndex] || (form.images || [])[0]}
                  alt={`Trade Setup ${previewZoomIndex + 1}`}
                  style={{
                    maxWidth: '88vw',
                    maxHeight: '78vh',
                    objectFit: 'contain',
                    display: 'block',
                    borderRadius: '8px'
                  }}
                />

                {(form.images || []).length > 1 && (
                  <button
                    type="button"
                    onClick={() => setPreviewZoomIndex(prev => (prev + 1) % (form.images || []).length)}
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
          </div>
        )}
      </div>
    </div>
  );
};
