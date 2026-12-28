import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Copy, Check, Plus, FileText, AlertTriangle } from 'lucide-react';
import { api } from '../../services/api';
import { useCurrency } from '../../context/CurrencyContext';
import { useToast } from '../../context/ToastContext';
import { processAndUploadMultipleImages } from '../../utils/imageHelper';
import {
  MAX_AUDIT_CHARTS,
  getTradeAuditModel,
  getTradeAuditPermissions
} from '../../utils/tradeAuditModalMetrics';
import {
  TradeModalHeader,
  TradePerformanceSummary,
  TradeModalTabs
} from './TradeAuditHeaderAndSummary';
import {
  TradeOverviewTab,
  ExecutionNotesTab,
  TechnicalChartsTab,
  EditTradeDetailsForm
} from './TradeAuditTabs';
import { ChartImageViewer } from './ChartImageViewer';

export const CopyTradeIdButton = ({ tradeId, onCopied }) => {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const handleCopy = async () => {
    if (!tradeId || tradeId === 'Not available') return;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(tradeId);
      } else {
        const ta = document.createElement('textarea');
        ta.value = tradeId;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 2000);
      if (onCopied) onCopied();
    } catch {
      // Ignore clipboard failures cleanly
    }
  };

  return (
    <div className="tam-footer-id-wrap">
      <span className="tam-footer-id-label">Trade ID</span>
      <code className="tam-footer-id-value">{tradeId}</code>
      {tradeId && tradeId !== 'Not available' && (
        <button
          type="button"
          className={`tam-copy-btn ${copied ? 'is-copied' : ''}`}
          onClick={handleCopy}
          aria-label="Copy Trade ID"
          title="Copy Trade ID"
        >
          {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
        </button>
      )}
    </div>
  );
};

export const TradeModalFooter = ({
  tradeId,
  hasSavedNotes,
  activeTab,
  isEditingDetails,
  canEditNotes,
  onCopySuccess,
  onNoteAction
}) => {
  const showNoteAction = !isEditingDetails && activeTab !== 'notes' && (hasSavedNotes || canEditNotes);

  return (
    <footer className="tam-footer">
      <CopyTradeIdButton tradeId={tradeId} onCopied={onCopySuccess} />

      {showNoteAction && (
        <button
          type="button"
          className="tam-footer-note-btn"
          onClick={onNoteAction}
        >
          {hasSavedNotes ? (
            <>
              <FileText size={15} aria-hidden="true" />
              <span>View Note</span>
            </>
          ) : (
            <>
              <Plus size={15} aria-hidden="true" />
              <span>Add Note</span>
            </>
          )}
        </button>
      )}
    </footer>
  );
};

