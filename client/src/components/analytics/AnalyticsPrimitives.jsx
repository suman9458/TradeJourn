import React, { useEffect, useRef, useMemo } from 'react';
import { useCountUp } from '../../utils/countUp';
import {
  formatDistCount,
  formatDistPercent,
  computeMultiSegmentDonutArcs
} from '../../utils/distributionCardMetrics';

const DONUT_SIZE = 168;
const DONUT_CENTER = DONUT_SIZE / 2;
const DONUT_RADIUS = 72;
const DONUT_STROKE = 14;
const DONUT_ACTIVE_STROKE = 18;
const DONUT_GAP_PX = 5;
const DONUT_ANIM_MS = 700;

export const AnalyticsCard = ({
  className = '',
  ariaLabel,
  loading = false,
  onClearSelection,
  skeletonRows = 4,
  children
}) => {
  const cardRef = useRef(null);

  useEffect(() => {
    if (typeof onClearSelection !== 'function') return undefined;

    const handleOutside = (e) => {
      if (cardRef.current && !cardRef.current.contains(e.target)) {
        onClearSelection();
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        onClearSelection();
      }
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [onClearSelection]);

  if (loading) {
    return (
      <section
        ref={cardRef}
        className={`modern-panel dist-card ${className}`.trim()}
        aria-label={`${ariaLabel} loading`}
      >
        <div className="dist-card-header">
          <div className="dist-skeleton dist-skeleton-title" />
          <div className="dist-skeleton dist-skeleton-toggle" />
        </div>
        <div className="dist-card-body">
          <div className="dist-donut-col">
            <div className="dist-skeleton dist-skeleton-donut" />
          </div>
          <div className="dist-stats-col">
            {Array.from({ length: skeletonRows }).map((_, idx) => (
              <div key={idx} className="dist-skeleton dist-skeleton-row" />
            ))}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      ref={cardRef}
      className={`modern-panel dist-card ${className}`.trim()}
      aria-label={ariaLabel}
    >
      {children}
    </section>
  );
};

export const CountPercentageToggle = ({ mode = 'percent', onChange, ariaLabel }) => (
  <div className="dist-mode-toggle" role="group" aria-label={ariaLabel}>
    <button
      type="button"
      className={`dist-toggle-btn${mode === 'count' ? ' is-active' : ''}`}
      aria-pressed={mode === 'count'}
      onClick={() => onChange('count')}
    >
      Count
    </button>
    <button
      type="button"
      className={`dist-toggle-btn${mode === 'percent' ? ' is-active' : ''}`}
      aria-pressed={mode === 'percent'}
      onClick={() => onChange('percent')}
    >
      %
    </button>
  </div>
);

export const AnalyticsCardHeader = ({ title, displayMode, onChangeMode }) => (
  <div className="dist-card-header">
    <h3>{title}</h3>
    <CountPercentageToggle
      mode={displayMode}
      onChange={onChangeMode}
      ariaLabel={`${title} count or percentage mode`}
    />
  </div>
);

export const MiniProgressBar = ({ pct = 0, color, height = 3 }) => {
  const safePct = Math.max(0, Math.min(100, Number.isFinite(Number(pct)) ? Number(pct) : 0));
  return (
    <div className="dist-progress-track" style={{ height: `${height}px` }} aria-hidden="true">
      <div
        className="dist-progress-fill"
        style={{
          width: `${safePct}%`,
          backgroundColor: color
        }}
      />
    </div>
  );
};

export const DistributionDonutChart = ({
  items = [],
  total = 0,
  activeItem = null,
  pinnedKey = null,
  onHoverItem,
  onTogglePin,
  ariaLabel
}) => {
  const drawProgress = useCountUp(total > 0 ? 1 : 0, {
    duration: DONUT_ANIM_MS,
    decimals: 4
  });

  const animatedTotal = useCountUp(total, {
    duration: DONUT_ANIM_MS,
    decimals: 0
  });

  const arcs = useMemo(() => computeMultiSegmentDonutArcs({
    items,
    total,
    radius: DONUT_RADIUS,
    strokeWidth: DONUT_STROKE,
    gapPx: DONUT_GAP_PX,
    progress: drawProgress
  }), [items, total, drawProgress]);

  const totalText = formatDistCount(animatedTotal);
  const centerSizeClass = totalText.length >= 7
    ? 'is-compact-xs'
    : totalText.length >= 5
      ? 'is-compact-sm'
      : '';

  const activeKey = activeItem?.key || null;

  return (
    <div
      className="dist-donut-wrap"
      onMouseLeave={() => {
        if (onHoverItem) onHoverItem(null);
      }}
    >
      <svg
        width={DONUT_SIZE}
        height={DONUT_SIZE}
        viewBox={`0 0 ${DONUT_SIZE} ${DONUT_SIZE}`}
        className="dist-donut-svg"
        role="img"
        aria-label={ariaLabel}
      >
        {/* Base neutral ring track */}
        <circle
          cx={DONUT_CENTER}
          cy={DONUT_CENTER}
          r={DONUT_RADIUS}
          className="dist-donut-track"
          strokeWidth={DONUT_STROKE}
          fill="transparent"
        />

        {/* Dynamic circular distribution segments */}
        {arcs.map((arc) => {
          if (arc.dashLength <= 0.1) return null;
          const isSelected = activeKey === arc.key;
          const isDimmed = activeKey !== null && !isSelected;
          const isPinned = pinnedKey === arc.key;

          return (
            <circle
              key={arc.key}
              cx={DONUT_CENTER}
              cy={DONUT_CENTER}
              r={DONUT_RADIUS}
              stroke={arc.color}
              strokeWidth={isSelected ? DONUT_ACTIVE_STROKE : DONUT_STROKE}
              strokeDasharray={arc.dashArray}
              strokeDashoffset={arc.dashOffset}
              strokeLinecap="round"
              fill="transparent"
              transform={`rotate(-90 ${DONUT_CENTER} ${DONUT_CENTER})`}
              className={`dist-donut-segment${isSelected ? ' is-active' : ''}${isDimmed ? ' is-dimmed' : ''}`}
              tabIndex={0}
              role="button"
              aria-pressed={isPinned}
              aria-label={`${arc.name}: ${formatDistCount(arc.count)} trades (${formatDistPercent(arc.pct)}%)`}
              onMouseEnter={() => {
                if (onHoverItem) onHoverItem(arc.key);
              }}
              onFocus={() => {
                if (onHoverItem) onHoverItem(arc.key);
              }}
              onBlur={() => {
                if (onHoverItem) onHoverItem(null);
              }}
              onClick={(e) => {
                e.stopPropagation();
                if (onTogglePin) onTogglePin(arc.key);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  if (onTogglePin) onTogglePin(arc.key);
                }
              }}
            />
          );
        })}
      </svg>

      {/* Pixel-centered Donut Core */}
      <div className="dist-donut-center" aria-hidden="true">
        {activeItem ? (
          <div key={activeItem.key} className="dist-center-selected">
            <div className="dist-center-label-top" title={activeItem.name}>
              {activeItem.name}
            </div>
            <div className={`dist-center-number ${formatDistCount(activeItem.count).length >= 5 ? 'is-compact-sm' : ''}`}>
              {formatDistCount(activeItem.count)}
            </div>
            <div className="dist-center-sub">
              {formatDistPercent(activeItem.pct)}% of trades
            </div>
          </div>
        ) : (
          <div key="total" className="dist-center-default">
            <div className={`dist-center-number ${centerSizeClass}`}>
              {totalText}
            </div>
            <div className="dist-center-sub">Total Trades</div>
          </div>
        )}
      </div>
    </div>
  );
};
