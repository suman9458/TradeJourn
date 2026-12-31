import React from 'react';
import {
  Trophy,
  TrendingDown,
  ShieldCheck,
  ArrowUpRight,
  ArrowDownRight,
  Eye,
  Inbox
} from 'lucide-react';
import {
  normalizeTradeResult,
  getTradeProfitUSD,
  getTradeR
} from '../../utils/reviewMetrics';
import {
  getTradeDisplaySide,
  getTradePips,
  normalizeSetupRating
} from '../../utils/tradeClassification';
import { formatAuditTradeDate } from '../../utils/tradeAuditModalMetrics';

const formatPipsValue = (trade) => {
  if (!trade) return '0.0 Pips';
  const pipsVal = getTradePips(trade);
  const sign = pipsVal > 0 ? '+' : pipsVal < 0 ? '-' : '';
  return `${sign}${Math.abs(pipsVal).toFixed(1)} Pips`;
};

const formatRValue = (trade) => {
  if (!trade) return '—';
  const r = getTradeR(trade);
  return `${r >= 0 ? '+' : ''}${r.toFixed(2)}R`;
};

export const TradeHighlightCard = ({
  variant = 'best', // 'best' | 'worst'
  trade,
  hasCompletedTrades,
  formatUSD,
  onViewTrade
}) => {
  const isBest = variant === 'best';
  const Icon = isBest ? Trophy : TrendingDown;

  if (!trade) {
    return (
      <article className={`rv-highlight-card is-empty is-${variant}`}>
        <header className="rv-highlight-header">
          <span className={`rv-highlight-icon is-${variant}`} aria-hidden="true">
            <Icon size={16} />
          </span>
          <h4 className="rv-highlight-label">{isBest ? 'Best Trade' : 'Worst Trade'}</h4>
        </header>

        <div className="rv-highlight-empty-body">
          <p className="rv-highlight-empty-title">
            {!hasCompletedTrades
              ? 'No completed trades'
              : (isBest ? 'No Winning Trades' : 'No Losing Trades')}
          </p>
          <p className="rv-highlight-empty-sub">
            {!hasCompletedTrades
              ? 'No completed executions recorded in this period.'
              : 'No profitable executions logged in this period.'}
          </p>
        </div>
      </article>
    );
  }

  const side = getTradeDisplaySide(trade);
  const isSell = side === 'Sell';
  const SideIcon = isSell ? ArrowDownRight : ArrowUpRight;
  const pnl = getTradeProfitUSD(trade);
  const instrument = String(trade.instrument || '').trim() || 'Trade';
  const sessionText = String(trade.session || '').trim() || 'Session';
  const dateText = formatAuditTradeDate(trade.date);
  const timeText = String(trade.time || '').trim();
  const setupRating = normalizeSetupRating(trade.setupRating, '');
  const mistakes = Array.isArray(trade.mistakes)
    ? trade.mistakes.map((m) => String(m || '').trim()).filter((m) => m && m !== 'None')
    : [];

  return (
    <article className={`rv-highlight-card is-${variant}`}>
      <header className="rv-highlight-header">
        <div className="rv-highlight-title-wrap">
          <span className={`rv-highlight-icon is-${variant}`} aria-hidden="true">
            <Icon size={16} />
          </span>
          <h4 className="rv-highlight-label">{isBest ? 'Best Trade' : 'Worst Trade'}</h4>
        </div>

        <button
          type="button"
          className="rv-view-trade-btn"
          onClick={() => onViewTrade(trade)}
        >
          <Eye size={14} aria-hidden="true" />
          <span>View Trade</span>
        </button>
      </header>

      <div className="rv-highlight-top-info">
        <div className="rv-highlight-pair-row">
          <span className="rv-highlight-pair">{instrument}</span>
          <span className={`rv-side-badge ${isSell ? 'sell' : 'buy'}`}>
            <SideIcon size={12} strokeWidth={2.5} aria-hidden="true" />
            <span>{isSell ? 'SELL' : 'BUY'}</span>
          </span>
          {setupRating && (
            <span className="rv-setup-pill">{setupRating}</span>
          )}
        </div>

        <p className="rv-highlight-meta">
          {dateText}
          {timeText ? ` • ${timeText}` : ''}
          {` • ${/session$/i.test(sessionText) ? sessionText : `${sessionText} Session`}`}
        </p>
      </div>

      <div className="rv-highlight-metrics">
        <span className={`rv-highlight-pnl is-${isBest ? 'profit' : 'loss'}`}>
          {formatUSD(pnl)}
        </span>
        <span className={`rv-highlight-stat-pill is-${isBest ? 'profit' : 'loss'}`}>
          {formatPipsValue(trade)}
        </span>
        <span className={`rv-highlight-stat-pill is-${isBest ? 'profit' : 'loss'}`}>
          {formatRValue(trade)}
        </span>
      </div>

      {!isBest && mistakes.length > 0 && (
        <div className="rv-highlight-mistakes">
          {mistakes.map((m, idx) => (
            <span key={`${m}-${idx}`} className="rv-mistake-tag">{m}</span>
          ))}
        </div>
      )}

      {trade.tradeName && (
        <div className="rv-highlight-footer">
          <span className="rv-trade-id-label">ID</span>
          <code className="rv-trade-id-code">{trade.tradeName}</code>
        </div>
      )}
    </article>
  );
};

