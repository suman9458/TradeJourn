import React from 'react';
import {
  Calendar,
  CalendarDays,
  CalendarRange,
  CalendarCheck
} from 'lucide-react';
import {
  REVIEW_PERIOD_OPTIONS,
  computePeriodDateWindow,
  formatReviewDateRange
} from '../../utils/reviewMetrics';

const PERIOD_ICONS = {
  daily: Calendar,
  weekly: CalendarDays,
  monthly: CalendarRange,
  yearly: CalendarCheck
};

export const ReviewPeriodSelector = ({
  selectedPeriod,
  dateRange,
  tradeCount,
  hasData,
  onSelectPeriod
}) => {
  const resolvedWindow = dateRange?.endDate
    ? dateRange
    : computePeriodDateWindow(selectedPeriod);
  const rangeLabel = formatReviewDateRange(
    resolvedWindow.startDate,
    resolvedWindow.endDate,
    selectedPeriod
  );

  const activeMeta = REVIEW_PERIOD_OPTIONS.find((p) => p.key === selectedPeriod) || REVIEW_PERIOD_OPTIONS[0];

  return (
    <div className="rv-period-bar">
      <div className="rv-period-segmented" role="tablist" aria-label="Performance review period">
        {REVIEW_PERIOD_OPTIONS.map((opt) => {
          const Icon = PERIOD_ICONS[opt.key] || Calendar;
          const isActive = selectedPeriod === opt.key;
          return (
            <button
              key={opt.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              title={opt.fullLabel}
              className={`rv-period-btn ${isActive ? 'is-active' : ''}`}
              onClick={() => onSelectPeriod(opt.key)}
            >
              <Icon size={14} aria-hidden="true" />
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>

      <div className="rv-period-meta">
        <div className="rv-period-range-pill">
          <Calendar size={13} aria-hidden="true" />
          <span>{rangeLabel || activeMeta.fullLabel}</span>
        </div>
        <span className="rv-period-scope-text">
          {hasData
            ? `${tradeCount} completed trade${tradeCount === 1 ? '' : 's'}`
            : 'No completed trades in period'}
        </span>
      </div>
    </div>
  );
};
