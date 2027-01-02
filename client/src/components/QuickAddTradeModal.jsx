import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  X,
  ChartCandlestick,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Loader2
} from 'lucide-react';
import { api } from '../services/api';
import { processAndUploadChartImage, processAndUploadMultipleImages } from '../utils/imageHelper';
import { useCurrency } from '../context/CurrencyContext';
import {
  normalizeDirection,
  normalizeTradeResult,
  getLocalTodayDateString,
  getLocalCurrentTimeString,
  buildBaseTradeIdentifier
} from '../utils/tradeClassification';
import {
  PRESET_INSTRUMENTS,
  getInitialFormState,
  buildInitialFormFromTrade,
  createInitialFinancialCache,
  transitionExecutionResult,
  toggleMistakeSelection,
  validateStepFields,
  validateAllSteps,
  hasUnsavedTradeChanges,
  buildAutoTradeIdPreview
} from '../utils/addTradeModalHelpers';
import { TradeStepper } from './addTrade/TradeStepper';
import { TradeDetailsStep } from './addTrade/TradeDetailsStep';
import { ExecutionStep } from './addTrade/ExecutionStep';
import { ReviewNotesStep } from './addTrade/ReviewNotesStep';
import { TradeSuccessState } from './addTrade/TradeSuccessState';
import { ChartImageViewer } from './tradeAudit/ChartImageViewer';
import { ConfirmationDialog } from './tradeAudit/TradeAuditModal';

const PENDING_SUBMIT_KEY = 'tradejourn_pending_trade_submit';

export { PRESET_INSTRUMENTS };

