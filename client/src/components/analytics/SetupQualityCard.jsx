import React, { useState, useMemo } from 'react';
import { Layers } from 'lucide-react';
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
  computeSetupQualityRows,
  getSetupBadgeTone,
  formatPercentLabel
} from '../../utils/deepAnalyticsMetrics';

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

export const SetupQualityCard = ({ breakdowns = null, trades = [] }) => {
  const [sortMode, setSortMode] = useState('profit'); // 'az' | 'profit'
  const [expandedKey, setExpandedKey] = useState(null);

  const rows = useMemo(
    () => computeSetupQualityRows({ breakdowns, trades, sortMode }),
    [breakdowns, trades, sortMode]
  );

  return (
    <DeepAnalyticsCard ariaLabel="Setup Quality & Expectancy">
      <DeepAnalyticsHeader
        icon={Layers}
        iconTone="emerald"
        title="Setup Quality"
        rightSlot={(
          <SegmentedControl
            value={sortMode}
            onChange={setSortMode}
            accent="emerald"
            ariaLabel="Sort setups by grade hierarchy or best profit"
            options={[
              { value: 'az', label: 'A–Z' },
              { value: 'profit', label: 'Best P&L' }
            ]}
          />
        )}
      />

      {rows.length === 0 ? (
        <AnalyticsEmptyState message="No setup data available" />
      ) : (
        <div className="da-table-list">
          <div className="da-table-head da-cols-setup" aria-hidden="true">
            <span>Rating</span>
            <span className="da-align-right">Trades</span>
            <span className="da-align-right">Win Rate</span>
            <span className="da-align-right">Net P&amp;L</span>
            <span />
          </div>

          <div className="da-rows-stack">
            {rows.map((row) => {
              const isExpanded = expandedKey === row.setup;
              const badgeTone = getSetupBadgeTone(row.setup);
              const avgRStr = formatSignedR(row.avgR);

              const expandedItems = [
                {
                  label: 'Average Pips',
                  value: (
                    <span className={`da-stat-tone ${row.avgPips > 0 ? 'is-profit' : row.avgPips < 0 ? 'is-loss' : ''}`}>
                      {formatSignedPips(row.avgPips)}
                    </span>
                  )
                },
                {
                  label: 'Avg. Profit / Trade',
                  value: <FinancialValue amountUSD={row.avgProfit} />
                },
                {
                  label: 'Net P&L',
                  value: <FinancialValue amountUSD={row.totalProfit} />
                },
                ...(avgRStr !== null ? [{
                  label: 'Expectancy (Avg. R)',
                  value: (
                    <span className={`da-stat-tone ${row.avgR > 0 ? 'is-profit' : row.avgR < 0 ? 'is-loss' : ''}`}>
                      {avgRStr}
                    </span>
                  )
                }] : [])
              ];

              return (
                <ExpandableAnalyticsRow
                  key={row.setup}
                  isExpanded={isExpanded}
                  onToggle={() => setExpandedKey((prev) => (prev === row.setup ? null : row.setup))}
                  onCollapse={() => setExpandedKey(null)}
                  ariaLabel={`${row.setup}: ${row.count} trades, ${formatPercentLabel(row.winRate)}% win rate`}
                  expandedContent={<ExpandedMetricsStrip items={expandedItems} />}
                >
                  <div className="da-row-cells da-cols-setup">
                    <div className="da-cell-primary">
                      <span className={`da-setup-badge tone-${badgeTone}`}>{row.setup}</span>
                    </div>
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
        </div>
      )}
    </DeepAnalyticsCard>
  );
};