export const ConfirmationDialog = ({
  isOpen,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  busy = false,
  onCancel,
  onConfirm
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="tam-confirm-overlay"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="tam-confirm-title"
      onClick={(e) => {
        e.stopPropagation();
        if (!busy) onCancel();
      }}
    >
      <div className="tam-confirm-card" onClick={(e) => e.stopPropagation()}>
        <h4 id="tam-confirm-title" className="tam-confirm-title">{title}</h4>
        <p className="tam-confirm-msg">{message}</p>
        <div className="tam-confirm-btns">
          <button
            type="button"
            className="tam-btn-secondary"
            onClick={onCancel}
            disabled={busy}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={tone === 'danger' ? 'tam-btn-danger' : 'tam-btn-primary'}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Working...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

const TradeAuditModalInner = ({
  trade,
  tradeKey,
  model,
  permissions,
  initialFocusNotes,
  onClose,
  onTradeSynced
}) => {
  const { currency, format } = useCurrency();
  const { showToast } = useToast();

  const modalRef = useRef(null);
  const noteTextareaRef = useRef(null);
  const previousFocusRef = useRef(null);
  const saveNotesLockRef = useRef(false);
  const uploadLockRef = useRef(false);
  const editLockRef = useRef(false);

  const [isClosing, setIsClosing] = useState(false);
  const [activeTab, setActiveTab] = useState(() => (initialFocusNotes ? 'notes' : 'overview'));

  // Notes state (preserved across tab switches)
  const [draftNotes, setDraftNotes] = useState(() => trade?.notes || '');
  const [isEditingNotes, setIsEditingNotes] = useState(() => Boolean(initialFocusNotes));
  const [savingNotes, setSavingNotes] = useState(false);
  const [confirmClearNote, setConfirmClearNote] = useState(false);

  // Charts state
  const [uploadingChart, setUploadingChart] = useState(false);
  const [chartUploadError, setChartUploadError] = useState('');
  const [confirmDeleteChartIdx, setConfirmDeleteChartIdx] = useState(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);

  // Edit Trade Details state
  const [isEditingDetails, setIsEditingDetails] = useState(false);
  const [editInstrument, setEditInstrument] = useState(() => trade?.instrument || '');
  const [editSide, setEditSide] = useState(() => model.side || 'Buy');
  const [editDate, setEditDate] = useState(() => trade?.date || '');
  const [editTime, setEditTime] = useState(() => trade?.time || '00:00');
  const [savingDetails, setSavingDetails] = useState(false);
  const [editDetailsError, setEditDetailsError] = useState('');

  // Unsaved discard warning prompt
  const [pendingCloseConfirm, setPendingCloseConfirm] = useState(false);

  // Body scroll lock & focus restoration
  useEffect(() => {
    previousFocusRef.current = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = setTimeout(() => {
      if (initialFocusNotes && noteTextareaRef.current) {
        noteTextareaRef.current.focus();
      } else {
        modalRef.current?.focus();
      }
    }, 30);

    return () => {
      clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      const prevEl = previousFocusRef.current;
      if (prevEl && typeof prevEl.focus === 'function') {
        prevEl.focus();
      }
    };
  }, [initialFocusNotes]);

  const hasUnsavedNoteDraft = useMemo(() => {
    if (!permissions.canEditNotes) return false;
    const saved = (trade?.notes || '').trim();
    const draft = (draftNotes || '').trim();
    if (!model.hasSavedNotes) {
      return draft.length > 0;
    }
    return isEditingNotes && draft !== saved;
  }, [permissions.canEditNotes, trade?.notes, draftNotes, model.hasSavedNotes, isEditingNotes]);

  const hasUnsavedEditDetails = useMemo(() => {
    if (!isEditingDetails) return false;
    return (
      String(editInstrument || '').trim().toUpperCase() !== String(trade?.instrument || '').trim().toUpperCase() ||
      editSide !== (model.side || 'Buy') ||
      String(editDate || '').trim() !== String(trade?.date || '').trim() ||
      String(editTime || '').trim() !== String(trade?.time || '00:00').trim()
    );
  }, [isEditingDetails, editInstrument, editSide, editDate, editTime, trade?.instrument, trade?.date, trade?.time, model.side]);

  const triggerClose = useCallback(() => {
    if (savingNotes || uploadingChart || savingDetails) return;
    setIsClosing(true);
    setTimeout(() => {
      setIsClosing(false);
      onClose();
    }, 170);
  }, [savingNotes, uploadingChart, savingDetails, onClose]);

  const requestSafeClose = useCallback(() => {
    if (savingNotes || uploadingChart || savingDetails) return;
    if (hasUnsavedNoteDraft || hasUnsavedEditDetails) {
      setPendingCloseConfirm(true);
      return;
    }
    triggerClose();
  }, [savingNotes, uploadingChart, savingDetails, hasUnsavedNoteDraft, hasUnsavedEditDetails, triggerClose]);

  // Escape closes top layer cleanly
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (viewerOpen) return;
      e.preventDefault();
      if (pendingCloseConfirm) {
        setPendingCloseConfirm(false);
        return;
      }
      if (confirmClearNote) {
        setConfirmClearNote(false);
        return;
      }
      if (confirmDeleteChartIdx !== null) {
        setConfirmDeleteChartIdx(null);
        return;
      }
      requestSafeClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [viewerOpen, pendingCloseConfirm, confirmClearNote, confirmDeleteChartIdx, requestSafeClose]);

  const handleUploadChartFiles = useCallback(async (files) => {
    if (uploadLockRef.current || !permissions.canEditCharts) return;
    const currentImgs = model.charts;
    if (currentImgs.length >= MAX_AUDIT_CHARTS) {
      setChartUploadError('Maximum 3 charts allowed per trade.');
      return;
    }

    try {
      uploadLockRef.current = true;
      setUploadingChart(true);
      setChartUploadError('');
      const uploadedUrls = await processAndUploadMultipleImages(files, currentImgs.length, MAX_AUDIT_CHARTS);
      if (!uploadedUrls.length) return;

      const updatedImages = [...currentImgs, ...uploadedUrls].slice(0, MAX_AUDIT_CHARTS);
      const updatePayload = {
        images: updatedImages,
        screenshotUrl: updatedImages[0] || '',
        imageUrl: updatedImages[0] || ''
      };
      const res = await api.updateTrade(tradeKey, updatePayload);
      const updated = res?.trade || { ...trade, ...updatePayload };
      onTradeSynced?.(updated);
      showToast('Chart attached cleanly.', 'success', { dedupeKey: `tam-chart-up-${tradeKey}` });
    } catch (err) {
      const msg = err?.message || 'Your screenshot could not be uploaded.';
      setChartUploadError(msg);
      showToast(msg, 'error', { dedupeKey: 'tam-chart-up-err' });
    } finally {
      setUploadingChart(false);
      uploadLockRef.current = false;
    }
  }, [permissions.canEditCharts, model.charts, tradeKey, trade, onTradeSynced, showToast]);

  // Paste chart screenshot support when viewing Charts tab
  useEffect(() => {
    if (!permissions.canEditCharts || activeTab !== 'charts' || isEditingDetails) return undefined;
    const handlePaste = (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const files = [];
      for (let i = 0; i < items.length; i++) {
        if (items[i].type?.includes('image')) {
          const file = items[i].getAsFile();
          if (file) files.push(file);
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        handleUploadChartFiles(files);
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [permissions.canEditCharts, activeTab, isEditingDetails, handleUploadChartFiles]);

  const focusNotesTextarea = () => {
    setTimeout(() => {
      noteTextareaRef.current?.focus();
    }, 40);
  };

  const handleSaveNotes = async () => {
    if (saveNotesLockRef.current || !permissions.canEditNotes) return;
    const trimmed = draftNotes.trim();
    if (!trimmed) return;

    try {
      saveNotesLockRef.current = true;
      setSavingNotes(true);
      const res = await api.updateTrade(tradeKey, { notes: trimmed });
      const updated = res?.trade || { ...trade, notes: trimmed };
      setDraftNotes(updated.notes || trimmed);
      setIsEditingNotes(false);
      onTradeSynced?.(updated);
      showToast('Execution notes saved.', 'success', { dedupeKey: `tam-notes-${tradeKey}` });
    } catch (err) {
      showToast(err?.message || 'Failed to save execution notes.', 'error', { dedupeKey: 'tam-notes-err' });
    } finally {
      setSavingNotes(false);
      saveNotesLockRef.current = false;
    }
  };

  const handleConfirmClearNote = async () => {
    if (saveNotesLockRef.current || !permissions.canEditNotes) return;
    try {
      saveNotesLockRef.current = true;
      setSavingNotes(true);
      const res = await api.updateTrade(tradeKey, { notes: '' });
      const updated = res?.trade || { ...trade, notes: '' };
      setDraftNotes('');
      setIsEditingNotes(true);
      setConfirmClearNote(false);
      onTradeSynced?.(updated);
      showToast('Execution note removed.', 'info', { dedupeKey: `tam-notes-del-${tradeKey}` });
    } catch (err) {
      showToast(err?.message || 'Could not remove execution note.', 'error', { dedupeKey: 'tam-notes-del-err' });
    } finally {
      setSavingNotes(false);
      saveNotesLockRef.current = false;
    }
  };

  const handleConfirmDeleteChart = async (indexToRemove) => {
    if (uploadLockRef.current || !permissions.canEditCharts) return;
    const updatedImages = model.charts.filter((_, idx) => idx !== indexToRemove);
    try {
      uploadLockRef.current = true;
      setUploadingChart(true);
      setChartUploadError('');
      const updatePayload = {
        images: updatedImages,
        screenshotUrl: updatedImages[0] || '',
        imageUrl: updatedImages[0] || ''
      };
      const res = await api.updateTrade(tradeKey, updatePayload);
      const updated = res?.trade || { ...trade, ...updatePayload };
      setConfirmDeleteChartIdx(null);
      if (viewerIndex >= updatedImages.length) {
        setViewerIndex(Math.max(0, updatedImages.length - 1));
      }
      onTradeSynced?.(updated);
      showToast('Chart removed.', 'info', { dedupeKey: `tam-chart-rm-${tradeKey}` });
    } catch (err) {
      const msg = err?.message || 'Could not remove chart image.';
      setChartUploadError(msg);
      showToast(msg, 'error', { dedupeKey: 'tam-chart-rm-err' });
    } finally {
      setUploadingChart(false);
      uploadLockRef.current = false;
    }
  };

  const handleSaveDetails = async ({ instrument, direction, date, time }) => {
    if (editLockRef.current || !permissions.canEditDetails) return;
    const keyFieldsChanged =
      instrument !== String(trade?.instrument || '').trim().toUpperCase() ||
      date !== String(trade?.date || '').trim() ||
      time !== String(trade?.time || '00:00').trim();

    try {
      editLockRef.current = true;
      setSavingDetails(true);
      setEditDetailsError('');
      const res = await api.updateTrade(tradeKey, {
        instrument,
        direction,
        date,
        time,
        autoIdentifier: keyFieldsChanged
      });
      const updated = res?.trade || { ...trade, instrument, direction, date, time };
      setIsEditingDetails(false);
      onTradeSynced?.(updated, { refetchLedger: keyFieldsChanged });
      showToast('Trade details updated.', 'success', { dedupeKey: `tam-edit-${tradeKey}` });
    } catch (err) {
      setEditDetailsError(err?.message || 'Failed to update trade details.');
    } finally {
      setSavingDetails(false);
      editLockRef.current = false;
    }
  };

  const handleFooterNoteAction = () => {
    setActiveTab('notes');
    if (!model.hasSavedNotes && permissions.canEditNotes) {
      setIsEditingNotes(true);
      focusNotesTextarea();
    } else {
      setIsEditingNotes(false);
    }
  };

  return (
    <>
      <div
        className={`tam-backdrop ${isClosing ? 'is-closing' : ''}`}
        onClick={requestSafeClose}
      >
        <div
          ref={modalRef}
          className={`tam-modal ${isClosing ? 'is-closing' : ''}`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="tam-modal-title"
          tabIndex={-1}
          onClick={(e) => e.stopPropagation()}
        >
          <TradeModalHeader
            model={model}
            permissions={permissions}
            isEditingDetails={isEditingDetails}
            onStartEdit={() => {
              setEditInstrument(trade?.instrument || '');
              setEditSide(model.side);
              setEditDate(trade?.date || '');
              setEditTime(trade?.time || '00:00');
              setEditDetailsError('');
              setIsEditingDetails(true);
            }}
            onClose={requestSafeClose}
          />

          {permissions.isCompromised && (
            <div className="tam-security-alert" role="alert">
              <AlertTriangle size={15} aria-hidden="true" />
              <span>
                Integrity verification failed for this record ({trade.integrityStatus}). Editing is locked to preserve evidence.
              </span>
            </div>
          )}

          {!isEditingDetails && (
            <>
              <TradePerformanceSummary model={model} format={format} currency={currency} />
              <TradeModalTabs
                activeTab={activeTab}
                notesCount={model.notesCount}
                chartsCount={model.charts.length}
                maxCharts={MAX_AUDIT_CHARTS}
                onSelectTab={(tab) => {
                  setActiveTab(tab);
                  if (tab === 'notes' && !model.hasSavedNotes && permissions.canEditNotes) {
                    focusNotesTextarea();
                  }
                }}
              />
            </>
          )}

          <div className="tam-body">
            {isEditingDetails ? (
              <EditTradeDetailsForm
                instrument={editInstrument}
                side={editSide}
                date={editDate}
                time={editTime}
                saving={savingDetails}
                error={editDetailsError}
                onChangeInstrument={setEditInstrument}
                onChangeSide={setEditSide}
                onChangeDate={setEditDate}
                onChangeTime={setEditTime}
                onCancel={() => {
                  setIsEditingDetails(false);
                  setEditDetailsError('');
                }}
                onSave={handleSaveDetails}
              />
            ) : (
              <div className="tam-tab-content-fade" key={activeTab}>
                {activeTab === 'overview' && (
                  <TradeOverviewTab
                    model={model}
                    format={format}
                    currency={currency}
                    canEditCharts={permissions.canEditCharts}
                    uploadingChart={uploadingChart}
                    onExpandChart={(idx) => {
                      setViewerIndex(idx);
                      setViewerOpen(true);
                    }}
                    onViewAllCharts={() => setActiveTab('charts')}
                    onUploadFiles={handleUploadChartFiles}
                  />
                )}

                {activeTab === 'notes' && (
                  <ExecutionNotesTab
                    hasSavedNotes={model.hasSavedNotes}
                    savedNotes={model.savedNotes}
                    draftNotes={draftNotes}
                    isEditingNotes={isEditingNotes}
                    canEditNotes={permissions.canEditNotes}
                    savingNotes={savingNotes}
                    textareaRef={noteTextareaRef}
                    onChangeDraft={setDraftNotes}
                    onStartEdit={() => {
                      setDraftNotes(trade?.notes || '');
                      setIsEditingNotes(true);
                      focusNotesTextarea();
                    }}
                    onCancelEdit={() => {
                      setDraftNotes(trade?.notes || '');
                      setIsEditingNotes(false);
                    }}
                    onSaveNote={handleSaveNotes}
                    onRequestDeleteNote={() => setConfirmClearNote(true)}
                  />
                )}

                {activeTab === 'charts' && (
                  <TechnicalChartsTab
                    charts={model.charts}
                    maxCharts={MAX_AUDIT_CHARTS}
                    slotsAvailable={model.slotsAvailable}
                    canEditCharts={permissions.canEditCharts}
                    uploading={uploadingChart}
                    uploadError={chartUploadError}
                    confirmDeleteIndex={confirmDeleteChartIdx}
                    onRequestDelete={(idx) => setConfirmDeleteChartIdx(idx)}
                    onCancelDelete={() => setConfirmDeleteChartIdx(null)}
                    onConfirmDelete={handleConfirmDeleteChart}
                    onUploadFiles={handleUploadChartFiles}
                    onExpandChart={(idx) => {
                      setViewerIndex(idx);
                      setViewerOpen(true);
                    }}
                  />
                )}
              </div>
            )}
          </div>

          <TradeModalFooter
            tradeId={model.tradeIdDisplay}
            hasSavedNotes={model.hasSavedNotes}
            activeTab={activeTab}
            isEditingDetails={isEditingDetails}
            canEditNotes={permissions.canEditNotes}
            onCopySuccess={() => showToast('Trade ID copied', 'success', { dedupeKey: 'tam-copy-id' })}
            onNoteAction={handleFooterNoteAction}
          />
        </div>
      </div>

      <ChartImageViewer
        isOpen={viewerOpen}
        charts={model.charts}
        initialIndex={viewerIndex}
        pairLabel={model.instrument}
        onClose={() => setViewerOpen(false)}
      />

      <ConfirmationDialog
        isOpen={pendingCloseConfirm}
        title="Discard unsaved changes?"
        message="You have unsaved edits in this trade audit. Closing now will discard them."
        confirmLabel="Discard"
        cancelLabel="Keep Editing"
        tone="danger"
        onCancel={() => setPendingCloseConfirm(false)}
        onConfirm={() => {
          setPendingCloseConfirm(false);
          triggerClose();
        }}
      />

      <ConfirmationDialog
        isOpen={confirmClearNote}
        title="Delete execution note?"
        message="This will remove your saved execution note from this trade record."
        confirmLabel="Delete Note"
        cancelLabel="Cancel"
        tone="danger"
        busy={savingNotes}
        onCancel={() => setConfirmClearNote(false)}
        onConfirm={handleConfirmClearNote}
      />
    </>
  );
};

export const TradeAuditModal = ({
  trade,
  user,
  initialFocusNotes = false,
  onClose,
  onTradeSynced
}) => {
  const model = useMemo(() => getTradeAuditModel(trade), [trade]);
  const permissions = useMemo(() => getTradeAuditPermissions(trade, user), [trade, user]);
  const tradeKey = trade?._id || trade?.id || '';

  if (!trade || !model) return null;

  return (
    <TradeAuditModalInner
      key={`${tradeKey}-${initialFocusNotes ? 'notes' : 'default'}`}
      trade={trade}
      tradeKey={tradeKey}
      model={model}
      permissions={permissions}
      initialFocusNotes={initialFocusNotes}
      onClose={onClose}
      onTradeSynced={onTradeSynced}
    />
  );
};
