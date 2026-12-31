import React from 'react';
import {
  CircleCheck,
  CircleX,
  Minus,
  Clock,
  FileEdit,
  AlertCircle
} from 'lucide-react';
import {
  EXECUTION_RESULT_PRIMARY,
  EXECUTION_RESULT_SECONDARY,
  EARLY_EXIT_OPTIONS,
  getSessionDisplayLabel,
  formatSummaryDateDisplay,
  sanitizeNumericInputString
} from '../../utils/addTradeModalHelpers';

export const ExecutionResultSelector = ({ value, onChange }) => {
  const iconMap = {
    WIN: CircleCheck,
    LOSS: CircleX,
    BE: Minus
  };

  return (
    <div className="at-field">
      <span className="at-label">
        Execution Result <span className="at-req">*</span>
      </span>

      <div className="at-result-primary-grid" role="radiogroup" aria-label="Execution Result">
        {EXECUTION_RESULT_PRIMARY.map((opt) => {
          const IconComp = iconMap[opt.value] || Minus;
          const isSelected = value === opt.value;
          const toneClass = opt.value === 'WIN' ? 'is-win' : opt.value === 'LOSS' ? 'is-loss' : 'is-be';
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={isSelected}
              className={`at-result-btn ${toneClass} ${isSelected ? 'is-selected' : ''}`}
              onClick={() => onChange(opt.value)}
            >
              <IconComp size={18} strokeWidth={2.2} aria-hidden="true" />
              <span className="at-result-btn-text">
                <strong>{opt.label}</strong>
                <small>{opt.sublabel}</small>
              </span>
            </button>
          );
        })}
      </div>

      {/* Preserves PENDING and DRAFT result statuses from the existing app */}
      <div className="at-result-secondary-row">
        {EXECUTION_RESULT_SECONDARY.map((opt) => {
          const isSelected = value === opt.value;
          const SecondaryIcon = opt.value === 'PENDING' ? Clock : FileEdit;
          return (
            <button
              key={opt.value}
              type="button"
              className={`at-result-sec-pill ${isSelected ? 'is-selected' : ''}`}
              aria-pressed={isSelected}
              onClick={() => onChange(opt.value)}
            >
              <SecondaryIcon size={13} aria-hidden="true" />
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const ExecutionStep = ({
  form,
  activeInstrument,
  currency,
  symbol,
  onSelectResult,
  onChangeForm
}) => {
  const isLoss = form.result === 'LOSS';
  const isWin = form.result === 'WIN';
  const isNonFinancial = form.result === 'BE' || form.result === 'PENDING' || form.result === 'DRAFT';

  const pnlLabel = isWin
    ? `Take Profit (${currency})`
    : isLoss
      ? `Loss Amount (${currency})`
      : `Net P&L (${currency})`;

  const formattedStep1Date = formatSummaryDateDisplay(form.date);
  const sideLabel = form.direction === 'Sell' ? 'SELL' : 'BUY';
  const setupText = `${form.setupRating || 'A'} Setup`;
  const levelText = String(form.levelTraded || '').trim() || 'No Level';
  const sessionText = getSessionDisplayLabel(form.session);

  const hasEarlyExitReason = Boolean(form.reasonEarlyExit && form.reasonEarlyExit !== 'None');

  return (
    <div className="at-step-pane" role="region" aria-label="Step 2: Execution">
      {/* Compact Dynamic Step 1 Summary Header */}
      <div className="at-mini-summary">
        <div className="at-mini-summary-top">
          <div className="at-mini-summary-left">
            <strong className="at-mini-pair">{activeInstrument}</strong>
            <span className={`at-side-pill ${form.direction === 'Sell' ? 'sell' : 'buy'}`}>
              {sideLabel}
            </span>
          </div>
          <span className="at-mini-datetime tabular-nums">
            {formattedStep1Date} · {form.time || '00:00'}
          </span>
        </div>
        <div className="at-mini-summary-sub">
          {setupText} · {levelText} · {form.bias} · {sessionText}
        </div>
      </div>

      {/* SECTION A — EXECUTION RESULT */}
      <div className="at-section">
        <ExecutionResultSelector value={form.result} onChange={onSelectResult} />
      </div>

      <div className="at-divider" />

      {/* SECTION B — FINANCIAL DETAILS */}
      <div className="at-section">
        <div className="at-grid-3">
          <div className="at-field">
            <label htmlFor="at-pnl-input" className="at-label">
              {pnlLabel}
            </label>
            <div
              className={`at-input-wrap at-pnl-input-wrap ${
                isWin ? 'is-win' : isLoss ? 'is-loss' : 'is-neutral'
              }`}
            >
              <span className="at-currency-prefix" aria-hidden="true">
                {isLoss ? `-${symbol}` : symbol}
              </span>
              <input
                id="at-pnl-input"
                type="number"
                step="any"
                className="at-input at-input-with-prefix tabular-nums"
                placeholder={currency === 'USD' ? '150' : '1500'}
                disabled={isNonFinancial}
                value={isNonFinancial ? 0 : (form.takeProfit ?? '')}
                onFocus={(e) => e.target.select()}
                onChange={(e) => {
                  const clean = sanitizeNumericInputString(e.target.value);
                  const normalized = isLoss && typeof clean === 'string' ? clean.replace(/^-+/, '') : clean;
                  onChangeForm((prev) => ({ ...prev, takeProfit: normalized }));
                }}
              />
            </div>
            {isLoss && (
              <span className="at-field-hint">
                Stored accurately as negative P&amp;L without double negation.
              </span>
            )}
            {isNonFinancial && (
              <span className="at-field-hint">
                {form.result === 'BE' ? 'Breakeven closes at $0.00.' : 'Set to 0 while open/draft.'}
              </span>
            )}
          </div>

          <div className="at-field">
            <label htmlFor="at-pips-input" className="at-label">
              Pips Captured
            </label>
            <div className="at-input-wrap">
              <input
                id="at-pips-input"
                type="number"
                step="any"
                className="at-input at-input-with-suffix tabular-nums"
                disabled={isNonFinancial}
                value={isNonFinancial ? 0 : (form.pips ?? '')}
                onFocus={(e) => e.target.select()}
                onChange={(e) => {
                  const clean = sanitizeNumericInputString(e.target.value);
                  onChangeForm((prev) => ({ ...prev, pips: clean }));
                }}
              />
              <span className="at-unit-suffix" aria-hidden="true">pips</span>
            </div>
          </div>

          <div className="at-field">
            <label htmlFor="at-rr-input" className="at-label">
              Planned / Realized RR
            </label>
            <div className="at-input-wrap">
              <input
                id="at-rr-input"
                type="number"
                step="0.1"
                min="0"
                max="1000"
                className="at-input at-input-with-suffix tabular-nums"
                value={form.rr ?? ''}
                onFocus={(e) => e.target.select()}
                onChange={(e) => {
                  const clean = sanitizeNumericInputString(e.target.value);
                  onChangeForm((prev) => ({ ...prev, rr: clean }));
                }}
              />
              <span className="at-unit-suffix" aria-hidden="true">R</span>
            </div>
          </div>
        </div>
      </div>

      <div className="at-divider" />

      {/* SECTION C — REASON FOR EARLY EXIT */}
      <div className="at-section">
        <div className="at-field">
          <label htmlFor="at-early-exit-select" className="at-label">
            Reason For Early Exit
          </label>
          <select
            id="at-early-exit-select"
            className="at-input at-select"
            value={form.reasonEarlyExit}
            onChange={(e) => onChangeForm((prev) => ({ ...prev, reasonEarlyExit: e.target.value }))}
          >
            {EARLY_EXIT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {hasEarlyExitReason && (
          <div className="at-early-exit-callout" role="status">
            <AlertCircle size={15} aria-hidden="true" />
            <span>
              <strong>Early Exit Flagged ({form.reasonEarlyExit}):</strong> Tracked in your Early Exit Opportunity Cost &amp; Performance Review diagnostics. Add optional execution thoughts in Step 3.
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
