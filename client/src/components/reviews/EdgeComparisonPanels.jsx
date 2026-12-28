import React, { useState } from 'react';
import {
  Clock,
  CalendarDays,
  Layers,
  Coins,
  Target,
  TrendingUp,
  ShieldAlert,
  Check,
  AlertTriangle,
  ChevronDown,
  History
} from 'lucide-react';
import {
  formatProfitFactor,
  getDisciplineGradeFromScore,
  resolveWeaknessCategoryState
} from '../../utils/reviewMetrics';

const formatSignedR = (val) => {
  if (val === undefined || val === null || !Number.isFinite(Number(val))) return '0.00R';
  const num = Number(val);
  return `${num >= 0 ? '+' : ''}${num.toFixed(2)}R`;
};

const formatSessionTitle = (name) => {
  if (!name) return '';
  return /session$/i.test(name) ? name : `${name} Session`;
};

const formatSetupTitle = (name) => {
  if (!name) return '';
  return /setup/i.test(name) ? name : `${name} Setup`;
};

export const PerformanceInsightRow = ({
  icon: Icon,
  label,
  primaryValue,
  supportingText,
  rightPrimary,
  rightSecondary,
  winRatePct = null,
  status = 'neutral', // 'strength' | 'weakness' | 'clear' | 'insufficient'
  badgeText = '',
  expandedItems = [],
  formatUSD,
  isMistakeList = false
}) => {
  const [expanded, setExpanded] = useState(false);
  const canExpand = expandedItems.length > 1;

  return (
    <div className={`rv-insight-row is-${status}`}>
      <div className="rv-insight-main">
        <div className="rv-insight-left">
          <div className={`rv-row-icon is-${status}`} aria-hidden="true">
            <Icon size={16} />
          </div>

          <div className="rv-row-text-col">
            <span className="rv-row-category">{label}</span>
            <strong className="rv-row-primary">{primaryValue}</strong>
            {supportingText && (
              <span className="rv-row-supporting">{supportingText}</span>
            )}
          </div>
        </div>

        <div className="rv-insight-right">
          {rightPrimary && (
            <span className={`rv-row-right-val is-${status}`}>{rightPrimary}</span>
          )}

          {badgeText && (
            <span className={`rv-row-status-pill is-${status}`}>
              {status === 'clear' && <Check size={12} strokeWidth={2.6} aria-hidden="true" />}
              {status === 'weakness' && <AlertTriangle size={12} aria-hidden="true" />}
              <span>{badgeText}</span>
            </span>
          )}

          {rightSecondary && (
            <span className="rv-row-right-sub">{rightSecondary}</span>
          )}

          {winRatePct !== null && Number.isFinite(winRatePct) && (
            <div className="rv-row-bar-track" aria-hidden="true">
              <div
                className="rv-row-bar-fill"
                style={{ width: `${Math.max(0, Math.min(100, winRatePct))}%` }}
              />
            </div>
          )}

          {canExpand && (
            <button
              type="button"
              className="rv-row-expand-btn"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
            >
              <span>{expanded ? 'Hide all' : `+${expandedItems.length - 1} more`}</span>
              <ChevronDown
                size={13}
                className={`rv-row-expand-chevron ${expanded ? 'is-open' : ''}`}
                aria-hidden="true"
              />
            </button>
          )}
        </div>
      </div>

      {canExpand && expanded && (
        <div className="rv-row-expanded-list">
          {expandedItems.map((item, idx) => (
            <div key={`${item.name}-${idx}`} className="rv-expanded-item">
              <span className="rv-expanded-item-name">
                {item.name}
                <span className="rv-expanded-item-meta">
                  {isMistakeList
                    ? `${item.count}x • ${Number(item.lossRate || 0).toFixed(0)}% loss rate`
                    : `${item.count} trade${item.count === 1 ? '' : 's'} • ${Number(item.winRate || 0).toFixed(1)}% WR`}
                </span>
              </span>
              <span className="rv-expanded-item-pnl">
                {formatUSD(item.profit)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const StrengthsPanel = ({
  matrices,
  formatUSD
}) => {
  const hasAudits = Boolean(matrices?.hasAudits);
  const s = matrices?.strengths || {};
  const habits = s.habits || {};
  const hasPositiveEdge = Boolean(s.edge?.hasPositiveEdge);

  const avgDisc = Math.round(Number(habits.avgDiscipline || 0));
  const discGrade = hasAudits ? getDisciplineGradeFromScore(avgDisc) : 'Insufficient data';
  const mistakeFreePct = Number(habits.mistakeFreePct || 0);
  const planHoldPct = Number(habits.planHoldPct || 0);

  return (
    <section className="rv-matrix-panel is-strength" aria-label="Strengths matrix">
      <header className="rv-panel-header is-strength">
        <div className="rv-panel-heading-group">
          <span className="rv-panel-icon is-strength" aria-hidden="true">
            <TrendingUp size={18} />
          </span>
          <div>
            <h3 className="rv-panel-title">Strengths</h3>
            <p className="rv-panel-subtitle">Proven Edge &amp; Trader Strengths Matrix</p>
          </div>
        </div>

        {hasAudits && hasPositiveEdge && (
          <span className="rv-panel-tag is-strength">Live Edge Playbook</span>
        )}
      </header>

      <div className="rv-panel-rows">
        <PerformanceInsightRow
          icon={Clock}
          label="Best Session"
          status={hasAudits && s.hasBestSession ? 'strength' : 'insufficient'}
          primaryValue={hasAudits && s.hasBestSession ? formatSessionTitle(s.session.name) : 'Insufficient data'}
          supportingText={
            hasAudits && s.hasBestSession
              ? `${s.session.count} trade${s.session.count === 1 ? '' : 's'} • PF ${formatProfitFactor(s.session.profitFactor)}`
              : 'More trades required for analysis'
          }
          rightPrimary={hasAudits && s.hasBestSession ? formatUSD(s.session.profit) : ''}
          rightSecondary={hasAudits && s.hasBestSession ? `${s.session.winRate.toFixed(1)}% win rate` : ''}
          winRatePct={hasAudits && s.hasBestSession ? s.session.winRate : null}
          formatUSD={formatUSD}
        />

        <PerformanceInsightRow
          icon={CalendarDays}
          label="Best Trading Day"
          status={hasAudits && s.hasBestDay ? 'strength' : 'insufficient'}
          primaryValue={hasAudits && s.hasBestDay ? s.day.name : 'Insufficient data'}
          supportingText={
            hasAudits && s.hasBestDay
              ? `${s.day.count} trade${s.day.count === 1 ? '' : 's'}`
              : 'More trades required for analysis'
          }
          rightPrimary={hasAudits && s.hasBestDay ? formatUSD(s.day.profit) : ''}
          rightSecondary={hasAudits && s.hasBestDay ? `${s.day.winRate.toFixed(1)}% win rate` : ''}
          winRatePct={hasAudits && s.hasBestDay ? s.day.winRate : null}
          formatUSD={formatUSD}
        />

        <PerformanceInsightRow
          icon={Layers}
          label="Best Setup"
          status={hasAudits && s.hasBestSetup ? 'strength' : 'insufficient'}
          primaryValue={hasAudits && s.hasBestSetup ? formatSetupTitle(s.setup.name) : 'Insufficient data'}
          supportingText={
            hasAudits && s.hasBestSetup
              ? `${s.setup.count} trade${s.setup.count === 1 ? '' : 's'} • ${formatSignedR(s.setup.avgR)} avg`
              : 'More trades required for analysis'
          }
          rightPrimary={hasAudits && s.hasBestSetup ? formatUSD(s.setup.profit) : ''}
          rightSecondary={hasAudits && s.hasBestSetup ? `${s.setup.winRate.toFixed(1)}% win rate` : ''}
          winRatePct={hasAudits && s.hasBestSetup ? s.setup.winRate : null}
          formatUSD={formatUSD}
        />

        <PerformanceInsightRow
          icon={Coins}
          label="Best Pair"
          status={hasAudits && s.hasBestInstrument ? 'strength' : 'insufficient'}
          primaryValue={hasAudits && s.hasBestInstrument ? s.instrument.name : 'Insufficient data'}
          supportingText={
            hasAudits && s.hasBestInstrument
              ? `${s.instrument.count} trade${s.instrument.count === 1 ? '' : 's'} • ${formatSignedR(s.instrument.avgR)} avg`
              : 'More trades required for analysis'
          }
          rightPrimary={hasAudits && s.hasBestInstrument ? formatUSD(s.instrument.profit) : ''}
          rightSecondary={hasAudits && s.hasBestInstrument ? `${s.instrument.winRate.toFixed(1)}% win rate` : ''}
          winRatePct={hasAudits && s.hasBestInstrument ? s.instrument.winRate : null}
          formatUSD={formatUSD}
        />

        <PerformanceInsightRow
          icon={Target}
          label="Discipline"
          status={hasAudits ? 'strength' : 'insufficient'}
          primaryValue={discGrade}
          supportingText={
            hasAudits
              ? `${mistakeFreePct.toFixed(0)}% mistake-free`
              : 'More trades required for analysis'
          }
          rightPrimary={hasAudits ? `${avgDisc} / 100` : ''}
          rightSecondary={hasAudits ? `${planHoldPct.toFixed(0)}% planned exits` : ''}
          winRatePct={hasAudits ? avgDisc : null}
          formatUSD={formatUSD}
        />
      </div>
    </section>
  );
};

export const WeaknessesPanel = ({
  matrices,
  formatUSD
}) => {
  const hasAudits = Boolean(matrices?.hasAudits);
  const a = matrices?.avoidance || {};
  const dLeak = a.disciplineLeak || {};

  const sessionState = resolveWeaknessCategoryState({
    hasAudits,
    hasAvoid: a.hasSessionToAvoid,
    allPositive: a.allSessionsPositive,
    primaryItem: a.session,
    allItems: a.allSessions
  });

  const dayState = resolveWeaknessCategoryState({
    hasAudits,
    hasAvoid: a.hasDayToAvoid,
    allPositive: a.allDaysPositive,
    primaryItem: a.day,
    allItems: a.allDays
  });

  const setupState = resolveWeaknessCategoryState({
    hasAudits,
    hasAvoid: a.hasSetupToAvoid,
    allPositive: a.allSetupsPositive,
    primaryItem: a.setup,
    allItems: a.allSetups
  });

  const pairState = resolveWeaknessCategoryState({
    hasAudits,
    hasAvoid: a.hasInstrumentToAvoid,
    allPositive: a.allInstrumentsPositive,
    primaryItem: a.instrument,
    allItems: a.allInstruments
  });

  const hasDisciplineWeakness = hasAudits && Boolean(dLeak.hasDisciplineLeak);
  const disciplineStatus = !hasAudits
    ? 'insufficient'
    : hasDisciplineWeakness
      ? 'weakness'
      : 'clear';

  const disciplinePrimary = !hasAudits
    ? 'Insufficient data'
    : dLeak.hasTopMistake
      ? dLeak.topMistake.name
      : (dLeak.earlyExitCount > 0)
        ? `${Number(dLeak.earlyExitPct || 0).toFixed(0)}% Early Exits`
        : (dLeak.lowDisciplineCount > 0)
          ? `${Number(dLeak.lowDisciplinePct || 0).toFixed(0)}% Low Discipline`
          : '100% plan adherence';

  const disciplineSupporting = !hasAudits
    ? 'More trades required for analysis'
    : hasDisciplineWeakness
      ? `${dLeak.topMistake ? `${dLeak.topMistake.count}x logged • ` : ''}${Number(dLeak.mistakeRatePct || 0).toFixed(0)}% mistake rate • ${Number(dLeak.earlyExitPct || 0).toFixed(0)}% early exits`
      : '0% early exits • Clean execution';

  const disciplineRightPrimary = hasAudits && dLeak.hasTopMistake && dLeak.topMistake.profit < 0
    ? formatUSD(dLeak.topMistake.profit)
    : '';

  const buildBucketProps = (state, clearPrimary, formatName) => {
    if (state.status === 'insufficient') {
      return {
        status: 'insufficient',
        primaryValue: 'Insufficient data',
        supportingText: 'More trades required for analysis',
        rightPrimary: '',
        rightSecondary: '',
        badgeText: 'Need data',
        expandedItems: []
      };
    }
    if (state.status === 'clear') {
      return {
        status: 'clear',
        primaryValue: clearPrimary,
        supportingText: 'Positive net expectation',
        rightPrimary: '',
        rightSecondary: '',
        badgeText: 'None',
        expandedItems: []
      };
    }
    const b = state.primary;
    return {
      status: 'weakness',
      primaryValue: formatName ? formatName(b.name) : b.name,
      supportingText: `${b.count} trade${b.count === 1 ? '' : 's'} • ${Number(b.winRate || 0).toFixed(1)}% win rate • ${formatSignedR(b.avgR)} avg`,
      rightPrimary: formatUSD(b.profit),
      rightSecondary: '',
      badgeText: 'Avoid',
      expandedItems: state.items
    };
  };

  const sProps = buildBucketProps(sessionState, 'All sessions profitable', formatSessionTitle);
  const dProps = buildBucketProps(dayState, 'All days profitable', (n) => `${n}s`);
  const stProps = buildBucketProps(setupState, 'All setups profitable', formatSetupTitle);
  const pProps = buildBucketProps(pairState, 'All pairs profitable', (n) => n);

  return (
    <section className="rv-matrix-panel is-weakness" aria-label="Weaknesses matrix">
      <header className="rv-panel-header is-weakness">
        <div className="rv-panel-heading-group">
          <span className="rv-panel-icon is-weakness" aria-hidden="true">
            <ShieldAlert size={18} />
          </span>
          <div>
            <h3 className="rv-panel-title">Weaknesses</h3>
            <p className="rv-panel-subtitle">Actionable AI Avoidance Protocol &amp; Execution Matrix</p>
          </div>
        </div>

        {hasAudits && a.hasAnyRisk && (
          <span className="rv-panel-tag is-weakness">Live Capital Shield</span>
        )}
      </header>

      <div className="rv-panel-rows">
        <PerformanceInsightRow
          icon={Clock}
          label="Sessions to Avoid"
          formatUSD={formatUSD}
          {...sProps}
        />

        <PerformanceInsightRow
          icon={CalendarDays}
          label="Days to Avoid"
          formatUSD={formatUSD}
          {...dProps}
        />

        <PerformanceInsightRow
          icon={Layers}
          label="Setups to Avoid"
          formatUSD={formatUSD}
          {...stProps}
        />

        <PerformanceInsightRow
          icon={Coins}
          label="Pairs to Avoid"
          formatUSD={formatUSD}
          {...pProps}
        />

        <PerformanceInsightRow
          icon={Target}
          label="Discipline & Mistake Leaks"
          status={disciplineStatus}
          primaryValue={disciplinePrimary}
          supportingText={disciplineSupporting}
          rightPrimary={disciplineRightPrimary}
          badgeText={
            disciplineStatus === 'insufficient'
              ? 'Need data'
              : disciplineStatus === 'clear'
                ? 'None'
                : 'Leak'
          }
          expandedItems={Array.isArray(dLeak.rankedMistakes) ? dLeak.rankedMistakes : []}
          formatUSD={formatUSD}
          isMistakeList
        />
      </div>
    </section>
  );
};

export const EdgeComparisonPanels = ({
  matrices,
  loading = false,
  formatUSD
}) => {
  if (loading) {
    return (
      <section className="rv-comparison-section" aria-label="Strengths and Weaknesses loading">
        <div className="rv-comparison-grid">
          <div className="rv-matrix-panel rv-panel-skeleton" />
          <div className="rv-matrix-panel rv-panel-skeleton" />
        </div>
      </section>
    );
  }

  const totalCount = Number(matrices?.totalCount || 0);
  const hasAudits = Boolean(matrices?.hasAudits && totalCount > 0);

  return (
    <section className="rv-comparison-section" aria-label="All-time Strengths and Weaknesses">
      <div className="rv-scope-header">
        <div className="rv-scope-badge">
          <History size={13} aria-hidden="true" />
          <span>All-time insights</span>
        </div>
        <span className="rv-scope-summary">
          {hasAudits
            ? `Calculated across all ${totalCount.toLocaleString()} completed trade audits`
            : 'No Trade Audits Logged Yet — historical matrix builds once completed trades are logged'}
        </span>
      </div>

      <div className="rv-comparison-grid">
        <StrengthsPanel matrices={matrices} formatUSD={formatUSD} />
        <WeaknessesPanel matrices={matrices} formatUSD={formatUSD} />
      </div>
    </section>
  );
};
