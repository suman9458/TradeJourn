import React, { useState, useMemo, useCallback } from 'react';
import {
  AnalyticsCard,
  AnalyticsCardHeader,
  DistributionDonutChart,
  MiniProgressBar
} from './analytics/AnalyticsPrimitives';
import {
  computeAssetDistribution,
  formatDistCount,
  formatDistPercent
} from '../utils/distributionCardMetrics';

const AssetDistributionRow = ({
  item,
  displayMode,
  isSelected,
  isPinned,
  onHover,
  onLeave,
  onTogglePin
}) => {
  const displayValue = displayMode === 'percent'
    ? `${formatDistPercent(item.pct)}%`
    : formatDistCount(item.count);

  return (
    <div
      className={`dist-asset-row${isSelected ? ' is-selected' : ''}`}
      style={isSelected ? { backgroundColor: item.tint } : undefined}
      role="button"
      tabIndex={0}
      aria-pressed={isPinned}
      aria-label={`${item.name}: ${formatDistCount(item.count)} trades (${formatDistPercent(item.pct)}%)`}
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
      <div className="dist-asset-row-top">
        <div className="dist-asset-left">
          <span
            className="dist-asset-indicator"
            style={{ backgroundColor: item.color }}
            aria-hidden="true"
          />
          <span className="dist-asset-name" title={item.name}>
            {item.name}
          </span>
        </div>
        <span key={`${item.key}-${displayMode}`} className="dist-asset-value">
          {displayValue}
        </span>
      </div>
      <MiniProgressBar pct={item.pct} color={item.color} height={3} />
    </div>
  );
};

/**
 * Redesigned Trades by Asset distribution card with independent [% | Count] toggle,
 * synchronized multi-segment SVG donut, asset progress bars, and dynamic palette.
 */
export const TradesByAssetCard = ({
  breakdowns = null,
  trades = [],
  loading = false
}) => {
  const [displayMode, setDisplayMode] = useState('percent');
  const [hoveredKey, setHoveredKey] = useState(null);
  const [pinnedKey, setPinnedKey] = useState(null);

  const { total, items } = useMemo(
    () => computeAssetDistribution({ breakdowns, trades }),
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
      className="asset-dist-card"
      ariaLabel="Trades by Asset distribution"
      loading={loading}
      skeletonRows={4}
      onClearSelection={handleClearSelection}
    >
      <AnalyticsCardHeader
        title="Trades by Asset"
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
            ariaLabel={`Trades by Asset across ${formatDistCount(total)} completed trades`}
          />
        </div>

        <div className="dist-stats-col">
          {total === 0 || items.length === 0 ? (
            <div className="dist-empty-state">No trade data available</div>
          ) : (
            <div className="dist-asset-list">
              {items.map((item) => (
                <AssetDistributionRow
                  key={item.key}
                  item={item}
                  displayMode={displayMode}
                  isSelected={activeKey === item.key}
                  isPinned={pinnedKey === item.key}
                  onHover={setHoveredKey}
                  onLeave={() => setHoveredKey(null)}
                  onTogglePin={handleTogglePin}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </AnalyticsCard>
  );
};
