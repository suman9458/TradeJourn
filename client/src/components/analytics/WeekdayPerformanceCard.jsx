import React, { useState, useMemo } from 'react';
import { CalendarDays, ArrowDownUp } from 'lucide-react';
import { useCurrency } from '../../context/CurrencyContext';
import {
  DeepAnalyticsCard,
  DeepAnalyticsHeader,
  SegmentedControl,
  FinancialValue,
  AnalyticsEmptyState
} from './DeepAnalyticsPrimitives';
import {
  computeWeekdayPerformance,
  formatPercentLabel,
  clampPercent
} from '../../utils/deepAnalyticsMetrics';

const formatSignedPips = (val) => {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return '—';
  const rounded = Math.round(Number(val));
  return `${rounded > 0 ? '+' : ''}${rounded}`;
};

export const WeekdayPerformanceCard = ({ breakdowns = null, trades = [] }) => {
  const { formatCompact } = useCurrency();
  const [metricMode, setMetricMode] = useState('netProfit'); // 'netProfit' | 'winRate'
  const [sortMode, setSortMode] = useState('day'); // 'day' | 'best'
  const [selectedDay, setSelectedDay] = useState(null);

  const { rows, bestWeekdayKey } = useMemo(
    () => computeWeekdayPerformance({ breakdowns, trades, metricMode, sortMode }),
    [breakdowns, trades, metricMode, sortMode]
  );

  const activeWeekdayKey = useMemo(() => {
    if (rows.length === 0) return null;
    if (selectedDay && rows.some((r) => r.weekday === selectedDay)) {
      return selectedDay;
    }
    return bestWeekdayKey || rows[0].weekday;
  }, [rows, selectedDay, bestWeekdayKey]);

  const activeRow = useMemo(
    () => rows.find((r) => r.weekday === activeWeekdayKey) || rows[0] || null,
    [rows, activeWeekdayKey]
  );

  const chartScale = useMemo(() => {
    if (rows.length === 0) {
      return { hasNegative: false, posFlex: 1, negFlex: 0, maxPos: 1, maxNeg: 1 };
    }
    if (metricMode === 'winRate') {
      return { hasNegative: false, posFlex: 1, negFlex: 0, maxPos: 100, maxNeg: 0 };
    }
    const maxPosVal = Math.max(0, ...rows.map((r) => r.totalProfit));
    const maxNegVal = Math.max(0, ...rows.map((r) => (r.totalProfit < 0 ? Math.abs(r.totalProfit) : 0)));
    const hasNegative = maxNegVal > 0;
    const totalSpan = maxPosVal + maxNegVal;

    if (totalSpan <= 0) {
      return { hasNegative: false, posFlex: 1, negFlex: 0, maxPos: 1, maxNeg: 1 };
    }

    const rawPosRatio = maxPosVal > 0 ? maxPosVal / totalSpan : 0;
    const rawNegRatio = hasNegative ? maxNegVal / totalSpan : 0;

    return {
      hasNegative,
      posFlex: hasNegative ? (maxPosVal > 0 ? Math.max(0.24, rawPosRatio) : 0.06) : 1,
      negFlex: hasNegative ? Math.max(0.24, rawNegRatio) : 0,
      maxPos: maxPosVal > 0 ? maxPosVal : 1,
      maxNeg: maxNegVal > 0 ? maxNegVal : 1
    };
  }, [rows, metricMode]);

  const toggleSortMode = () => {
    setSortMode((prev) => (prev === 'day' ? 'best' : 'day'));
  };

  return (
    <DeepAnalyticsCard className="da-weekday-card" ariaLabel="Weekday Performance & P&L">
      <DeepAnalyticsHeader
        icon={CalendarDays}
        iconTone="blue"
        title="Weekdays"
        rightSlot={(
          <div className="da-weekday-controls">
            <button
              type="button"
              className={`da-icon-toggle-btn${sortMode === 'best' ? ' is-active' : ''}`}
              onClick={toggleSortMode}
              aria-pressed={sortMode === 'best'}
              title={sortMode === 'day' ? 'Sorted Mon–Sun (click to rank best first)' : 'Sorted best first (click for Mon–Sun)'}
              aria-label={sortMode === 'day' ? 'Sort weekdays by best performance' : 'Sort weekdays Monday to Sunday'}
            >
              <ArrowDownUp size={14} strokeWidth={2.2} />
              <span>{sortMode === 'best' ? 'Ranked' : 'Mon–Sun'}</span>
            </button>
            <SegmentedControl
              value={metricMode}
              onChange={setMetricMode}
              accent="blue"
              ariaLabel="Toggle weekday chart between Net P&L and Win Rate"
              options={[
                { value: 'netProfit', label: 'Net P&L' },
                { value: 'winRate', label: 'Win Rate' }
              ]}
            />
          </div>
        )}
      />

      {rows.length === 0 ? (
        <AnalyticsEmptyState message="No weekday data available" />
      ) : (
        <div className="da-weekday-body">
          <div
            className={`da-wday-chart${chartScale.hasNegative ? ' has-negative' : ''}`}
            role="list"
            aria-label="Weekday performance bar chart"
          >
            {rows.map((row) => {
              const isSelected = row.weekday === activeWeekdayKey;
              const isDimmed = activeWeekdayKey !== null && !isSelected;

              let isNegative = false;
              let valueLabel = '';
              let posHeightPct = 0;
              let negHeightPct = 0;

              if (metricMode === 'winRate') {
                const wr = clampPercent(row.winRate);
                posHeightPct = wr > 0 ? Math.max(6, wr) : 0;
                valueLabel = `${formatPercentLabel(wr)}%`;
              } else {
                isNegative = row.totalProfit < 0;
                valueLabel = formatCompact(row.totalProfit, Math.abs(row.totalProfit) >= 0.005);
                if (row.totalProfit > 0) {
                  posHeightPct = Math.max(6, (row.totalProfit / chartScale.maxPos) * 100);
                } else if (row.totalProfit < 0) {
                  negHeightPct = Math.max(8, (Math.abs(row.totalProfit) / chartScale.maxNeg) * 100);
                }
              }

              const barToneClass = isNegative ? 'is-loss' : 'is-profit';

              return (
                <button
                  key={row.weekday}
                  type="button"
                  role="listitem"
                  className={`da-wday-col${isSelected ? ' is-selected' : ''}${isDimmed ? ' is-dimmed' : ''}`}
                  aria-pressed={isSelected}
                  aria-label={`${row.weekday}: ${valueLabel}, ${row.count} trades, ${formatPercentLabel(row.winRate)}% win rate`}
                  onClick={() => setSelectedDay(row.weekday)}
                >
                  <div className="da-wday-pos-zone" style={{ flex: chartScale.posFlex }}>
                    {!isNegative && (
                      <div className="da-wday-bar-wrap is-pos">
                        <span className={`da-wday-val ${barToneClass}${isSelected ? ' is-selected' : ''}`}>
                          {valueLabel}
                        </span>
                        <div
                          className={`da-wday-bar is-pos ${barToneClass}${isSelected ? ' is-selected' : ''}`}
                          style={{ height: `${posHeightPct}%` }}
                        />
                      </div>
                    )}
                  </div>

                  {chartScale.hasNegative && (
                    <div className="da-wday-neg-zone" style={{ flex: chartScale.negFlex }}>
                      {isNegative && (
                        <div className="da-wday-bar-wrap is-neg">
                          <div
                            className={`da-wday-bar is-neg ${barToneClass}${isSelected ? ' is-selected' : ''}`}
                            style={{ height: `${negHeightPct}%` }}
                          />
                          <span className={`da-wday-val ${barToneClass}${isSelected ? ' is-selected' : ''}`}>
                            {valueLabel}
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  <span className={`da-wday-label${isSelected ? ' is-selected' : ''}`}>
                    {row.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>

          {activeRow && (
            <div className="da-wday-details" aria-live="polite">
              <div className="da-wday-detail-item is-primary">
                <span className="da-wday-detail-label">{activeRow.weekday}</span>
                <span className="da-wday-detail-val">
                  <FinancialValue amountUSD={activeRow.totalProfit} />
                </span>
              </div>
              <div className="da-wday-detail-item">
                <span className="da-wday-detail-label">Trades</span>
                <span className="da-wday-detail-val">{activeRow.count.toLocaleString()}</span>
              </div>
              <div className="da-wday-detail-item">
                <span className="da-wday-detail-label">Win Rate</span>
                <span className="da-wday-detail-val">{formatPercentLabel(activeRow.winRate)}%</span>
              </div>
              <div className="da-wday-detail-item">
                <span className="da-wday-detail-label">Avg. Pips</span>
                <span className={`da-wday-detail-val da-stat-tone ${activeRow.avgPips > 0 ? 'is-profit' : activeRow.avgPips < 0 ? 'is-loss' : ''}`}>
                  {formatSignedPips(activeRow.avgPips)}
                </span>
              </div>
              <div className="da-wday-detail-item">
                <span className="da-wday-detail-label">Avg. P&amp;L</span>
                <span className="da-wday-detail-val">
                  <FinancialValue amountUSD={activeRow.avgProfit} />
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </DeepAnalyticsCard>
  );
};
