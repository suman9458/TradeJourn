import React, { useMemo } from 'react';
import {
  FinancialValue,
  DeepAnalyticsSkeleton
} from './analytics/DeepAnalyticsPrimitives';
import { SetupQualityCard } from './analytics/SetupQualityCard';
import { SessionPerformanceCard } from './analytics/SessionPerformanceCard';
import { WeekdayPerformanceCard } from './analytics/WeekdayPerformanceCard';
import { MarketBiasCard } from './analytics/MarketBiasCard';
import { EmotionalStateCard } from './analytics/EmotionalStateCard';
import { CostOfMistakesCard } from './analytics/CostOfMistakesCard';
import { RiskPerTradeCard } from './analytics/RiskPerTradeCard';
import { computeDeepAnalyticsSummary } from '../utils/deepAnalyticsMetrics';

export const AnalyticsView = ({ stats = null, breakdowns = null, trades = [], loading = false }) => {
  const summary = useMemo(
    () => computeDeepAnalyticsSummary({ stats, breakdowns, trades }),
    [stats, breakdowns, trades]
  );

  const isInitialLoading = (loading || !breakdowns) && (!trades || trades.length === 0) && !stats;
  if (isInitialLoading) {
    return <DeepAnalyticsSkeleton />;
  }

  return (
    <div className="poppins-page deep-analytics-page da-shell">
      {/* Main Deep Analytics Header */}
      <header className="da-page-header">
        <h2 className="da-page-title">Deep Analytics</h2>
        <div className="da-page-summary">
          <span className="da-summary-trades">
            {summary.totalTrades.toLocaleString()} {summary.totalTrades === 1 ? 'trade' : 'trades'}
          </span>
          <span className="da-summary-dot" aria-hidden="true">•</span>
          <span className="da-summary-pnl-wrap">
            <FinancialValue amountUSD={summary.netProfit} />
            <span className="da-summary-suffix"> net P&amp;L</span>
          </span>
        </div>
      </header>

      {/* Rows 1–3: Balanced Responsive Two-Column Analytics Grid */}
      <div className="da-grid-two-col">
        <SetupQualityCard breakdowns={breakdowns} trades={trades} />
        <SessionPerformanceCard breakdowns={breakdowns} trades={trades} />

        <WeekdayPerformanceCard breakdowns={breakdowns} trades={trades} />
        <MarketBiasCard breakdowns={breakdowns} trades={trades} />

        <EmotionalStateCard breakdowns={breakdowns} trades={trades} />
        <CostOfMistakesCard breakdowns={breakdowns} trades={trades} />
      </div>

      {/* Row 4: Full-Width Risk Distribution */}
      <RiskPerTradeCard breakdowns={breakdowns} trades={trades} />
    </div>
  );
};
