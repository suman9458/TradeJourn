import React, { useState, useMemo, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { useCurrency } from '../context/CurrencyContext';
import {
  buildFallbackPeriodReview,
  computeReviewMatrices
} from '../utils/reviewMetrics';
import { isCompletedTrade } from '../utils/tradeClassification';
import { ReviewPeriodSelector } from './reviews/ReviewPeriodSelector';
import { PerformanceOverviewGrid } from './reviews/PerformanceMetricCard';
import { EdgeComparisonPanels } from './reviews/EdgeComparisonPanels';
import { TradeHighlightsSection } from './reviews/TradeHighlightCard';
import { TradeAuditModal } from './tradeAudit/TradeAuditModal';

export const ReviewsView = ({
  reviews,
  trades = [],
  loading = false,
  onTradeUpdated
}) => {
  const { user } = useAuth();
  const { currency, format } = useCurrency();
  const [subTab, setSubTab] = useState('daily');
  const [inspectedTrade, setInspectedTrade] = useState(null);

  const formatUSD = useCallback(
    (val) => format(val, { showSign: true, decimals: currency === 'JPY' ? 0 : 2 }),
    [format, currency]
  );

  // Completed local trades fallback (used strictly when full-history server payload is unavailable)
  const completedLocalTrades = useMemo(
    () => (Array.isArray(trades) ? trades.filter(isCompletedTrade) : []),
    [trades]
  );

  // Compute all-time avoidance leaks and proven winning strengths strictly from full-history server matrices
  const matrices = useMemo(() => {
    if (reviews && Object.prototype.hasOwnProperty.call(reviews, 'matrices')) {
      return reviews.matrices || computeReviewMatrices([]);
    }
    return computeReviewMatrices(completedLocalTrades);
  }, [reviews, completedLocalTrades]);

  const fallbackReviewData = useMemo(
    () => buildFallbackPeriodReview(completedLocalTrades, subTab),
    [completedLocalTrades, subTab]
  );

  const serverPeriodReview = reviews?.[subTab];
  const reviewData = (reviews && serverPeriodReview)
    ? serverPeriodReview
    : fallbackReviewData;

  const showSkeleton = Boolean(loading && !reviews && completedLocalTrades.length === 0);

  return (
    <div className="reviews-page poppins-page">
      <ReviewPeriodSelector
        selectedPeriod={subTab}
        dateRange={reviewData?.dateRange}
        tradeCount={reviewData?.tradeCount || 0}
        hasData={Boolean(reviewData?.hasData && (reviewData?.tradeCount || 0) > 0)}
        onSelectPeriod={setSubTab}
      />

      <PerformanceOverviewGrid
        reviewData={reviewData}
        loading={showSkeleton}
        formatUSD={formatUSD}
      />

      <EdgeComparisonPanels
        matrices={matrices}
        loading={showSkeleton}
        formatUSD={formatUSD}
      />

      <TradeHighlightsSection
        reviewData={reviewData}
        loading={showSkeleton}
        formatUSD={formatUSD}
        onViewTrade={(trade) => setInspectedTrade(trade)}
      />

      <TradeAuditModal
        trade={inspectedTrade}
        user={user}
        onClose={() => setInspectedTrade(null)}
        onTradeSynced={(updatedTrade) => {
          setInspectedTrade(updatedTrade);
          if (onTradeUpdated) {
            onTradeUpdated(updatedTrade);
          }
        }}
      />
    </div>
  );
};