export const NoLossStateCard = ({
  tradeCount,
  wins,
  be
}) => (
  <article className="rv-highlight-card is-clean">
    <header className="rv-highlight-header">
      <div className="rv-highlight-title-wrap">
        <span className="rv-highlight-icon is-clean" aria-hidden="true">
          <ShieldCheck size={16} />
        </span>
        <h4 className="rv-highlight-label is-clean">No Losing Trades</h4>
      </div>
    </header>

    <div className="rv-clean-body">
      <p className="rv-clean-title">100% Capital Preservation</p>
      <p className="rv-clean-sub">
        All completed trades closed in profit or at breakeven.
      </p>

      <div className="rv-clean-stats-grid">
        <div className="rv-clean-stat">
          <span className="rv-clean-stat-val">{tradeCount}</span>
          <span className="rv-clean-stat-lbl">Completed</span>
        </div>
        <div className="rv-clean-stat">
          <span className="rv-clean-stat-val is-profit">{wins}</span>
          <span className="rv-clean-stat-lbl">Wins</span>
        </div>
        <div className="rv-clean-stat">
          <span className="rv-clean-stat-val">{be}</span>
          <span className="rv-clean-stat-lbl">Breakeven</span>
        </div>
        <div className="rv-clean-stat">
          <span className="rv-clean-stat-val is-profit">0</span>
          <span className="rv-clean-stat-lbl">Losses</span>
        </div>
      </div>
    </div>
  </article>
);

export const TradeHighlightsSection = ({
  reviewData,
  loading = false,
  formatUSD,
  onViewTrade
}) => {
  if (loading) {
    return (
      <section className="rv-highlights-grid" aria-label="Trade highlights loading">
        <div className="rv-highlight-card rv-highlight-skeleton" />
        <div className="rv-highlight-card rv-highlight-skeleton" />
      </section>
    );
  }

  const tradeCount = Number(reviewData?.tradeCount || 0);
  const hasCompletedTrades = Boolean(reviewData?.hasData && tradeCount > 0);

  if (!hasCompletedTrades) {
    return (
      <section className="rv-empty-highlights" aria-label="Period trade highlights">
        <div className="rv-empty-highlights-icon" aria-hidden="true">
          <Inbox size={18} />
        </div>
        <div>
          <h4 className="rv-empty-highlights-title">No completed trades</h4>
          <p className="rv-empty-highlights-sub">
            Best and worst trade highlights appear once completed trades exist in the selected review period.
          </p>
        </div>
      </section>
    );
  }

  const hasWinningTrade = Boolean(
    reviewData?.bestTrade && normalizeTradeResult(reviewData.bestTrade) === 'WIN'
  );
  const hasLosingTrade = Boolean(
    reviewData?.worstTrade && normalizeTradeResult(reviewData.worstTrade) === 'LOSS'
  );

  const wins = reviewData?.wins !== undefined
    ? Number(reviewData.wins)
    : (hasWinningTrade ? Math.max(1, Math.round((Number(reviewData.winRate || 0) / 100) * tradeCount)) : 0);
  const be = reviewData?.be !== undefined
    ? Number(reviewData.be)
    : Math.max(0, tradeCount - wins - (hasLosingTrade ? 1 : 0));

  return (
    <section className="rv-highlights-grid" aria-label="Best and worst period trades">
      <TradeHighlightCard
        variant="best"
        trade={hasWinningTrade ? reviewData.bestTrade : null}
        hasCompletedTrades={hasCompletedTrades}
        formatUSD={formatUSD}
        onViewTrade={onViewTrade}
      />

      {hasLosingTrade ? (
        <TradeHighlightCard
          variant="worst"
          trade={reviewData.worstTrade}
          hasCompletedTrades={hasCompletedTrades}
          formatUSD={formatUSD}
          onViewTrade={onViewTrade}
        />
      ) : (
        <NoLossStateCard
          tradeCount={tradeCount}
          wins={wins}
          be={be}
        />
      )}
    </section>
  );
};
