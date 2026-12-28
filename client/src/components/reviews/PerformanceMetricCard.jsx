import React from 'react';
import {
  ChartColumn,
  TrendingUp,
  DollarSign,
  Award,
  Clock
} from 'lucide-react';
import {
  getDisciplineGradeFromScore,
  getDisciplineRingGeometry
} from '../../utils/reviewMetrics';

export const PerformanceMetricCard = ({
  title,
  value,
  subText,
  icon: Icon,
  tone = 'neutral',
  prominent = false,
  children
}) => (
  <article className={`rv-kpi-card is-${tone} ${prominent ? 'is-prominent' : ''}`}>
    <div className="rv-kpi-top">
      <span className="rv-kpi-title">{title}</span>
      <span className={`rv-kpi-icon is-${tone}`} aria-hidden="true">
        <Icon size={16} strokeWidth={2.1} />
      </span>
    </div>

    <div className="rv-kpi-body">
      <div className={`rv-kpi-value is-${tone}`}>{value}</div>
      {children}
    </div>

    <p className="rv-kpi-sub">{subText}</p>
  </article>
);

export const PerformanceOverviewGrid = ({
  reviewData,
  loading = false,
  formatUSD
}) => {
  if (loading) {
    return (
      <section className="rv-kpi-grid" aria-label="Performance overview loading">
        {[0, 1, 2, 3, 4].map((idx) => (
          <div key={idx} className="rv-kpi-card rv-kpi-skeleton">
            <div className="rv-skel-line is-sm" />
            <div className="rv-skel-line is-lg" />
            <div className="rv-skel-line is-md" />
          </div>
        ))}
      </section>
    );
  }

  const hasData = Boolean(reviewData?.hasData && (reviewData?.tradeCount || 0) > 0);
  const tradeCount = Number(reviewData?.tradeCount || 0);
  const winRate = Number.isFinite(Number(reviewData?.winRate)) ? Number(reviewData.winRate) : 0;
  const totalProfitUSD = Number.isFinite(Number(reviewData?.totalProfitUSD))
    ? Number(reviewData.totalProfitUSD)
    : 0;
  const avgProfitUSD = Number.isFinite(Number(reviewData?.avgProfitUSD))
    ? Number(reviewData.avgProfitUSD)
    : (tradeCount > 0 ? totalProfitUSD / tradeCount : 0);
  const avgDiscipline = hasData && Number.isFinite(Number(reviewData?.avgDiscipline))
    ? Math.max(0, Math.min(100, Math.round(Number(reviewData.avgDiscipline))))
    : 0;
  const earlyExits = Number(reviewData?.earlyExits || 0);
  const earlyExitPct = Number.isFinite(Number(reviewData?.earlyExitPct))
    ? Number(reviewData.earlyExitPct)
    : 0;

  const hasBreakdown = reviewData?.wins !== undefined && reviewData?.losses !== undefined;
  const wins = Number(reviewData?.wins || 0);
  const losses = Number(reviewData?.losses || 0);
  const be = Number(reviewData?.be || 0);

  const winRateTone = !hasData ? 'neutral' : (winRate >= 50 ? 'profit' : 'loss');
  const pnlTone = !hasData ? 'neutral' : (totalProfitUSD >= 0 ? 'profit' : 'loss');
  const disciplineTone = !hasData
    ? 'neutral'
    : (avgDiscipline >= 75 ? 'profit' : 'purple');
  const disciplineGrade = hasData ? getDisciplineGradeFromScore(avgDiscipline) : 'No audits';
  const ringGeom = getDisciplineRingGeometry(hasData ? avgDiscipline : 0, 14, 3.2);

  const earlyExitTone = !hasData
    ? 'neutral'
    : (earlyExits === 0 ? 'profit' : (earlyExitPct >= 30 ? 'loss' : 'amber'));

  const winBreakdownText = !hasData
    ? 'No completed trades'
    : hasBreakdown
      ? `${wins}W • ${losses}L${be > 0 ? ` • ${be} BE` : ''}`
      : 'Target hit consistency';

  const earlySubText = !hasData
    ? 'No completed trades'
    : earlyExits === 0
      ? 'Full plan adherence • 0% early exits'
      : `Unrealized edge risk • ${earlyExits} early exit${earlyExits === 1 ? '' : 's'}`;

  return (
    <section className="rv-kpi-grid" aria-label="Period performance overview">
      <PerformanceMetricCard
        title="Total Trades"
        value={tradeCount.toLocaleString()}
        subText="Completed trades"
        icon={ChartColumn}
        tone="blue"
      />

      <PerformanceMetricCard
        title="Win Rate"
        value={`${winRate.toFixed(1)}%`}
        subText={winBreakdownText}
        icon={TrendingUp}
        tone={winRateTone}
      >
        <div className="rv-kpi-progress-track" aria-hidden="true">
          <div
            className={`rv-kpi-progress-fill is-${winRateTone}`}
            style={{ width: `${Math.max(0, Math.min(100, winRate))}%` }}
          />
        </div>
      </PerformanceMetricCard>

      <PerformanceMetricCard
        title="Net P&L"
        value={hasData ? formatUSD(totalProfitUSD) : formatUSD(0)}
        subText={hasData ? `${formatUSD(avgProfitUSD)} avg / trade` : 'No realized P&L'}
        icon={DollarSign}
        tone={pnlTone}
        prominent
      />

      <PerformanceMetricCard
        title="Discipline Score"
        value={hasData ? `${avgDiscipline} / 100` : '0 / 100'}
        subText="Process compliance"
        icon={Award}
        tone={disciplineTone}
      >
        <div className="rv-kpi-discipline-extra">
          <svg
            width={ringGeom.size}
            height={ringGeom.size}
            viewBox={`0 0 ${ringGeom.size} ${ringGeom.size}`}
            className="rv-mini-ring"
            aria-hidden="true"
          >
            <circle
              cx={ringGeom.center}
              cy={ringGeom.center}
              r={ringGeom.radius}
              fill="none"
              strokeWidth={ringGeom.strokeWidth}
              className="rv-mini-ring-track"
            />
            <circle
              cx={ringGeom.center}
              cy={ringGeom.center}
              r={ringGeom.radius}
              fill="none"
              strokeWidth={ringGeom.strokeWidth}
              strokeLinecap="round"
              strokeDasharray={ringGeom.circumference}
              strokeDashoffset={ringGeom.dashOffset}
              transform={`rotate(-90 ${ringGeom.center} ${ringGeom.center})`}
              className={`rv-mini-ring-fill is-${disciplineTone}`}
            />
          </svg>
          <span className={`rv-discipline-pill is-${disciplineTone}`}>
            {disciplineGrade}
          </span>
        </div>
      </PerformanceMetricCard>

      <PerformanceMetricCard
        title="Early Exits"
        value={`${earlyExits}`}
        subText={earlySubText}
        icon={Clock}
        tone={earlyExitTone}
      >
        <span className={`rv-early-pct-pill is-${earlyExitTone}`}>
          {earlyExitPct.toFixed(0)}% of period
        </span>
      </PerformanceMetricCard>
    </section>
  );
};
