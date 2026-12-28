import React, { useState, useMemo } from 'react';
import { Brain, ChevronDown } from 'lucide-react';
import {
  DeepAnalyticsCard,
  DeepAnalyticsHeader,
  SegmentedControl,
  ExpandableAnalyticsRow,
  ExpandedMetricsStrip,
  WinRateProgress,
  FinancialValue,
  AnalyticsEmptyState
} from './DeepAnalyticsPrimitives';
import {
  computeEmotionalStateRows,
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

export const EmotionalStateCard = ({ breakdowns = null, trades = [] }) => {
  const [sortMode, setSortMode] = useState('best'); // 'best' | 'worst'
  const [showAll, setShowAll] = useState(false);
  const [expandedKey, setExpandedKey] = useState(null);

  const rows = useMemo(
    () => computeEmotionalStateRows({ breakdowns, trades, sortMode }),
    [breakdowns, trades, sortMode]
  );

  const visibleRows = showAll ? rows : rows.slice(0, DEFAULT_VISIBLE_ROWS);
  const hasMoreThanDefault = rows.length > DEFAULT_VISIBLE_ROWS;

  return (
    <DeepAnalyticsCard ariaLabel="Trader Emotional State Matrix">
      <DeepAnalyticsHeader
        icon={Brain}
        iconTone="purple"
        title="Emotional State"
        rightSlot={(
          <SegmentedControl
            value={sortMode}
            onChange={setSortMode}
            accent="purple"
            ariaLabel="Sort emotional states by best or worst profitability"
            options={[
              { value: 'best', label: 'Best' },
              { value: 'worst', label: 'Worst' }
            ]}
          />
        )}
      />

      {rows.length === 0 ? (
        <AnalyticsEmptyState message="No emotional data recorded" />
      ) : (
        <div className="da-table-list">
          <div className="da-table-head da-cols-emotion" aria-hidden="true">
            <span>Emotion</span>
            <span className="da-align-right">Trades</span>
            <span className="da-align-right">Win Rate</span>
            <span className="da-align-right">Net P&amp;L</span>
            <span />
          </div>

          <div className="da-rows-stack">
            {visibleRows.map((row) => {
              const isExpanded = expandedKey === row.emotion;
              const avgRStr = formatSignedR(row.avgR);

              const expandedItems = [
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
                  label: 'Avg. Profit / Trade',
                  value: <FinancialValue amountUSD={row.avgProfit} />
                },
                {
                  label: 'Net P&L',
                  value: <FinancialValue amountUSD={row.totalProfit} />
                }
              ];

              return (
                <ExpandableAnalyticsRow
                  key={row.emotion}
                  isExpanded={isExpanded}
                  onToggle={() => setExpandedKey((prev) => (prev === row.emotion ? null : row.emotion))}
                  onCollapse={() => setExpandedKey(null)}
                  ariaLabel={`${row.emotion}: ${row.count} trades, ${formatPercentLabel(row.winRate)}% win rate`}
                  expandedContent={<ExpandedMetricsStrip items={expandedItems} />}
                >
                  <div className="da-row-cells da-cols-emotion">
                    <span className="da-cell-text">{row.emotion}</span>
                    <span className="da-cell-num da-align-right">{row.count.toLocaleString()}</span>
                    <div className="da-cell-winrate">
                      <WinRateProgress winRate={row.winRate} />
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
                <span>{showAll ? 'Show less' : `Show all ${rows.length} states`}</span>
                <ChevronDown size={15} className="da-show-more-chevron" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}
    </DeepAnalyticsCard>
  );
};
