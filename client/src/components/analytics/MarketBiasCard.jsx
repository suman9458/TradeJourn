import React, { useState, useMemo } from 'react';
import { Compass } from 'lucide-react';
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
  computeMarketBiasData,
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

export const MarketBiasCard = ({ breakdowns = null, trades = [] }) => {
  const [metricMode, setMetricMode] = useState('netProfit'); // 'netProfit' | 'avgProfit'
  const [expandedKey, setExpandedKey] = useState(null);

  const { rows, distribution } = useMemo(
    () => computeMarketBiasData({ breakdowns, trades }),
    [breakdowns, trades]
  );

  return (
    <DeepAnalyticsCard ariaLabel="Market Bias Execution">
      <DeepAnalyticsHeader
        icon={Compass}
        iconTone="orange"
        title="Market Bias"
        rightSlot={(
          <SegmentedControl
            value={metricMode}
            onChange={setMetricMode}
            accent="orange"
            ariaLabel="Toggle market bias column between Net P&L and Avg. P&L"
            options={[
              { value: 'netProfit', label: 'Net P&L' },
              { value: 'avgProfit', label: 'Avg. P&L' }
            ]}
          />
        )}
      />

      {rows.length === 0 ? (
        <AnalyticsEmptyState message="No market bias data available" />
      ) : (
        <div className="da-bias-body">
          {/* Segmented Horizontal Distribution Bar */}
          <div className="da-segbar-wrap">
            <div className="da-segbar-track is-bias" role="img" aria-label="Market bias distribution">
              {distribution.map((item) => {
                if (item.sharePct <= 0) return null;
                return (
                  <div
                    key={item.bias}
                    className={`da-segbar-segment tone-bias-${item.tone}`}
                    style={{ width: `${item.sharePct}%` }}
                    title={`${item.bias}: ${formatPercentLabel(item.sharePct)}%`}
                  />
                );
              })}
            </div>

            <div className="da-segbar-legend">
              {distribution.map((item) => (
                <div key={item.bias} className="da-legend-item">
                  <span className={`da-legend-dot tone-bias-${item.tone}`} aria-hidden="true" />
                  <span className="da-legend-name">{item.bias}</span>
                  <span className="da-legend-val">{formatPercentLabel(item.sharePct)}%</span>
                </div>
              ))}
            </div>
          </div>

          {/* Expandable Bias Table */}
          <div className="da-table-list">
            <div className="da-table-head da-cols-bias" aria-hidden="true">
              <span>Bias</span>
              <span className="da-align-right">Trades</span>
              <span className="da-align-right">Win Rate</span>
              <span className="da-align-right">{metricMode === 'avgProfit' ? 'Avg. P&L' : 'Net P&L'}</span>
              <span />
            </div>

            <div className="da-rows-stack">
              {rows.map((row) => {
                const isExpanded = expandedKey === row.bias;
                const displayProfit = metricMode === 'avgProfit' ? row.avgProfit : row.totalProfit;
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
                    key={row.bias}
                    isExpanded={isExpanded}
                    onToggle={() => setExpandedKey((prev) => (prev === row.bias ? null : row.bias))}
                    onCollapse={() => setExpandedKey(null)}
                    ariaLabel={`${row.bias}: ${row.count} trades, ${formatPercentLabel(row.winRate)}% win rate`}
                    expandedContent={<ExpandedMetricsStrip items={expandedItems} />}
                  >
                    <div className="da-row-cells da-cols-bias">
                      <div className="da-cell-primary">
                        <span className={`da-bias-badge tone-${row.tone}`}>{row.bias}</span>
                      </div>
                      <span className="da-cell-num da-align-right">{row.count.toLocaleString()}</span>
                      <div className="da-cell-winrate">
                        <WinRateProgress winRate={row.winRate} />
                      </div>
                      <div className="da-cell-fin da-align-right">
                        <FinancialValue amountUSD={displayProfit} />
                      </div>
                    </div>
                  </ExpandableAnalyticsRow>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </DeepAnalyticsCard>
  );
};
