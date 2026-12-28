import React, { useRef, useState } from 'react';
import {
  TrendingUp,
  TrendingDown,
  MoveHorizontal,
  Maximize2,
  ChevronRight,
  Upload,
  Check,
  Pencil,
  Trash2,
  ImageOff
} from 'lucide-react';
import {
  INSTRUMENT_OPTIONS,
  isValidCalendarDate,
  isValidTimeHHmm,
  normalizeTimeHHmm
} from '../../utils/tradeClassification';

const PRESET_INSTRUMENT_VALUES = new Set(INSTRUMENT_OPTIONS.map((o) => o.value));

export const TradeDetailsList = ({ model, format, currency }) => {
  const biasLower = String(model.macroBias || '').toLowerCase();
  const isBullish = biasLower === 'bullish';
  const isBearish = biasLower === 'bearish';

  const takeProfitDisplay = model.takeProfitValue !== null
    ? format(model.takeProfitValue, { showSign: false, decimals: currency === 'JPY' ? 0 : 2 })
    : 'Not recorded';

  return (
    <div className="tam-details-list">
      {/* Group 1: Market Context */}
      <div className="tam-detail-group">
        <div className="tam-detail-row">
          <span className="tam-detail-label">Macro Bias</span>
          <span className={`tam-detail-value tam-bias-val ${isBullish ? 'is-bullish' : isBearish ? 'is-bearish' : 'is-neutral'}`}>
            {isBullish ? (
              <TrendingUp size={15} aria-hidden="true" />
            ) : isBearish ? (
              <TrendingDown size={15} aria-hidden="true" />
            ) : (
              <MoveHorizontal size={15} aria-hidden="true" />
            )}
            <span>{model.macroBias}</span>
          </span>
        </div>

        <div className="tam-detail-row">
          <span className="tam-detail-label">Market Regime</span>
          <span className="tam-detail-value">{model.marketRegime}</span>
        </div>

        <div className="tam-detail-row">
          <span className="tam-detail-label">Technical Level</span>
          <span className="tam-detail-value">{model.technicalLevel}</span>
        </div>
      </div>

      <div className="tam-detail-divider" aria-hidden="true" />

      {/* Group 2: Trade Execution */}
      <div className="tam-detail-group">
        <div className="tam-detail-row">
          <span className="tam-detail-label">Entry Trigger</span>
          <span className="tam-detail-value">{model.entryTrigger}</span>
        </div>

        <div className="tam-detail-row">
          <span className="tam-detail-label">Take Profit</span>
          <span className="tam-detail-value tam-mono-num">{takeProfitDisplay}</span>
        </div>

        <div className="tam-detail-row">
          <span className="tam-detail-label">Early Exit Catalyst</span>
          <span className="tam-detail-value">{model.earlyExitCatalyst}</span>
        </div>

        <div className="tam-detail-row tam-detail-row-mistakes">
          <span className="tam-detail-label">Mistakes</span>
          <div className="tam-detail-value tam-mistakes-wrap">
            {model.mistakes.length === 0 ? (
              <span className="tam-mistake-none">None</span>
            ) : (
              model.mistakes.map((mistake, idx) => (
                <span key={`${mistake}-${idx}`} className="tam-mistake-badge">
                  {mistake}
                </span>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const TradeOverviewTab = ({
  model,
  format,
  currency,
  canEditCharts,
  uploadingChart,
  onExpandChart,
  onViewAllCharts,
  onUploadFiles
}) => {
  const fileInputRef = useRef(null);
  const [failedPreviewUrl, setFailedPreviewUrl] = useState('');
  const previewUrl = model.charts[0] || '';
  const imgError = Boolean(previewUrl) && failedPreviewUrl === previewUrl;

  return (
    <div id="tam-panel-overview" role="tabpanel" aria-labelledby="tam-tab-overview" className="tam-overview-grid">
      <div className="tam-overview-left">
        <TradeDetailsList model={model} format={format} currency={currency} />
      </div>

      <div className="tam-overview-right">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={(e) => {
            if (e.target.files?.length) {
              onUploadFiles(Array.from(e.target.files));
            }
            e.target.value = '';
          }}
        />

        {previewUrl ? (
          <>
            <div
              className="tam-preview-frame"
              role="button"
              tabIndex={0}
              onClick={() => !imgError && onExpandChart(0)}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && !imgError) {
                  e.preventDefault();
                  onExpandChart(0);
                }
              }}
              aria-label="Expand technical chart 1"
            >
              {imgError ? (
                <div className="tam-preview-broken">
                  <ImageOff size={22} aria-hidden="true" />
                  <span>Chart image unavailable</span>
                </div>
              ) : (
                <img
                  src={previewUrl}
                  alt={`${model.instrument} technical chart 1`}
                  className="tam-preview-img"
                  onLoad={() => setFailedPreviewUrl('')}
                  onError={() => setFailedPreviewUrl(previewUrl)}
                />
              )}

              {!imgError && (
                <button
                  type="button"
                  className="tam-preview-expand-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    onExpandChart(0);
                  }}
                  aria-label="Open full-size chart viewer"
                  title="Expand Chart"
                >
                  <Maximize2 size={15} aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="tam-preview-caption-row">
              <span className="tam-preview-label">Chart 1</span>
              <button
                type="button"
                className="tam-view-charts-link"
                onClick={onViewAllCharts}
              >
                <span>View Charts</span>
                <ChevronRight size={15} aria-hidden="true" />
              </button>
            </div>
          </>
        ) : canEditCharts ? (
          <button
            type="button"
            className="tam-overview-upload-placeholder"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploadingChart}
          >
            <Upload size={22} aria-hidden="true" />
            <span className="tam-upload-primary-text">
              {uploadingChart ? 'Uploading Chart...' : 'Attach Chart'}
            </span>
            <span className="tam-upload-sub-text">
              Click to attach PNG, JPG, or WebP screenshot
            </span>
          </button>
        ) : (
          <div className="tam-overview-empty-readonly">
            <span>No technical charts attached</span>
          </div>
        )}
      </div>
    </div>
  );
};

export const ExecutionNotesTab = ({
  hasSavedNotes,
  savedNotes,
  draftNotes,
  isEditingNotes,
  canEditNotes,
  savingNotes,
  textareaRef,
  onChangeDraft,
  onStartEdit,
  onCancelEdit,
  onSaveNote,
  onRequestDeleteNote
}) => {
  const showEditor = canEditNotes && (!hasSavedNotes || isEditingNotes);
  const trimmedDraft = draftNotes.trim();
  const canSave = trimmedDraft.length > 0 && trimmedDraft !== savedNotes.trim() && !savingNotes;

  return (
    <div id="tam-panel-notes" role="tabpanel" aria-labelledby="tam-tab-notes" className="tam-notes-panel">
      <div className="tam-section-header">
        <h3 className="tam-section-title">Execution Notes</h3>
        {hasSavedNotes && !isEditingNotes && canEditNotes && (
          <button
            type="button"
            className="tam-inline-action-btn"
            onClick={onStartEdit}
          >
            <Pencil size={13} aria-hidden="true" />
            <span>Edit Note</span>
          </button>
        )}
      </div>

      {showEditor ? (
        <div className="tam-notes-editor-wrap">
          <textarea
            ref={textareaRef}
            className="tam-notes-textarea"
            value={draftNotes}
            onChange={(e) => onChangeDraft(e.target.value)}
            placeholder="What confirmed your entry? What would you repeat or change?"
            rows={6}
            aria-label="Execution notes"
          />

          <div className="tam-notes-actions-bar">
            {hasSavedNotes && (
              <button
                type="button"
                className="tam-danger-ghost-btn"
                onClick={onRequestDeleteNote}
                disabled={savingNotes}
              >
                <Trash2 size={14} aria-hidden="true" />
                <span>Delete Note</span>
              </button>
            )}

            <div className="tam-notes-right-btns">
              <button
                type="button"
                className="tam-btn-secondary"
                onClick={onCancelEdit}
                disabled={savingNotes}
              >
                Cancel
              </button>
              <button
                type="button"
                className="tam-btn-primary"
                onClick={onSaveNote}
                disabled={!canSave}
              >
                <Check size={15} aria-hidden="true" />
                <span>{savingNotes ? 'Saving...' : 'Save Note'}</span>
              </button>
            </div>
          </div>
        </div>
      ) : hasSavedNotes ? (
        <div className="tam-notes-reading-card">
          <p className="tam-notes-reading-text">{savedNotes}</p>
        </div>
      ) : (
        <div className="tam-notes-readonly-empty">
          <span>No execution notes recorded for this trade.</span>
        </div>
      )}
    </div>
  );
};

export const ChartThumbnail = ({
  imgUrl,
  index,
  canDelete,
  isConfirmingDelete,
  isBusy,
  onExpand,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete
}) => {
  const [failedUrl, setFailedUrl] = useState('');
  const imgError = Boolean(imgUrl) && failedUrl === imgUrl;

  return (
    <div className="tam-gallery-card">
      <div
        className="tam-gallery-thumb-box"
        role="button"
        tabIndex={0}
        onClick={() => !imgError && !isConfirmingDelete && onExpand(index)}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !imgError && !isConfirmingDelete) {
            e.preventDefault();
            onExpand(index);
          }
        }}
        aria-label={`Inspect chart ${index + 1}`}
      >
        {imgError ? (
          <div className="tam-preview-broken">
            <ImageOff size={20} aria-hidden="true" />
            <span>Failed to load</span>
          </div>
        ) : (
          <img
            src={imgUrl}
            alt={`Technical chart ${index + 1}`}
            className="tam-gallery-img"
            onLoad={() => setFailedUrl('')}
            onError={() => setFailedUrl(imgUrl)}
          />
        )}

        {!imgError && !isConfirmingDelete && (
          <button
            type="button"
            className="tam-gallery-expand-btn"
            onClick={(e) => {
              e.stopPropagation();
              onExpand(index);
            }}
            aria-label={`Expand chart ${index + 1}`}
            title="Expand Chart"
          >
            <Maximize2 size={14} aria-hidden="true" />
          </button>
        )}

        {isConfirmingDelete && (
          <div className="tam-thumb-confirm-overlay" onClick={(e) => e.stopPropagation()}>
            <p className="tam-thumb-confirm-title">Remove this chart?</p>
            <div className="tam-thumb-confirm-actions">
              <button
                type="button"
                className="tam-btn-secondary tam-btn-compact"
                onClick={onCancelDelete}
                disabled={isBusy}
              >
                Cancel
              </button>
              <button
                type="button"
                className="tam-btn-danger tam-btn-compact"
                onClick={() => onConfirmDelete(index)}
                disabled={isBusy}
              >
                {isBusy ? 'Removing...' : 'Remove'}
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="tam-gallery-card-footer">
        <span className="tam-gallery-chart-label">Chart {index + 1}</span>
        {canDelete && (
          <button
            type="button"
            className="tam-gallery-delete-btn"
            onClick={() => onRequestDelete(index)}
            disabled={isBusy}
            aria-label={`Remove chart ${index + 1}`}
            title="Remove chart"
          >
            <Trash2 size={14} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
};

export const ChartUploadCard = ({ uploading, onUploadFiles }) => {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);

  return (
    <div
      className={`tam-upload-card ${dragging ? 'is-dragging' : ''} ${uploading ? 'is-uploading' : ''}`}
      role="button"
      tabIndex={0}
      aria-label="Attach Chart"
      onClick={() => !uploading && inputRef.current?.click()}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !uploading) {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        if (!uploading) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (uploading) return;
        const files = Array.from(e.dataTransfer.files || []);
        if (files.length) onUploadFiles(files);
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        style={{ display: 'none' }}
        onChange={(e) => {
          if (e.target.files?.length) {
            onUploadFiles(Array.from(e.target.files));
          }
          e.target.value = '';
        }}
      />
      <Upload size={22} aria-hidden="true" />
      <span className="tam-upload-primary-text">
        {uploading ? 'Uploading...' : 'Attach Chart'}
      </span>
      <span className="tam-upload-sub-text">Click or drag &amp; drop</span>
    </div>
  );
};

export const TechnicalChartsTab = ({
  charts,
  maxCharts,
  slotsAvailable,
  canEditCharts,
  uploading,
  uploadError,
  confirmDeleteIndex,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
  onUploadFiles,
  onExpandChart
}) => {
  const availabilityText = slotsAvailable === 0
    ? `${maxCharts} of ${maxCharts} attached`
    : `${slotsAvailable} of ${maxCharts} slots available`;

  return (
    <div id="tam-panel-charts" role="tabpanel" aria-labelledby="tam-tab-charts" className="tam-charts-panel">
      <div className="tam-section-header">
        <h3 className="tam-section-title">Technical Charts</h3>
        <span className="tam-slots-label">{availabilityText}</span>
      </div>

      {uploadError && (
        <div className="tam-inline-error" role="alert">
          {uploadError}
        </div>
      )}

      {charts.length === 0 && !canEditCharts ? (
        <div className="tam-notes-readonly-empty">
          <span>No technical charts attached to this trade.</span>
        </div>
      ) : (
        <div className="tam-gallery-grid">
          {charts.map((url, idx) => (
            <ChartThumbnail
              key={`${url}-${idx}`}
              imgUrl={url}
              index={idx}
              canDelete={canEditCharts}
              isConfirmingDelete={confirmDeleteIndex === idx}
              isBusy={uploading}
              onExpand={onExpandChart}
              onRequestDelete={onRequestDelete}
              onCancelDelete={onCancelDelete}
              onConfirmDelete={onConfirmDelete}
            />
          ))}

          {charts.length < maxCharts && canEditCharts && (
            <ChartUploadCard uploading={uploading} onUploadFiles={onUploadFiles} />
          )}
        </div>
      )}
    </div>
  );
};

export const EditTradeDetailsForm = ({
  instrument,
  side,
  date,
  time,
  saving,
  error,
  onChangeInstrument,
  onChangeSide,
  onChangeDate,
  onChangeTime,
  onCancel,
  onSave
}) => {
  const upperPair = String(instrument || '').trim().toUpperCase();
  const isCustomPair = Boolean(upperPair) && !PRESET_INSTRUMENT_VALUES.has(upperPair);
  const [customMode, setCustomMode] = useState(isCustomPair);

  const isDateOk = isValidCalendarDate(String(date || '').trim());
  const isTimeOk = !time || isValidTimeHHmm(String(time || '').trim());
  const isPairOk = upperPair.length > 0;
  const canSubmit = isPairOk && isDateOk && isTimeOk && !saving;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    onSave({
      instrument: upperPair,
      direction: side,
      date: String(date).trim(),
      time: normalizeTimeHHmm(String(time || '00:00').trim())
    });
  };

  return (
    <form className="tam-edit-form" onSubmit={handleSubmit}>
      <div className="tam-section-header">
        <h3 className="tam-section-title">Edit Trade Details</h3>
      </div>

      {error && (
        <div className="tam-inline-error" role="alert">
          {error}
        </div>
      )}

      <div className="tam-edit-grid">
        <div className="tam-form-field">
          <label htmlFor="tam-edit-pair" className="tam-field-label">Trading Pair</label>
          {customMode ? (
            <div className="tam-custom-pair-row">
              <input
                id="tam-edit-pair"
                type="text"
                className="tam-input"
                value={instrument}
                onChange={(e) => onChangeInstrument(e.target.value.toUpperCase())}
                placeholder="e.g. XAUUSD"
                maxLength={60}
                required
              />
              <button
                type="button"
                className="tam-btn-secondary tam-btn-compact"
                onClick={() => {
                  setCustomMode(false);
                  if (!PRESET_INSTRUMENT_VALUES.has(upperPair)) {
                    onChangeInstrument(INSTRUMENT_OPTIONS[0].value);
                  }
                }}
              >
                Presets
              </button>
            </div>
          ) : (
            <select
              id="tam-edit-pair"
              className="tam-input"
              value={PRESET_INSTRUMENT_VALUES.has(upperPair) ? upperPair : '__CUSTOM__'}
              onChange={(e) => {
                if (e.target.value === '__CUSTOM__') {
                  setCustomMode(true);
                } else {
                  onChangeInstrument(e.target.value);
                }
              }}
            >
              {INSTRUMENT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.value}
                </option>
              ))}
              <option value="__CUSTOM__">Other / Custom Pair...</option>
            </select>
          )}
        </div>

        <div className="tam-form-field">
          <span className="tam-field-label">Trade Side</span>
          <div className="tam-side-segmented" role="group" aria-label="Trade Side">
            <button
              type="button"
              className={`tam-side-seg-btn buy ${side === 'Buy' ? 'is-active' : ''}`}
              onClick={() => onChangeSide('Buy')}
            >
              BUY
            </button>
            <button
              type="button"
              className={`tam-side-seg-btn sell ${side === 'Sell' ? 'is-active' : ''}`}
              onClick={() => onChangeSide('Sell')}
            >
              SELL
            </button>
          </div>
        </div>

        <div className="tam-form-field">
          <label htmlFor="tam-edit-date" className="tam-field-label">Trade Date</label>
          <input
            id="tam-edit-date"
            type="date"
            className="tam-input"
            value={date}
            onChange={(e) => onChangeDate(e.target.value)}
            required
          />
        </div>

        <div className="tam-form-field">
          <label htmlFor="tam-edit-time" className="tam-field-label">Trade Time</label>
          <input
            id="tam-edit-time"
            type="time"
            className="tam-input"
            value={time}
            onChange={(e) => onChangeTime(e.target.value)}
            required
          />
        </div>
      </div>

      <div className="tam-edit-actions">
        <button
          type="button"
          className="tam-btn-secondary"
          onClick={onCancel}
          disabled={saving}
        >
          Cancel
        </button>
        <button
          type="submit"
          className="tam-btn-primary"
          disabled={!canSubmit}
        >
          <Check size={15} aria-hidden="true" />
          <span>{saving ? 'Saving...' : 'Save Changes'}</span>
        </button>
      </div>
    </form>
  );
};
