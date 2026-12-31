import React, { useRef } from 'react';
import {
  Check,
  Pencil,
  Camera,
  UploadCloud,
  Link as LinkIcon,
  Trash2,
  Maximize2,
  CheckCircle2,
  Smile
} from 'lucide-react';
import { useCurrency } from '../../context/CurrencyContext';
import {
  EMOTION_OPTIONS,
  MISTAKE_OPTIONS,
  getSessionDisplayLabel,
  formatSummaryDateDisplay,
  getSignedPreviewMetrics
} from '../../utils/addTradeModalHelpers';

const CALM_EMOTIONS = new Set(['Calm', 'Confident', 'Focused']);

export const TradeSummaryCard = ({ form, activeInstrument, onJumpStep }) => {
  const { formatConverted } = useCurrency();
  const {
    result,
    signedProfit,
    signedPips,
    displayR,
    isCompleted
  } = getSignedPreviewMetrics(form);

  const sideIsSell = form.direction === 'Sell';
  const setupText = `${form.setupRating || 'A'} Setup`;
  const levelText = String(form.levelTraded || '').trim() || 'No Level';
  const sessionText = getSessionDisplayLabel(form.session);
  const exitText = form.reasonEarlyExit && form.reasonEarlyExit !== 'None'
    ? `Early Exit: ${form.reasonEarlyExit}`
    : 'Exit as planned';

  const pnlText = isCompleted
    ? formatConverted(signedProfit, { forceSign: true })
    : result;

  const pnlTone = result === 'WIN' ? 'profit' : result === 'LOSS' ? 'loss' : 'neutral';

  return (
    <div className="at-summary-card">
      <div className="at-summary-top-row">
        <div className="at-summary-pair-group">
          <strong className="at-summary-pair">{activeInstrument}</strong>
          <span className={`at-side-pill ${sideIsSell ? 'sell' : 'buy'}`}>
            {sideIsSell ? 'SELL' : 'BUY'}
          </span>
        </div>

        <span className={`at-summary-pnl tabular-nums ${pnlTone}`}>
          {pnlText}
        </span>
      </div>

      <p className="at-summary-line tabular-nums">
        {formatSummaryDateDisplay(form.date)} · {form.time || '00:00'} · {sessionText}
      </p>

      <p className="at-summary-line tabular-nums">
        <strong>{result === 'BE' ? 'BREAKEVEN' : result}</strong>
        {isCompleted ? (
          <>
            {' · '}
            {signedPips > 0 ? `+${signedPips}` : signedPips} Pips
            {' · '}
            {displayR > 0 ? `+${displayR}` : displayR}R
          </>
        ) : (
          <> · {displayR}R Planned</>
        )}
      </p>

      <p className="at-summary-line muted">
        {setupText} · {levelText} · {form.bias}
      </p>

      <div className="at-summary-footer-row">
        <span className="at-summary-exit-text">{exitText}</span>

        <div className="at-summary-jump-links">
          <button
            type="button"
            className="at-jump-btn"
            onClick={() => onJumpStep(1)}
          >
            <Pencil size={12} aria-hidden="true" />
            <span>Details</span>
          </button>
          <button
            type="button"
            className="at-jump-btn"
            onClick={() => onJumpStep(2)}
          >
            <Pencil size={12} aria-hidden="true" />
            <span>Execution</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export const MistakeChips = ({ selectedMistakes = ['None'], onToggle }) => {
  const activeCount = selectedMistakes.filter((m) => m !== 'None').length;

  return (
    <div className="at-field">
      <div className="at-label-split">
        <div>
          <span className="at-label">Psychological &amp; Execution Mistakes</span>
          <p className="at-field-sublabel">Select all that apply</p>
        </div>

        <span className={`at-mistake-count-pill tabular-nums ${activeCount > 0 ? 'has-mistakes' : ''}`}>
          {activeCount === 0
            ? 'No mistakes'
            : `${activeCount} ${activeCount === 1 ? 'mistake' : 'mistakes'} selected`}
        </span>
      </div>

      <div className="at-mistake-chips-wrap" role="group" aria-label="Psychological and Execution Mistakes">
        {MISTAKE_OPTIONS.map((item) => {
          const isNone = item === 'None';
          const isSelected = selectedMistakes.includes(item);
          return (
            <button
              key={item}
              type="button"
              aria-pressed={isSelected}
              className={`at-mistake-chip ${isNone ? 'is-none' : 'is-mistake'} ${isSelected ? 'is-selected' : ''}`}
              onClick={() => onToggle(item)}
            >
              {isSelected && <Check size={13} strokeWidth={2.6} aria-hidden="true" />}
              <span>{item}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const ReviewNotesStep = ({
  form,
  activeInstrument,
  imageMode,
  urlInput,
  isDragging,
  isCompressing,
  fileInputRef,
  onJumpStep,
  onChangeForm,
  onToggleMistake,
  onSetImageMode,
  onSetUrlInput,
  onApplyUrl,
  onFileSelect,
  onDragOver,
  onDragLeave,
  onDrop,
  onRemoveImage,
  onClearImages,
  onZoomImage
}) => {
  const textareaRef = useRef(null);
  const images = Array.isArray(form.images) ? form.images : [];
  const isCalmEmotion = CALM_EMOTIONS.has(form.emotion);

  const handleNotesChange = (e) => {
    const val = e.target.value;
    onChangeForm((prev) => ({ ...prev, notes: val }));
    const el = textareaRef.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = `${Math.min(Math.max(el.scrollHeight, 118), 260)}px`;
    }
  };

  return (
    <div className="at-step-pane" role="region" aria-label="Step 3: Review and Notes">
      {/* SECTION A — TRADE SUMMARY */}
      <TradeSummaryCard
        form={form}
        activeInstrument={activeInstrument}
        onJumpStep={onJumpStep}
      />

      {/* SECTION B — EMOTIONAL STATE (Existing Trade Model Field) */}
      <div className="at-section">
        <div className="at-field">
          <label htmlFor="at-emotion-select" className="at-label">
            Emotional State
          </label>
          <div className="at-input-wrap">
            <Smile
              size={15}
              className={`at-input-icon ${isCalmEmotion ? 'at-emerald-icon' : 'at-warn-icon'}`}
              aria-hidden="true"
            />
            <select
              id="at-emotion-select"
              className="at-input at-select at-input-with-prefix"
              value={form.emotion}
              onChange={(e) => onChangeForm((prev) => ({ ...prev, emotion: e.target.value }))}
            >
              {EMOTION_OPTIONS.map((em) => (
                <option key={em} value={em}>
                  {em}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* SECTION C — PSYCHOLOGICAL & EXECUTION MISTAKES */}
      <div className="at-section">
        <MistakeChips selectedMistakes={form.mistakes} onToggle={onToggleMistake} />
      </div>

      <div className="at-divider" />

      {/* SECTION D — TRADER NOTES */}
      <div className="at-section">
        <div className="at-field">
          <div className="at-label-split">
            <label htmlFor="at-notes-textarea" className="at-label">
              Trade Notes
            </label>
            <span className="at-optional-badge">Optional</span>
          </div>
          <textarea
            ref={textareaRef}
            id="at-notes-textarea"
            className="at-textarea"
            rows={4}
            maxLength={5000}
            placeholder={'What was your technical setup?\nDid you follow your risk management plan?\nHow did you feel during the trade?'}
            value={form.notes}
            onChange={handleNotesChange}
          />
        </div>
      </div>

      {/* SECTION E — TECHNICAL CHARTS & SCREENSHOTS (Existing Optional Cloudinary Integration) */}
      <div className="at-section at-charts-card">
        <div className="at-charts-header">
          <div className="at-charts-title-group">
            <Camera size={16} className="at-emerald-icon" aria-hidden="true" />
            <span className="at-charts-title">Technical Charts</span>
            <span className="at-optional-badge">Optional</span>
          </div>

          <div className="at-charts-mode-switch" role="group" aria-label="Chart upload method">
            <button
              type="button"
              className={`at-mode-btn ${imageMode === 'upload' ? 'is-active' : ''}`}
              onClick={() => onSetImageMode('upload')}
            >
              <UploadCloud size={13} aria-hidden="true" />
              <span>Upload / Paste</span>
            </button>
            <button
              type="button"
              className={`at-mode-btn ${imageMode === 'url' ? 'is-active' : ''}`}
              onClick={() => onSetImageMode('url')}
            >
              <LinkIcon size={13} aria-hidden="true" />
              <span>Image URL</span>
            </button>
          </div>
        </div>

        <input
          type="file"
          ref={fileInputRef}
          accept="image/*"
          multiple
          style={{ display: 'none' }}
          onChange={onFileSelect}
        />

        <div className={`at-charts-grid ${images.length > 0 ? 'has-items' : ''}`}>
          {images.map((imgUrl, idx) => {
            const slotName = idx === 0 ? 'Chart 1 (Setup)' : idx === 1 ? 'Chart 2 (Trigger)' : 'Chart 3 (Exit)';
            return (
              <div key={`${imgUrl}-${idx}`} className="at-chart-slot-card">
                <div className="at-chart-slot-head">
                  <span>{slotName}</span>
                  <button
                    type="button"
                    className="at-chart-remove-btn"
                    onClick={() => onRemoveImage(idx)}
                    aria-label={`Remove ${slotName}`}
                    title="Remove image"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>

                <div
                  className="at-chart-thumb-wrap"
                  role="button"
                  tabIndex={0}
                  onClick={() => onZoomImage(idx)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onZoomImage(idx);
                    }
                  }}
                  aria-label={`Inspect ${slotName}`}
                >
                  <img src={imgUrl} alt={`Trade Chart ${idx + 1}`} />
                  <span className="at-chart-zoom-tag">
                    <Maximize2 size={11} aria-hidden="true" />
                    <span>Zoom</span>
                  </span>
                </div>
              </div>
            );
          })}

          {images.length < 3 && imageMode === 'upload' && (
            <button
              type="button"
              className={`at-dropzone ${isDragging ? 'is-dragging' : ''} ${images.length > 0 ? 'compact' : ''}`}
              disabled={isCompressing}
              onDragOver={onDragOver}
              onDragLeave={onDragLeave}
              onDrop={onDrop}
              onClick={() => fileInputRef.current?.click()}
            >
              <div className="at-dropzone-icon">
                <UploadCloud size={18} className={isCompressing ? 'spin' : ''} aria-hidden="true" />
              </div>
              <strong>
                {isCompressing
                  ? 'Uploading to Cloudinary...'
                  : images.length === 0
                    ? 'Add up to 3 Chart Images'
                    : `+ Add Chart ${images.length + 1} of 3`}
              </strong>
              <span>
                Drop or click to upload • Press <kbd>Ctrl+V</kbd> to paste
              </span>
            </button>
          )}
        </div>

        {images.length < 3 && imageMode === 'url' && (
          <div className="at-url-bar">
            <input
              type="url"
              className="at-input at-input-compact"
              placeholder={`Paste URL for Chart ${images.length + 1} of 3 (https://...)`}
              value={urlInput}
              onChange={(e) => onSetUrlInput(e.target.value)}
            />
            <button
              type="button"
              className="at-btn-secondary at-btn-compact"
              disabled={!urlInput.trim()}
              onClick={onApplyUrl}
            >
              Attach
            </button>
          </div>
        )}

        <div className="at-charts-footer">
          {images.length > 0 ? (
            <span className="at-charts-attached-status">
              <CheckCircle2 size={13} aria-hidden="true" />
              <span>{images.length} of 3 charts attached</span>
            </span>
          ) : (
            <span className="at-charts-muted-hint">
              Attach multi-timeframe screenshots (Setup, Trigger, Exit).
            </span>
          )}

          {images.length > 0 && (
            <button
              type="button"
              className="at-charts-clear-btn"
              onClick={onClearImages}
            >
              Clear All
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
