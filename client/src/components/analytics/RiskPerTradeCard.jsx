import React, { useState, useMemo, useRef, useEffect } from 'react';
import { ShieldCheck } from 'lucide-react';
import {
  DeepAnalyticsCard,
  DeepAnalyticsHeader,
  SegmentedControl,
  AnalyticsEmptyState
} from './DeepAnalyticsPrimitives';
import {
  computeRiskPerTradeDistribution,
  formatPercentLabel
} from '../../utils/deepAnalyticsMetrics';

export const RiskPerTradeCard = ({ breakdowns = null, trades = [] }) => {
  const [displayMode, setDisplayMode] = useState('percent'); // 'count' | 'percent'
  const [activeKey, setActiveKey] = useState(null);
  const [pinnedKey, setPinnedKey] = useState(null);
  const wrapRef = useRef(null);

  const { eligibleTrades, categories } = useMemo(
    () => computeRiskPerTradeDistribution({ breakdowns, trades }),
    [breakdowns, trades]
  );

  const highlightedKey = activeKey || pinnedKey;
  const highlightedItem = useMemo(
    () => categories.find((c) => c.key === highlightedKey) || null,
    [categories, highlightedKey]
  );

  useEffect(() => {
    if (!pinnedKey) return undefined;
    const handleOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setPinnedKey(null);
        setActiveKey(null);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        setPinnedKey(null);
        setActiveKey(null);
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
  }, [pinnedKey]);

  const handleTogglePin = (key) => {
    setPinnedKey((prev) => (prev === key ? null : key));
  };

  return (
    <div ref={wrapRef} className="da-risk-fullrow">
      <DeepAnalyticsCard className="da-risk-card" ariaLabel="Risk Per Trade">
        <DeepAnalyticsHeader
          icon={ShieldCheck}
          iconTone="purple"
          title="Risk Per Trade"
          rightSlot={(
            <div className="da-risk-header-right">
              {highlightedItem && (
                <div className="da-risk-tooltip" role="status">
                  <span className={`da-legend-dot tone-risk-${highlightedItem.tone}`} aria-hidden="true" />
                  <span className="da-risk-tooltip-label">{highlightedItem.label}:</span>
                  <strong>{highlightedItem.count.toLocaleString()}</strong>
                  <span>({formatPercentLabel(highlightedItem.pct)}%)</span>
                </div>
              )}
              <SegmentedControl
                value={displayMode}
                onChange={setDisplayMode}
                accent="purple"
                ariaLabel="Toggle risk distribution between count and percentage"
                options={[
                  { value: 'count', label: 'Count' },
                  { value: 'percent', label: '%' }
                ]}
              />
            </div>
          )}
        />

        {eligibleTrades === 0 ? (
          <AnalyticsEmptyState message="No risk data available" />
        ) : (
          <div className="da-risk-body">
            {/* Full-Width 14px Segmented Bar */}
            <div className="da-risk-bar-region">
              <div
                className="da-segbar-track is-risk"
                role="img"
                aria-label="Risk per trade distribution bar"
                onMouseLeave={() => setActiveKey(null)}
              >
                {categories.map((cat) => {
                  if (cat.exactPct <= 0) return null;
                  const isSelected = highlightedKey === cat.key;
                  const isDimmed = highlightedKey !== null && !isSelected;

                  return (
                    <button
                      key={cat.key}
                      type="button"
                      className={`da-segbar-segment is-interactive tone-risk-${cat.tone}${isSelected ? ' is-highlighted' : ''}${isDimmed ? ' is-dimmed' : ''}`}
                      style={{ width: `${cat.exactPct}%` }}
                      aria-label={`${cat.label}: ${cat.count} trades (${formatPercentLabel(cat.pct)}%)`}
                      aria-pressed={pinnedKey === cat.key}
                      onMouseEnter={() => setActiveKey(cat.key)}
                      onFocus={() => setActiveKey(cat.key)}
                      onBlur={() => setActiveKey(null)}
                      onClick={() => handleTogglePin(cat.key)}
                    />
                  );
                })}
              </div>
            </div>

            {/* 4 Equally-Spaced Category Statistics */}
            <div className="da-risk-stats-grid">
              {categories.map((cat) => {
                const isSelected = highlightedKey === cat.key;
                const isDimmed = highlightedKey !== null && !isSelected;
                const statText = displayMode === 'count'
                  ? cat.count.toLocaleString()
                  : `${formatPercentLabel(cat.pct)}%`;

                return (
                  <button
                    key={cat.key}
                    type="button"
                    className={`da-risk-stat-item tone-${cat.tone}${isSelected ? ' is-highlighted' : ''}${isDimmed ? ' is-dimmed' : ''}`}
                    aria-pressed={pinnedKey === cat.key}
                    onMouseEnter={() => setActiveKey(cat.key)}
                    onMouseLeave={() => setActiveKey(null)}
                    onFocus={() => setActiveKey(cat.key)}
                    onBlur={() => setActiveKey(null)}
                    onClick={() => handleTogglePin(cat.key)}
                  >
                    <div className="da-risk-stat-top">
                      <span className={`da-legend-dot tone-risk-${cat.tone}`} aria-hidden="true" />
                      <span className="da-risk-stat-label">{cat.label}</span>
                    </div>
                    <div className="da-risk-stat-value">{statText}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </DeepAnalyticsCard>
    </div>
  );
};