const createDraftRequestId = () => (
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `tr_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
);

export const QuickAddTradeModal = ({
  isOpen,
  onClose,
  onTradeSaved,
  onViewTrade,
  editTrade = null
}) => {
  const { currency, symbol, convert, convertFrom } = useCurrency();
  const isEditMode = Boolean(editTrade && (editTrade._id || editTrade.id));

  const [currentStep, setCurrentStep] = useState(1);
  const [form, setForm] = useState(() => getInitialFormState());
  const [financialCache, setFinancialCache] = useState(() => createInitialFinancialCache(getInitialFormState()));

  const [isOtherInstrument, setIsOtherInstrument] = useState(false);
  const [customInstrument, setCustomInstrument] = useState('');
  const [instrumentQuery, setInstrumentQuery] = useState('EURUSD');

  const [imageMode, setImageMode] = useState('upload');
  const [urlInput, setUrlInput] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isPreviewZoomOpen, setIsPreviewZoomOpen] = useState(false);
  const [previewZoomIndex, setPreviewZoomIndex] = useState(0);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [recoveredInterruptedDraft, setRecoveredInterruptedDraft] = useState(false);
  const [savedTrade, setSavedTrade] = useState(null);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  const modalCardRef = useRef(null);
  const modalBodyRef = useRef(null);
  const fileInputRef = useRef(null);
  const submitLockRef = useRef(false);
  const draftRequestIdRef = useRef('');
  const manualDateEditedRef = useRef(false);
  const manualTimeEditedRef = useRef(false);
  const baselineFormRef = useRef(null);
  const baselineCustomInstRef = useRef('');
  const previousFocusRef = useRef(null);
  const lastStepChangeAtRef = useRef(0);
  const currencyRef = useRef({ currency, convert });

  useEffect(() => {
    currencyRef.current = { currency, convert };
  }, [currency, convert]);

  const clearPendingSubmitStorage = useCallback(() => {
    try {
      sessionStorage.removeItem(PENDING_SUBMIT_KEY);
    } catch {
      // Ignore restricted sessionStorage contexts
    }
  }, []);

  const resetModalState = useCallback(() => {
    const fresh = getInitialFormState();
    setCurrentStep(1);
    setForm(fresh);
    setFinancialCache(createInitialFinancialCache(fresh));
    setIsOtherInstrument(false);
    setCustomInstrument('');
    setInstrumentQuery('EURUSD');
    setImageMode('upload');
    setUrlInput('');
    setIsDragging(false);
    setIsCompressing(false);
    setIsPreviewZoomOpen(false);
    setPreviewZoomIndex(0);
    setError('');
    setRecoveredInterruptedDraft(false);
    setSavedTrade(null);
    setShowDiscardConfirm(false);

    draftRequestIdRef.current = createDraftRequestId();
    submitLockRef.current = false;
    manualDateEditedRef.current = false;
    manualTimeEditedRef.current = false;
    baselineFormRef.current = fresh;
    baselineCustomInstRef.current = '';

    clearPendingSubmitStorage();
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, [clearPendingSubmitStorage]);

  // Initialize state cleanly on modal open (supports Edit mode and interrupted submit recovery)
  useEffect(() => {
    if (!isOpen) {
      setIsPreviewZoomOpen(false);
      setShowDiscardConfirm(false);
      return;
    }

    previousFocusRef.current = typeof document !== 'undefined' ? document.activeElement : null;

    if (editTrade && (editTrade._id || editTrade.id)) {
      const rawProfitUsd = Number(editTrade.takeProfit ?? editTrade.takeProfitUSD ?? 0);
      const { currency: activeCur, convert: convertFn } = currencyRef.current;
      const displayProfit = activeCur && activeCur !== 'USD' ? convertFn(rawProfitUsd) : rawProfitUsd;
      const prefilled = buildInitialFormFromTrade(editTrade, displayProfit);
      const isPreset = PRESET_INSTRUMENTS.includes(prefilled.instrument);

      setCurrentStep(1);
      setForm(prefilled);
      setFinancialCache(createInitialFinancialCache(prefilled));
      setInstrumentQuery(prefilled.instrument);
      setIsOtherInstrument(!isPreset);
      setCustomInstrument(isPreset ? '' : prefilled.instrument);
      setImageMode('upload');
      setUrlInput('');
      setError('');
      setRecoveredInterruptedDraft(false);
      setSavedTrade(null);
      setShowDiscardConfirm(false);

      baselineFormRef.current = prefilled;
      baselineCustomInstRef.current = isPreset ? '' : prefilled.instrument;
      manualDateEditedRef.current = true;
      manualTimeEditedRef.current = true;
      draftRequestIdRef.current = createDraftRequestId();
      submitLockRef.current = false;
      return;
    }

    try {
      const raw = sessionStorage.getItem(PENDING_SUBMIT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const isRecent = parsed?.ts && (Date.now() - parsed.ts < 15 * 60 * 1000);
        if (isRecent && parsed?.form && parsed?.clientRequestId) {
          const recoveredInst = String(parsed.form.instrument || 'EURUSD').trim().toUpperCase();
          const isPreset = PRESET_INSTRUMENTS.includes(recoveredInst);
          setCurrentStep(1);
          setForm(parsed.form);
          setFinancialCache(createInitialFinancialCache(parsed.form));
          setInstrumentQuery(recoveredInst);
          setIsOtherInstrument(!isPreset);
          setCustomInstrument(isPreset ? '' : recoveredInst);
          draftRequestIdRef.current = parsed.clientRequestId;
          manualDateEditedRef.current = true;
          manualTimeEditedRef.current = true;
          baselineFormRef.current = getInitialFormState();
          baselineCustomInstRef.current = '';
          setSavedTrade(null);
          setRecoveredInterruptedDraft(true);
          setError('A previous save did not finish confirming before reload. Your entries and duplicate-protection ID have been restored — please review before submitting again.');
          return;
        }
      }
    } catch {
      // Ignore storage parsing errors cleanly
    }

    resetModalState();
  }, [isOpen, editTrade, resetModalState]);

  // Prevent background page scrolling while modal is open and restore focus on close
  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return undefined;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = setTimeout(() => {
      modalCardRef.current?.focus();
    }, 30);

    return () => {
      clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      const prevEl = previousFocusRef.current;
      if (prevEl && typeof prevEl.focus === 'function') {
        prevEl.focus();
      }
    };
  }, [isOpen]);

  // Keep unedited Date/Time aligned with current clock without marking form dirty
  useEffect(() => {
    if (!isOpen || isEditMode || savedTrade) return undefined;

    const syncCurrentClock = () => {
      if (manualDateEditedRef.current && manualTimeEditedRef.current) return;
      const now = new Date();
      const nextDate = getLocalTodayDateString(now);
      const nextTime = getLocalCurrentTimeString(now);
      setForm((prev) => {
        const updateDate = !manualDateEditedRef.current && prev.date !== nextDate;
        const updateTime = !manualTimeEditedRef.current && prev.time !== nextTime;
        if (!updateDate && !updateTime) return prev;
        if (baselineFormRef.current) {
          baselineFormRef.current = {
            ...baselineFormRef.current,
            ...(updateDate ? { date: nextDate } : {}),
            ...(updateTime ? { time: nextTime } : {})
          };
        }
        return {
          ...prev,
          ...(updateDate ? { date: nextDate } : {}),
          ...(updateTime ? { time: nextTime } : {})
        };
      });
    };

    const timer = setInterval(syncCurrentClock, 10000);
    return () => clearInterval(timer);
  }, [isOpen, isEditMode, savedTrade]);

  // Scroll content viewport to top smoothly when switching steps
  useEffect(() => {
    if (modalBodyRef.current) {
      modalBodyRef.current.scrollTop = 0;
    }
  }, [currentStep, savedTrade]);

  // Paste image directly from clipboard in modal (Ctrl+V)
  useEffect(() => {
    if (!isOpen || savedTrade) return undefined;

    const handleWindowPaste = async (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;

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
                setForm((prev) => {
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
  }, [isOpen, savedTrade, form.images]);

  const performCloseModal = useCallback(() => {
    setShowDiscardConfirm(false);
    setIsPreviewZoomOpen(false);
    clearPendingSubmitStorage();
    onClose();
  }, [clearPendingSubmitStorage, onClose]);

  const requestSafeClose = useCallback(() => {
    if (saving) return;

    if (savedTrade) {
      setSavedTrade(null);
      onClose();
      return;
    }

    const dirty = hasUnsavedTradeChanges(form, baselineFormRef.current, {
      customInstrument,
      baselineCustomInstrument: baselineCustomInstRef.current,
      urlInput
    });

    if (dirty) {
      setShowDiscardConfirm(true);
    } else {
      performCloseModal();
    }
  }, [saving, savedTrade, form, customInstrument, urlInput, onClose, performCloseModal]);

  // Keyboard Accessibility: Escape handling and Tab focus trapping inside modal
  useEffect(() => {
    if (!isOpen) return undefined;

    const handleKeyDown = (e) => {
      if (isPreviewZoomOpen) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        if (showDiscardConfirm) {
          setShowDiscardConfirm(false);
        } else {
          requestSafeClose();
        }
        return;
      }

      if (e.key === 'Tab' && !showDiscardConfirm && modalCardRef.current) {
        const focusable = modalCardRef.current.querySelectorAll(
          'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isPreviewZoomOpen, showDiscardConfirm, requestSafeClose]);

  if (!isOpen) return null;

  const focusFieldById = (fieldId) => {
    if (!fieldId || typeof document === 'undefined') return;
    requestAnimationFrame(() => {
      const target = document.getElementById(fieldId);
      if (target && typeof target.focus === 'function') {
        target.focus();
      }
    });
  };

  const handleSelectStep = (targetStep) => {
    if (savedTrade || saving) return;
    if (targetStep === currentStep) return;

    if (targetStep < currentStep) {
      setError('');
      lastStepChangeAtRef.current = Date.now();
      setCurrentStep(targetStep);
      return;
    }

    for (let s = currentStep; s < targetStep; s++) {
      const check = validateStepFields(s, {
        form,
        isOtherInstrument,
        customInstrument,
        instrumentQuery
      });
      if (!check.valid) {
        lastStepChangeAtRef.current = Date.now();
        setCurrentStep(check.step);
        setError(check.message);
        focusFieldById(check.fieldId);
        return;
      }
    }

    setError('');
    lastStepChangeAtRef.current = Date.now();
    setCurrentStep(targetStep);
  };

  const handleContinue = (e) => {
    if (e && typeof e.preventDefault === 'function') {
      e.preventDefault();
      e.stopPropagation();
    }
    const check = validateStepFields(currentStep, {
      form,
      isOtherInstrument,
      customInstrument,
      instrumentQuery
    });
    if (!check.valid) {
      setError(check.message);
      focusFieldById(check.fieldId);
      return;
    }
    setError('');
    lastStepChangeAtRef.current = Date.now();
    setCurrentStep((prev) => Math.min(3, prev + 1));
  };

  const handleBack = () => {
    setError('');
    lastStepChangeAtRef.current = Date.now();
    setCurrentStep((prev) => Math.max(1, prev - 1));
  };

  const handleSelectExecutionResult = (nextResult) => {
    setError('');
    const { nextForm, nextCache } = transitionExecutionResult({
      form,
      nextResult,
      financialCache
    });
    setFinancialCache(nextCache);
    setForm(nextForm);
  };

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
        setForm((prev) => {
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
        setForm((prev) => {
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
        setForm((prev) => {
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
        setForm((prev) => {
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
    setForm((prev) => {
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
    setForm((prev) => {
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

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (currentStep < 3) {
      handleContinue();
      return;
    }

    // Prevent synthetic browser form submission or double-click firing right as Step 2 advances into Step 3
    if (Date.now() - lastStepChangeAtRef.current < 180) {
      return;
    }

    if (submitLockRef.current || saving || isCompressing) return;

    const fullValidation = validateAllSteps({
      form,
      isOtherInstrument,
      customInstrument,
      instrumentQuery
    });

    if (!fullValidation.valid) {
      setCurrentStep(fullValidation.step);
      setError(fullValidation.message);
      focusFieldById(fullValidation.fieldId);
      return;
    }

    setError('');

    const typedSymbol = instrumentQuery.trim().toUpperCase();
    const matchedPreset = PRESET_INSTRUMENTS.find((sym) => sym === typedSymbol);
    const resolvedInstrument = isOtherInstrument
      ? (customInstrument.trim().toUpperCase() || 'OTHER')
      : (matchedPreset || form.instrument || 'EURUSD');

    const rrNum = form.rr === '' || form.rr === undefined ? 0 : Number(form.rr);
    const pipsNum = form.pips === '' || form.pips === undefined ? 0 : Number(form.pips);
    const tpNum = form.takeProfit === '' || form.takeProfit === undefined ? 0 : Number(form.takeProfit);

    const normalizedDir = normalizeDirection(form.direction);
    const normalizedResult = normalizeTradeResult(form.result);
    const baseUsdVal = (currency && currency !== 'USD') ? convertFrom(tpNum, currency) : tpNum;
    const isNonFinancial = normalizedResult === 'BE' || normalizedResult === 'PENDING' || normalizedResult === 'DRAFT';

    const signedClientPnL = isNonFinancial
      ? 0
      : normalizedResult === 'LOSS'
        ? -Math.abs(baseUsdVal)
        : Math.abs(baseUsdVal);

    const signedClientPips = isNonFinancial
      ? 0
      : normalizedResult === 'LOSS'
        ? -Math.abs(pipsNum)
        : Math.abs(pipsNum);

    const finalImages = Array.isArray(form.images)
      ? form.images.filter((img) => typeof img === 'string' && img.trim() !== '').slice(0, 3)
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
      rr: rrNum,
      pips: signedClientPips,
      takeProfit: signedClientPnL,
      takeProfitUSD: signedClientPnL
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
      } catch {
        // Ignore storage write errors
      }
    };

    if (!isEditMode) {
      try {
        sessionStorage.setItem(PENDING_SUBMIT_KEY, JSON.stringify({
          clientRequestId: draftRequestIdRef.current,
          form: {
            ...form,
            date: normalizedDate,
            time: normalizedTime,
            direction: normalizedDir,
            result: normalizedResult,
            instrument: resolvedInstrument
          },
          ts: Date.now()
        }));
      } catch {
        // Ignore storage restrictions
      }
    }

    submitLockRef.current = true;
    try {
      setSaving(true);
      let res;
      if (isEditMode) {
        const updatePayload = { ...payload };
        delete updatePayload.clientRequestId;
        delete updatePayload.autoIdentifier;
        res = await api.updateTrade(editTrade._id || editTrade.id, updatePayload);
      } else {
        res = await api.createTrade(payload, { idempotencyKey: draftRequestIdRef.current });
      }

      const confirmedTrade = res?.trade;
      if (!confirmedTrade) {
        throw new Error('Server did not return a confirmed trade record.');
      }

      persistLocalOverride(confirmedTrade);
      clearPendingSubmitStorage();
      setRecoveredInterruptedDraft(false);
      setShowDiscardConfirm(false);
      setSavedTrade(confirmedTrade);
      if (onTradeSaved) onTradeSaved(confirmedTrade);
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

  const activeInstrument = isOtherInstrument
    ? (customInstrument.trim().toUpperCase() || 'OTHER')
    : (instrumentQuery.trim().toUpperCase() || form.instrument || 'EURUSD');

  const autoIdPreview = savedTrade?.tradeName || buildAutoTradeIdPreview({
    isOtherInstrument,
    customInstrument,
    instrumentQuery,
    instrument: form.instrument,
    date: form.date,
    time: form.time
  });

  return (
    <>
      <div
        className="at-modal-overlay"
        onClick={requestSafeClose}
      >
        <div
          ref={modalCardRef}
          className="at-modal-card"
          role="dialog"
          aria-modal="true"
          aria-labelledby="at-modal-heading"
          tabIndex={-1}
          onClick={(e) => e.stopPropagation()}
        >
          {/* STICKY HEADER */}
          <header className="at-modal-header">
            <div className="at-header-left">
              <div className="at-header-icon" aria-hidden="true">
                <ChartCandlestick size={22} strokeWidth={2} />
              </div>
              <div className="at-header-title-col">
                <h2 id="at-modal-heading" className="at-header-title">
                  {isEditMode ? 'Edit Trade' : 'Add Trade'}
                </h2>
                <div className="at-auto-id-line">
                  <span className="at-auto-id-label">Auto ID</span>
                  <code className="at-auto-id-code">{autoIdPreview}</code>
                </div>
              </div>
            </div>

            <button
              type="button"
              className="at-close-btn"
              onClick={requestSafeClose}
              aria-label="Close Add Trade modal"
              title="Close"
            >
              <X size={19} />
            </button>
          </header>

          {/* STICKY STEPPER */}
          {!savedTrade && (
            <TradeStepper
              currentStep={currentStep}
              onSelectStep={handleSelectStep}
            />
          )}

          {/* SCROLLABLE BODY */}
          <div className="at-modal-body" ref={modalBodyRef}>
            {savedTrade ? (
              <TradeSuccessState
                savedTrade={savedTrade}
                isEditMode={isEditMode}
                onViewTrade={
                  onViewTrade
                    ? (tradeObj) => {
                        setSavedTrade(null);
                        onClose();
                        onViewTrade(tradeObj);
                      }
                    : null
                }
                onAddAnother={isEditMode ? null : resetModalState}
                onDone={() => {
                  setSavedTrade(null);
                  onClose();
                }}
              />
            ) : (
              <form id="at-trade-form" onSubmit={handleSubmit} noValidate>
                {error && (
                  <div className="at-inline-error" role="alert">
                    <div className="at-inline-error-msg">
                      <AlertTriangle size={16} aria-hidden="true" />
                      <span>{error}</span>
                    </div>
                    {recoveredInterruptedDraft && (
                      <button
                        type="button"
                        className="at-inline-discard-btn"
                        onClick={resetModalState}
                      >
                        Discard Draft
                      </button>
                    )}
                  </div>
                )}

                {currentStep === 1 && (
                  <TradeDetailsStep
                    form={form}
                    isOtherInstrument={isOtherInstrument}
                    customInstrument={customInstrument}
                    instrumentQuery={instrumentQuery}
                    onChangeForm={setForm}
                    onDateChange={(val) => {
                      manualDateEditedRef.current = true;
                      setForm((prev) => ({ ...prev, date: val }));
                    }}
                    onTimeChange={(val) => {
                      manualTimeEditedRef.current = true;
                      setForm((prev) => ({ ...prev, time: val }));
                    }}
                    onSelectPresetInstrument={(sym) => {
                      setIsOtherInstrument(false);
                      setCustomInstrument('');
                      setInstrumentQuery(sym);
                      setForm((prev) => ({ ...prev, instrument: sym }));
                    }}
                    onSelectCustomInstrument={(sym) => {
                      setIsOtherInstrument(true);
                      setCustomInstrument(sym);
                      setInstrumentQuery(sym);
                      setForm((prev) => ({ ...prev, instrument: sym }));
                    }}
                    onInstrumentInputChange={(val) => {
                      setInstrumentQuery(val);
                      setIsOtherInstrument(false);
                      setCustomInstrument('');
                      const exact = PRESET_INSTRUMENTS.find((sym) => sym === val.trim());
                      if (exact) {
                        setForm((prev) => ({ ...prev, instrument: exact }));
                      }
                    }}
                    onCustomInstrumentChange={(val) => {
                      setCustomInstrument(val);
                      setInstrumentQuery(val);
                      setForm((prev) => ({ ...prev, instrument: val }));
                    }}
                    onClearInstrument={() => {
                      setInstrumentQuery('');
                      setIsOtherInstrument(false);
                      setCustomInstrument('');
                    }}
                  />
                )}

                {currentStep === 2 && (
                  <ExecutionStep
                    form={form}
                    activeInstrument={activeInstrument}
                    currency={currency}
                    symbol={symbol}
                    onSelectResult={handleSelectExecutionResult}
                    onChangeForm={setForm}
                  />
                )}

                {currentStep === 3 && (
                  <ReviewNotesStep
                    form={form}
                    activeInstrument={activeInstrument}
                    imageMode={imageMode}
                    urlInput={urlInput}
                    isDragging={isDragging}
                    isCompressing={isCompressing}
                    fileInputRef={fileInputRef}
                    onJumpStep={handleSelectStep}
                    onChangeForm={setForm}
                    onToggleMistake={(val) => {
                      setForm((prev) => ({
                        ...prev,
                        mistakes: toggleMistakeSelection(prev.mistakes, val)
                      }));
                    }}
                    onSetImageMode={setImageMode}
                    onSetUrlInput={setUrlInput}
                    onApplyUrl={handleApplyUrl}
                    onFileSelect={handleFileSelect}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                    }}
                    onDrop={handleDrop}
                    onRemoveImage={handleRemoveImage}
                    onClearImages={() => {
                      setForm((prev) => ({ ...prev, images: [], screenshotUrl: '' }));
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    onZoomImage={(idx) => {
                      setPreviewZoomIndex(idx);
                      setIsPreviewZoomOpen(true);
                    }}
                  />
                )}
              </form>
            )}
          </div>

          {/* STICKY FOOTER */}
          {!savedTrade && (
            <footer className="at-modal-footer">
              {currentStep === 1 ? (
                <>
                  <button
                    key="at-btn-step1-cancel"
                    type="button"
                    className="at-btn-secondary"
                    onClick={requestSafeClose}
                    disabled={saving}
                  >
                    Cancel
                  </button>
                  <button
                    key="at-btn-step1-continue"
                    type="button"
                    className="at-btn-primary"
                    onClick={handleContinue}
                  >
                    <span>Continue</span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </>
              ) : currentStep === 2 ? (
                <>
                  <button
                    key="at-btn-step2-back"
                    type="button"
                    className="at-btn-secondary"
                    onClick={handleBack}
                    disabled={saving}
                  >
                    <ArrowLeft size={16} aria-hidden="true" />
                    <span>Back</span>
                  </button>
                  <button
                    key="at-btn-step2-continue"
                    type="button"
                    className="at-btn-primary"
                    onClick={handleContinue}
                  >
                    <span>Continue</span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </>
              ) : (
                <>
                  <button
                    key="at-btn-step3-back"
                    type="button"
                    className="at-btn-secondary"
                    onClick={handleBack}
                    disabled={saving}
                  >
                    <ArrowLeft size={16} aria-hidden="true" />
                    <span>Back</span>
                  </button>
                  <button
                    key="at-btn-step3-save"
                    type="submit"
                    form="at-trade-form"
                    className="at-btn-primary"
                    disabled={saving || isCompressing}
                  >
                    {saving ? (
                      <>
                        <Loader2 size={16} className="spin" aria-hidden="true" />
                        <span>Saving Trade...</span>
                      </>
                    ) : (
                      <>
                        <Check size={16} strokeWidth={2.5} aria-hidden="true" />
                        <span>{isEditMode ? 'Update Trade' : 'Save Trade'}</span>
                      </>
                    )}
                  </button>
                </>
              )}
            </footer>
          )}
        </div>
      </div>

      {/* Reused High-Resolution Chart Lightbox Viewer */}
      <ChartImageViewer
        isOpen={isPreviewZoomOpen && (form.images || []).length > 0}
        charts={form.images || []}
        initialIndex={previewZoomIndex}
        pairLabel={activeInstrument}
        onClose={() => setIsPreviewZoomOpen(false)}
      />

      {/* Unsaved Changes Guard Confirmation */}
      <ConfirmationDialog
        isOpen={showDiscardConfirm}
        title="Discard unsaved trade?"
        message="Your entered trade details will be lost if you leave now."
        confirmLabel="Discard Trade"
        cancelLabel="Continue Editing"
        tone="danger"
        onCancel={() => setShowDiscardConfirm(false)}
        onConfirm={performCloseModal}
      />
    </>
  );
};
