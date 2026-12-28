import React, { useState, useMemo } from 'react';
import { ArrowUpRight, ArrowDownRight } from 'lucide-react';
import { useCountUp } from '../utils/countUp';
import {
  computeWinRateMetrics,
  computeWinRateDonutSegments,
  formatRatePercent
} from '../utils/winRateCardMetrics';

const DONUT_SIZE = 180;
const DONUT_CENTER = DONUT_SIZE / 2;
const DONUT_RADIUS = 76;
const DONUT_STROKE = 14;
const DONUT_CAP_GAP = 6;
const ENTRANCE_DURATION_MS = 800;

/**
 * Institutional-grade Win Rate dashboard card supporting [Count | %] toggle,
 * 800ms ease-out circular donut animation, interactive segment hover tooltips,
 * dark/light themes, responsive stacking, and full edge-case safety.
 */
export const WinRateCard = ({
  totalTrades = 0,
  winningTrades = 0,
  losingTrades = 0,
  breakEvenTrades = 0,
  winRate = null,
  loading = false
}) => {
  const [displayMode, setDisplayMode] = useState('count'); // 'count' | 'percent'
  const [hoveredSegment, setHoveredSegment] = useState(null); // 'win' | 'loss' | null

  const metrics = useMemo(() => computeWinRateMetrics({
    totalTrades,
    winningTrades,
    losingTrades,
    breakEvenTrades,
    winRate
  }), [totalTrades, winningTrades, losingTrades, breakEvenTrades, winRate]);

  // 800ms ease-out entrance animation (respects prefers-reduced-motion inside useCountUp)
  const drawProgress = useCountUp(metrics.total > 0 && !loading ? 1 : 0, {
    duration: ENTRANCE_DURATION_MS,
    decimals: 4
  });

  const animatedWinRate = useCountUp(!loading ? metrics.winRate : 0, {
    duration: ENTRANCE_DURATION_MS,
    decimals: Number.isInteger(metrics.winRate) ? 0 : 1
  });

  const segments = useMemo(() => computeWinRateDonutSegments({
    wins: metrics.wins,
    losses: metrics.losses,
    total: metrics.total,
    radius: DONUT_RADIUS,
    strokeWidth: DONUT_STROKE,
    gapPx: DONUT_CAP_GAP,
    progress: drawProgress
  }), [metrics.wins, metrics.losses, metrics.total, drawProgress]);

  const activeTooltipSegment = useMemo(
    () => segments.find((s) => s.key === hoveredSegment) || null,
    [segments, hoveredSegment]
  );

  const centerRateStr = formatRatePercent(animatedWinRate);
  const winsValueText = displayMode === 'percent'
    ? `${formatRatePercent(metrics.winSharePct)}%`
    : metrics.wins.toLocaleString();
  const lossesValueText = displayMode === 'percent'
    ? `${formatRatePercent(metrics.lossSharePct)}%`
    : metrics.losses.toLocaleString();

  if (loading) {
    return (
      <section className="modern-panel winrate-panel winrate-card" aria-label="Win Rate loading">
        <div className="winrate-card-header">
          <div className="winrate-skeleton winrate-skeleton-title" />
          <div className="winrate-skeleton winrate-skeleton-toggle" />
        </div>
        <div className="winrate-card-body">
          <div className="winrate-skeleton winrate-skeleton-donut" />
          <div className="winrate-stats-col">
            <div className="winrate-skeleton winrate-skeleton-row" />
            <div className="winrate-divider" />
            <div className="winrate-skeleton winrate-skeleton-row" />
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="modern-panel winrate-panel winrate-card" aria-label="Win Rate statistics">
      {/* Header Section */}
      <div className="winrate-card-header">
        <div className="winrate-title-group">
          <h3>Win Rate</h3>
        </div>

        <div className="winrate-mode-toggle" role="group" aria-label="Win rate stat display mode">
          <button
            type="button"
            className={`winrate-toggle-btn${displayMode === 'count' ? ' is-active' : ''}`}
            aria-pressed={displayMode === 'count'}
            onClick={() => setDisplayMode('count')}
          >
            Count
          </button>
          <button
            type="button"
            className={`winrate-toggle-btn${displayMode === 'percent' ? ' is-active' : ''}`}
            aria-pressed={displayMode === 'percent'}
            onClick={() => setDisplayMode('percent')}
          >
            %
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="winrate-card-body">
        {/* Donut Chart on Left */}
        <div
          className="winrate-donut-wrap"
          onMouseLeave={() => setHoveredSegment(null)}
        >
          <svg
            width={DONUT_SIZE}
            height={DONUT_SIZE}
            viewBox={`0 0 ${DONUT_SIZE} ${DONUT_SIZE}`}
            className="winrate-donut-svg"
            role="img"
            aria-label={`Win rate ${formatRatePercent(metrics.winRate)} percent across ${metrics.total} completed trades`}
          >
            {/* Empty Base Track */}
            <circle
              cx={DONUT_CENTER}
              cy={DONUT_CENTER}
              r={DONUT_RADIUS}
              className="winrate-donut-track"
              strokeWidth={DONUT_STROKE}
              fill="transparent"
            />

            {/* Win / Loss Circular Segments */}
            {drawProgress > 0.005 && segments.map((seg) => {
              if (seg.dashLength <= 0.1) return null;
              const isHovered = hoveredSegment === seg.key;
              const isDimmed = hoveredSegment !== null && !isHovered;
              return (
                <circle
                  key={seg.key}
                  cx={DONUT_CENTER}
                  cy={DONUT_CENTER}
                  r={DONUT_RADIUS}
                  stroke={seg.color}
                  strokeWidth={isHovered ? DONUT_STROKE + 2 : DONUT_STROKE}
                  strokeDasharray={seg.dashArray}
                  strokeDashoffset={seg.dashOffset}
                  strokeLinecap="round"
                  fill="transparent"
                  transform={`rotate(${seg.startAngleDeg} ${DONUT_CENTER} ${DONUT_CENTER})`}
                  className={`winrate-donut-segment${isHovered ? ' is-hovered' : ''}${isDimmed ? ' is-dimmed' : ''}`}
                  tabIndex={0}
                  role="button"
                  aria-label={`${seg.label}: ${seg.count} trades (${formatRatePercent(seg.pct)}%)`}
                  onMouseEnter={() => setHoveredSegment(seg.key)}
                  onFocus={() => setHoveredSegment(seg.key)}
                  onBlur={() => setHoveredSegment(null)}
                />
              );
            })}
          </svg>

          {/* Centered Metric Overlay */}
          <div className="winrate-donut-center" aria-hidden="true">
            <div className="winrate-center-pct">
              <span className="winrate-center-num">{centerRateStr}</span>
              <span className="winrate-center-sym">%</span>
            </div>
            <div className="winrate-center-trades">
              {metrics.total.toLocaleString()} {metrics.total === 1 ? 'trade' : 'trades'}
            </div>
          </div>

          {/* Interactive Segment Tooltip */}
          {activeTooltipSegment && (
            <div className="winrate-segment-tooltip" role="status">
              <span
                className="winrate-tooltip-dot"
                style={{ backgroundColor: activeTooltipSegment.color }}
              />
              <span className="winrate-tooltip-text">
                {activeTooltipSegment.label}:{' '}
                <strong>{activeTooltipSegment.count.toLocaleString()}</strong>{' '}
                ({formatRatePercent(activeTooltipSegment.pct)}%)
              </span>
            </div>
          )}
        </div>

        {/* Winning & Losing Statistics on Right */}
        <div className="winrate-stats-col">
          <div
            className={`winrate-stat-row${hoveredSegment === 'win' ? ' is-highlighted' : ''}`}
            tabIndex={metrics.wins > 0 ? 0 : undefined}
            onMouseEnter={() => metrics.wins > 0 && setHoveredSegment('win')}
            onMouseLeave={() => setHoveredSegment(null)}
            onFocus={() => metrics.wins > 0 && setHoveredSegment('win')}
            onBlur={() => setHoveredSegment(null)}
          >
            <div className="winrate-row-left">
              <span className="winrate-icon-box win" aria-hidden="true">
                <ArrowUpRight size={18} />
              </span>
              <span className="winrate-row-label">Wins</span>
            </div>
            <span key={`win-${displayMode}`} className="winrate-row-val">
              {winsValueText}
            </span>
          </div>

          <div className="winrate-divider" role="separator" />

          <div
            className={`winrate-stat-row${hoveredSegment === 'loss' ? ' is-highlighted' : ''}`}
            tabIndex={metrics.losses > 0 ? 0 : undefined}
            onMouseEnter={() => metrics.losses > 0 && setHoveredSegment('loss')}
            onMouseLeave={() => setHoveredSegment(null)}
            onFocus={() => metrics.losses > 0 && setHoveredSegment('loss')}
            onBlur={() => setHoveredSegment(null)}
          >
            <div className="winrate-row-left">
              <span className="winrate-icon-box loss" aria-hidden="true">
                <ArrowDownRight size={18} />
              </span>
              <span className="winrate-row-label">Losses</span>
            </div>
            <span key={`loss-${displayMode}`} className="winrate-row-val">
              {lossesValueText}
            </span>
          </div>

          {metrics.breakEven > 0 && (
            <div className="winrate-be-note">
              Break-Even: {displayMode === 'percent' ? `${formatRatePercent(metrics.breakEvenSharePct)}%` : metrics.breakEven.toLocaleString()}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
