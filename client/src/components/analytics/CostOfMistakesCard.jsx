import React, { useState, useMemo } from 'react';
import { TriangleAlert, ChevronDown } from 'lucide-react';
import {
  DeepAnalyticsCard,
  DeepAnalyticsHeader,
  SegmentedControl,
  ExpandableAnalyticsRow,
  ExpandedMetricsStrip,
  FinancialValue,
  AnalyticsEmptyState
} from './DeepAnalyticsPrimitives';
import {
  computeMistakeCostRows,
  formatPercentLabel
} from '../../utils/deepAnalyticsMetrics';

const DEFAULT_VISIBLE_ROWS = 5;

const formatSignedPips = (val) => {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return '—';
  const rounded = Math.round(Number(val));
  return `${rounded > 0 ? '+' : ''}${rounded}`;
};

const formatSignedR = (val) => {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return null;
  const num = Number(val);
  return `${num > 0 ? '+' : ''}${num.toFixed(2)}R`;
};

export const CostOfMistakesCard = ({ breakdowns = null, trades = [] }) => {
  const [sortMode, setSortMode] = useState('cost'); // 'cost' | 'count'
  const [showAll, setShowAll] = useState(false);
  const [expandedKey, setExpandedKey] = useState(null);

  const rows = useMemo(
    () => computeMistakeCostRows({ breakdowns, trades, sortMode }),
    [breakdowns, trades, sortMode]
  );

  const visibleRows = showAll ? rows : rows.slice(0, DEFAULT_VISIBLE_ROWS);
  const hasMoreThanDefault = rows.length > DEFAULT_VISIBLE_ROWS;

  return (
    <DeepAnalyticsCard ariaLabel="Cost of Mistakes">
      <DeepAnalyticsHeader
        icon={TriangleAlert}
        iconTone="red"
        title="Cost of Mistakes"
        rightSlot={(
          <SegmentedControl
            value={sortMode}
            onChange={setSortMode}
            accent="red"
            ariaLabel="Sort mistakes by financial cost or occurrence count"
            options={[
              { value: 'cost', label: 'Cost' },
              { value: 'count', label: 'Count' }
            ]}
          />
        )}
      />

      {rows.length === 0 ? (
        <AnalyticsEmptyState message="No mistakes recorded" />
      ) : (
        <div className="da-table-list">
          <div className="da-table-head da-cols-mistakes" aria-hidden="true">
            <span>Mistake</span>
            <span className="da-align-right">Count</span>
            <span className="da-mistake-bar-head">{sortMode === 'count' ? 'Frequency' : 'Impact'}</span>
            <span className="da-align-right">Cost</span>
            <span />
          </div>

          <div className="da-rows-stack">
            {visibleRows.map((row) => {
              const isExpanded = expandedKey === row.mistake;
              const avgRStr = formatSignedR(row.avgR);

              const expandedItems = [
                {
                  label: 'Win Rate',
                  value: <span>{formatPercentLabel(row.winRate)}%</span>
                },
                ...(row.avgPips !== null ? [{
                  label: 'Average Pips',
                  value: (
                    <span className={`da-stat-tone ${row.avgPips > 0 ? 'is-profit' : row.avgPips < 0 ? 'is-loss' : ''}`}>
                      {formatSignedPips(row.avgPips)}
                    </span>
                  )
                }] : []),
                ...(avgRStr !== null ? [{
                  label: 'Avg. R',
                  value: (
                    <span className={`da-stat-tone ${row.avgR > 0 ? 'is-profit' : row.avgR < 0 ? 'is-loss' : ''}`}>
                      {avgRStr}
                    </span>
                  )
                }] : []),
                {
                  label: 'Avg. Financial Drain',
                  value: <FinancialValue amountUSD={row.avgProfit} />
                }
              ];

              return (
                <ExpandableAnalyticsRow
                  key={row.mistake}
                  isExpanded={isExpanded}
                  onToggle={() => setExpandedKey((prev) => (prev === row.mistake ? null : row.mistake))}
                  onCollapse={() => setExpandedKey(null)}
                  ariaLabel={`${row.mistake}: ${row.count} occurrences`}
                  expandedContent={<ExpandedMetricsStrip items={expandedItems} />}
                >
                  <div className="da-row-cells da-cols-mistakes">
                    <span className="da-cell-text">{row.mistake}</span>
                    <span className="da-cell-num da-align-right">{row.count.toLocaleString()}</span>
                    <div className="da-mistake-bar-cell">
                      <div className="da-mini-track" aria-hidden="true">
                        <div
                          className="da-mini-fill tone-red"
                          style={{
                            width: `${(sortMode === 'count' ? row.relativeCountPct : row.relativeCostPct) > 0
                              ? (sortMode === 'count' ? row.relativeCountPct : row.relativeCostPct)
                              : 0}%`
                          }}
                        />
                      </div>
                    </div>
                    <div className="da-cell-fin da-align-right">
                      <FinancialValue amountUSD={row.totalProfit} />
                    </div>
                  </div>
                </ExpandableAnalyticsRow>
              );
            })}
          </div>

          {hasMoreThanDefault && (
            <div className="da-show-more-wrap">
              <button
                type="button"
                className={`da-show-more-btn${showAll ? ' is-open' : ''}`}
                aria-expanded={showAll}
                onClick={() => setShowAll((prev) => !prev)}
              >
                <span>{showAll ? 'Show less' : `Show all ${rows.length} mistakes`}</span>
                <ChevronDown size={15} className="da-show-more-chevron" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}
    </DeepAnalyticsCard>
  );
};
