import React, { useState, useMemo } from 'react';
import { Clock3 } from 'lucide-react';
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
  computeSessionPerformanceRows,
  formatPercentLabel,
  clampPercent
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

export const SessionPerformanceCard = ({ breakdowns = null, trades = [] }) => {
  const [metricMode, setMetricMode] = useState('winRate'); // 'winRate' | 'tradeShare'
  const [expandedKey, setExpandedKey] = useState(null);

  const rows = useMemo(
    () => computeSessionPerformanceRows({ breakdowns, trades }),
    [breakdowns, trades]
  );

  return (
    <DeepAnalyticsCard ariaLabel="Session Liquidity & Performance">
      <DeepAnalyticsHeader
        icon={Clock3}
        iconTone="blue"
        title="Sessions"
        rightSlot={(
          <SegmentedControl
            value={metricMode}
            onChange={setMetricMode}
            accent="blue"
            ariaLabel="Toggle session metric between win rate and trade share"
            options={[
              { value: 'winRate', label: 'Win Rate' },
              { value: 'tradeShare', label: 'Trade Share' }
            ]}
          />
        )}
      />

      {rows.length === 0 ? (
        <AnalyticsEmptyState message="No session data available" />
      ) : (
        <div className="da-rows-stack">
          {rows.map((row) => {
            const isExpanded = expandedKey === row.session;
            const barPct = metricMode === 'tradeShare'
              ? clampPercent(row.tradeSharePct)
              : clampPercent(row.winRate);
            const barFillTone = metricMode === 'tradeShare' ? 'blue' : 'emerald';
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
                label: 'Win Rate',
                value: <span>{formatPercentLabel(row.winRate)}%</span>
              },
              {
                label: 'Exact Net P&L',
                value: <FinancialValue amountUSD={row.totalProfit} />
              },
              ...(avgRStr !== null ? [{
                label: 'Avg. R',
                value: (
                  <span className={`da-stat-tone ${row.avgR > 0 ? 'is-profit' : row.avgR < 0 ? 'is-loss' : ''}`}>
                    {avgRStr}
                  </span>
                )
              }] : [])
            ];

            return (
              <ExpandableAnalyticsRow
                key={row.session}
                isExpanded={isExpanded}
                onToggle={() => setExpandedKey((prev) => (prev === row.session ? null : row.session))}
                onCollapse={() => setExpandedKey(null)}
                ariaLabel={`${row.session}: ${row.count} trades, ${formatPercentLabel(barPct)}%`}
                expandedContent={<ExpandedMetricsStrip items={expandedItems} />}
              >
                <div className="da-session-row-content">
                  <div className="da-session-top">
                    <span className="da-session-name">{row.session}</span>
                    <span className="da-session-avg">
                      <span className="da-session-avg-prefix">Avg. </span>
                      <FinancialValue amountUSD={row.avgProfit} compact />
                    </span>
                  </div>
                  <div className="da-session-bottom">
                    <span className="da-session-trades">
                      {row.count.toLocaleString()} {row.count === 1 ? 'trade' : 'trades'}
                    </span>
                    <div className="da-session-track" aria-hidden="true">
                      <div
                        className={`da-session-fill tone-${barFillTone}`}
                        style={{ width: `${barPct > 0 ? barPct : 0}%` }}
                      />
                    </div>
                    <span className="da-session-pct">{formatPercentLabel(barPct)}%</span>
                  </div>
                </div>
              </ExpandableAnalyticsRow>
            );
          })}
        </div>
      )}
    </DeepAnalyticsCard>
  );
};
