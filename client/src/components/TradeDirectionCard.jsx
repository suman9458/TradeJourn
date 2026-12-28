import React, { useState, useMemo, useCallback } from 'react';
import {
  ArrowUpRight,
  ArrowDownRight,
  TrendingUp,
  TrendingDown,
  Equal
} from 'lucide-react';
import {
  AnalyticsCard,
  AnalyticsCardHeader,
  DistributionDonutChart,
  MiniProgressBar
} from './analytics/AnalyticsPrimitives';
import {
  computeDirectionDistribution,
  formatDistCount,
  formatDistPercent
} from '../utils/distributionCardMetrics';

const TradeDirectionRow = ({
  item,
  displayMode,
  isSelected,
  isPinned,
  onHover,
  onLeave,
  onTogglePin
}) => {
  const isBuy = item.key === 'Buy';
  const Icon = isBuy ? ArrowUpRight : ArrowDownRight;
  const displayValue = displayMode === 'percent'
    ? `${formatDistPercent(item.pct)}%`
    : formatDistCount(item.count);

  return (
    <div
      className={`dist-dir-row${isSelected ? ' is-selected' : ''}`}
      style={isSelected ? { backgroundColor: item.tint } : undefined}
      role="button"
      tabIndex={0}
      aria-pressed={isPinned}
      aria-label={`${item.name} trades: ${formatDistCount(item.count)} (${formatDistPercent(item.pct)}%)`}
      onMouseEnter={() => onHover(item.key)}
      onMouseLeave={onLeave}
      onFocus={() => onHover(item.key)}
      onBlur={onLeave}
      onClick={(e) => {
        e.stopPropagation();
        onTogglePin(item.key);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onTogglePin(item.key);
        }
      }}
    >
      <div className="dist-dir-row-top">
        <div className="dist-dir-left">
          <span
            className={`dist-dir-icon-box ${isBuy ? 'is-buy' : 'is-sell'}`}
            aria-hidden="true"
          >
            <Icon size={19} />
          </span>
          <span className="dist-dir-label">{item.name}</span>
        </div>
        <span key={`${item.key}-${displayMode}`} className="dist-dir-value">
          {displayValue}
        </span>
      </div>
      <div className="dist-dir-bar-wrap">
        <MiniProgressBar pct={item.pct} color={item.color} height={5} />
      </div>
    </div>
  );
};

const DirectionInsightBadge = ({ insight }) => {
  if (!insight) return null;
  const Icon = insight.tone === 'buy'
    ? TrendingUp
    : insight.tone === 'sell'
      ? TrendingDown
      : Equal;

  return (
    <div className={`dist-dir-insight is-${insight.tone}`}>
      <Icon size={15} aria-hidden="true" />
      <span>{insight.label}</span>
    </div>
  );
};

/**
 * Redesigned Trade Direction (Buy vs Sell) card with independent [% | Count] toggle,
 * synchronized circular SVG donut, directional icons, progress bars, and dynamic insight badge.
 */
export const TradeDirectionCard = ({
  breakdowns = null,
  trades = [],
  loading = false
}) => {
  const [displayMode, setDisplayMode] = useState('percent');
  const [hoveredKey, setHoveredKey] = useState(null);
  const [pinnedKey, setPinnedKey] = useState(null);

  const { total, items, insight } = useMemo(
    () => computeDirectionDistribution({ breakdowns, trades }),
    [breakdowns, trades]
  );

  const activeKey = hoveredKey || pinnedKey;
  const activeItem = useMemo(
    () => items.find((it) => it.key === activeKey) || null,
    [items, activeKey]
  );

  const handleTogglePin = useCallback((key) => {
    setPinnedKey((prev) => (prev === key ? null : key));
  }, []);

  const handleClearSelection = useCallback(() => {
    setPinnedKey(null);
    setHoveredKey(null);
  }, []);

  return (
    <AnalyticsCard
      className="direction-dist-card"
      ariaLabel="Trade Direction distribution"
      loading={loading}
      skeletonRows={2}
      onClearSelection={handleClearSelection}
    >
      <AnalyticsCardHeader
        title="Trade Direction"
        displayMode={displayMode}
        onChangeMode={setDisplayMode}
      />

      <div className="dist-card-body">
        <div className="dist-donut-col">
          <DistributionDonutChart
            items={items}
            total={total}
            activeItem={activeItem}
            pinnedKey={pinnedKey}
            onHoverItem={setHoveredKey}
            onTogglePin={handleTogglePin}
            ariaLabel={`Trade Direction across ${formatDistCount(total)} completed trades`}
          />
        </div>

        <div className="dist-stats-col">
          {total === 0 ? (
            <div className="dist-empty-state">No trade data available</div>
          ) : (
            <div className="dist-dir-col">
              {items.map((item, idx) => (
                <React.Fragment key={item.key}>
                  {idx > 0 && <div className="dist-dir-divider" role="separator" />}
                  <TradeDirectionRow
                    item={item}
                    displayMode={displayMode}
                    isSelected={activeKey === item.key}
                    isPinned={pinnedKey === item.key}
                    onHover={setHoveredKey}
                    onLeave={() => setHoveredKey(null)}
                    onTogglePin={handleTogglePin}
                  />
                </React.Fragment>
              ))}
              <DirectionInsightBadge insight={insight} />
            </div>
          )}
        </div>
      </div>
    </AnalyticsCard>
  );
};
