import React, { useState, useRef, useEffect } from 'react';
import { CheckCircle2, Eye, Plus, Check, Copy } from 'lucide-react';
import { useCurrency } from '../../context/CurrencyContext';
import {
  normalizeTradeResult,
  normalizeSetupRating,
  getTradeDisplaySide,
  getTradeProfitUSD,
  getTradePips,
  getTradeR
} from '../../utils/tradeClassification';
import { formatSummaryDateDisplay, getSessionDisplayLabel } from '../../utils/addTradeModalHelpers';

export const TradeSuccessState = ({
  savedTrade,
  isEditMode = false,
  onViewTrade,
  onAddAnother,
  onDone
}) => {
  const { format } = useCurrency();
  const [copiedId, setCopiedId] = useState(false);
  const copyTimerRef = useRef(null);

  useEffect(() => () => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
  }, []);

  if (!savedTrade) return null;

  const side = getTradeDisplaySide(savedTrade);
  const result = normalizeTradeResult(savedTrade);
  const isCompleted = result === 'WIN' || result === 'LOSS' || result === 'BE';
  const profitUSD = isCompleted ? getTradeProfitUSD(savedTrade) : 0;
  const pips = isCompleted ? getTradePips(savedTrade) : 0;
  const rVal = isCompleted ? getTradeR(savedTrade) : 0;

  const pnlText = isCompleted
    ? format(profitUSD, { forceSign: true })
    : result;

  const pnlClass = result === 'WIN'
    ? 'profit'
    : result === 'LOSS'
      ? 'loss'
      : 'neutral';

  const setupLabel = `${normalizeSetupRating(savedTrade.setupRating, 'A')} Setup`;

  const tradeId = savedTrade.tradeName || String(savedTrade._id || '');

  const handleCopyId = async () => {
    if (!tradeId) return;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(tradeId);
      }
      setCopiedId(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedId(false), 2000);
    } catch {
      // Ignore clipboard denials cleanly
    }
  };

  return (
    <div className="at-success-pane" role="status" aria-live="polite">
      <div className="at-success-icon-wrap" aria-hidden="true">
        <CheckCircle2 size={36} strokeWidth={2.2} />
      </div>

      <h3 className="at-success-title">
        {isEditMode ? 'Trade Updated Successfully' : 'Trade Added Successfully'}
      </h3>
      <p className="at-success-subtitle">
        Verified &amp; saved to your trading journal ledger.
      </p>

      <div className="at-success-id-pill">
        <span className="at-success-id-label">Saved Trade ID</span>
        <code className="at-success-id-code">{tradeId || 'Assigned'}</code>
        {tradeId && (
          <button
            type="button"
            className="at-success-copy-btn"
            onClick={handleCopyId}
            aria-label="Copy Trade ID"
            title="Copy Trade ID"
          >
            {copiedId ? <Check size={13} /> : <Copy size={13} />}
          </button>
        )}
      </div>

      <div className="at-summary-card at-success-summary">
        <div className="at-summary-top-row">
          <div className="at-summary-pair-group">
            <strong className="at-summary-pair">{savedTrade.instrument || 'EURUSD'}</strong>
            <span className={`at-side-pill ${side === 'Sell' ? 'sell' : 'buy'}`}>
              {side === 'Sell' ? 'SELL' : 'BUY'}
            </span>
          </div>
          <span className={`at-summary-pnl tabular-nums ${pnlClass}`}>
            {pnlText}
          </span>
        </div>

        <p className="at-summary-line tabular-nums">
          {formatSummaryDateDisplay(savedTrade.date)} · {savedTrade.time || '00:00'} · {getSessionDisplayLabel(savedTrade.session)}
        </p>

        <p className="at-summary-line tabular-nums">
          <strong>{result === 'BE' ? 'BREAKEVEN' : result}</strong>
          {isCompleted && (
            <>
              {' · '}
              {pips > 0 ? `+${pips}` : pips} Pips
              {' · '}
              {rVal > 0 ? `+${rVal}` : rVal}R
            </>
          )}
        </p>

        <p className="at-summary-line muted">
          {setupLabel} · {savedTrade.levelTraded || 'Not specified'} · {savedTrade.bias || 'Neutral'}
        </p>
      </div>

      <div className="at-success-actions">
        {onViewTrade && (
          <button
            type="button"
            className="at-btn-secondary"
            onClick={() => onViewTrade(savedTrade)}
          >
            <Eye size={15} aria-hidden="true" />
            <span>View Trade</span>
          </button>
        )}

        {!isEditMode && onAddAnother && (
          <button
            type="button"
            className="at-btn-secondary"
            onClick={onAddAnother}
          >
            <Plus size={15} aria-hidden="true" />
            <span>Add Another Trade</span>
          </button>
        )}

        <button
          type="button"
          className="at-btn-primary"
          onClick={onDone}
        >
          <Check size={15} aria-hidden="true" />
          <span>Done</span>
        </button>
      </div>
    </div>
  );
};
