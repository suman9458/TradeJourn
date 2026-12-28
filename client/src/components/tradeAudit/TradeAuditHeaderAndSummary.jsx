import React from 'react';
import {
  Coins,
  Bitcoin,
  ChartCandlestick,
  ChartNoAxesCombined,
  Currency,
  ArrowUpRight,
  ArrowDownRight,
  Pencil,
  X,
  ShieldCheck,
  LayoutGrid,
  NotebookPen,
  Images
} from 'lucide-react';
import { getDisciplineRingGeometry } from '../../utils/tradeAuditModalMetrics';

const formatR = (val) => {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return '—';
  const num = Number(val);
  return `${num >= 0 ? '+' : ''}${num.toFixed(2)}R`;
};

const INSTRUMENT_ICON_MAP = {
  gold: Coins,
  crypto: Bitcoin,
  index: ChartNoAxesCombined,
  forex: ChartCandlestick,
  other: Currency
};

export const TradeDirectionBadge = ({ side }) => {
  const isSell = side === 'Sell';
  const ArrowIcon = isSell ? ArrowDownRight : ArrowUpRight;

  return (
    <span className={`tam-direction-badge ${isSell ? 'sell' : 'buy'}`}>
      <ArrowIcon size={13} strokeWidth={2.5} aria-hidden="true" />
      <span>{isSell ? 'SELL' : 'BUY'}</span>
    </span>
  );
};

export const TradeModalHeader = ({
  model,
  permissions,
  isEditingDetails,
  onStartEdit,
  onClose
}) => {
  const IconComp = INSTRUMENT_ICON_MAP[model.instrumentCategory] || Currency;

  return (
    <header className="tam-header">
      <div className="tam-header-left">
        <div className={`tam-instrument-icon is-${model.instrumentCategory}`} aria-hidden="true">
          <IconComp size={26} strokeWidth={2} />
        </div>

        <div className="tam-header-meta-col">
          <div className="tam-title-row">
            <h2 id="tam-modal-title" className="tam-pair-title">
              {model.instrument}
            </h2>
            <TradeDirectionBadge side={model.side} />
            {permissions.isFromMT5 && (
              <span className="tam-source-pill">MT5</span>
            )}
          </div>

          <p className="tam-meta-line">
            <span>{model.formattedDate}</span>
            <span className="tam-meta-dot" aria-hidden="true">•</span>
            <span>{model.timeText}</span>
            <span className="tam-meta-dot" aria-hidden="true">•</span>
            <span>{model.sessionText}</span>
          </p>
        </div>
      </div>

      <div className="tam-header-actions">
        {permissions.canEditDetails && !isEditingDetails && (
          <button
            type="button"
            className="tam-edit-btn"
            onClick={onStartEdit}
            aria-label="Edit trade details"
          >
            <Pencil size={14} aria-hidden="true" />
            <span className="tam-edit-label">Edit</span>
          </button>
        )}

        <button
          type="button"
          className="tam-close-btn"
          onClick={onClose}
          aria-label="Close trade audit modal"
          title="Close (Esc)"
        >
          <X size={19} aria-hidden="true" />
        </button>
      </div>
    </header>
  );
};

export const DisciplineScoreRing = ({ score, tone }) => {
  const geom = getDisciplineRingGeometry(score, 19, 4);

  return (
    <div className={`tam-ring-wrap is-${tone}`} aria-hidden="true">
      <svg
        width={geom.size}
        height={geom.size}
        viewBox={`0 0 ${geom.size} ${geom.size}`}
        className="tam-ring-svg"
      >
        <circle
          cx={geom.center}
          cy={geom.center}
          r={geom.radius}
          fill="none"
          strokeWidth={geom.strokeWidth}
          className="tam-ring-track"
        />
        <circle
          cx={geom.center}
          cy={geom.center}
          r={geom.radius}
          fill="none"
          strokeWidth={geom.strokeWidth}
          strokeLinecap="round"
          strokeDasharray={geom.circumference}
          strokeDashoffset={geom.dashOffset}
          transform={`rotate(-90 ${geom.center} ${geom.center})`}
          className="tam-ring-progress"
        />
      </svg>
      <div className="tam-ring-icon">
        <ShieldCheck size={17} strokeWidth={2.2} />
      </div>
    </div>
  );
};

export const TradePerformanceSummary = ({ model, format, currency }) => {
  const resultClass = model.result === 'WIN'
    ? 'win'
    : model.result === 'LOSS'
      ? 'loss'
      : 'neutral';

  const resultLabel = model.result === 'WIN'
    ? 'Win'
    : model.result === 'LOSS'
      ? 'Loss'
      : model.result === 'BE'
        ? 'Breakeven'
        : model.result === 'PENDING'
          ? 'Pending'
          : model.result === 'DRAFT'
            ? 'Draft'
            : 'Pending';

  const pnlText = model.netPnl !== null
    ? format(model.netPnl, {
        showSign: model.result === 'WIN' || model.result === 'LOSS',
        decimals: currency === 'JPY' ? 0 : 2
      })
    : 'Pending';

  const rText = model.rMultiple !== null ? formatR(model.rMultiple) : '—';

  return (
    <section className="tam-summary-bar" aria-label="Trade performance summary">
      {/* Section 1: Net P&L */}
      <div className="tam-summary-cell tam-summary-pnl">
        <div className="tam-summary-top-row">
          <span className="tam-summary-label">Net P&amp;L</span>
          <span className={`tam-result-pill is-${resultClass}`}>{resultLabel}</span>
        </div>
        <div className="tam-pnl-values">
          <span className={`tam-pnl-main is-${resultClass}`}>{pnlText}</span>
          <span className={`tam-r-val is-${resultClass}`}>{rText}</span>
        </div>
      </div>

      <div className="tam-summary-divider tam-divider-desktop" aria-hidden="true" />

      {/* Section 2: Discipline Audit */}
      <div className="tam-summary-cell tam-summary-discipline">
        <DisciplineScoreRing score={model.disciplineScore} tone={model.disciplineTone} />
        <div className="tam-discipline-text">
          <div className="tam-summary-top-row">
            <span className="tam-summary-label">Discipline</span>
            <span className={`tam-grade-pill is-${model.disciplineTone}`}>
              {model.disciplineGrade}
            </span>
          </div>
          <div className="tam-discipline-score-row">
            {model.hasDisciplineScore ? (
              <>
                <span className="tam-discipline-num">{model.disciplineScore}</span>
                <span className="tam-discipline-max">/ 100</span>
              </>
            ) : (
              <span className="tam-discipline-missing">Not recorded</span>
            )}
          </div>
        </div>
      </div>

      <div className="tam-summary-divider tam-divider-desktop" aria-hidden="true" />

      {/* Section 3: Setup & Emotion */}
      <div className="tam-summary-cell tam-summary-setup">
        <span className="tam-summary-label">Setup &amp; Emotion</span>
        <div className="tam-setup-row">
          <span className="tam-setup-badge">{model.setupRating}</span>
          <span className="tam-meta-dot" aria-hidden="true">•</span>
          <span className="tam-emotion-val">{model.emotion}</span>
        </div>
      </div>
    </section>
  );
};

export const TradeModalTabs = ({
  activeTab,
  notesCount,
  chartsCount,
  maxCharts,
  onSelectTab
}) => {
  const tabs = [
    { key: 'overview', label: 'Overview', icon: LayoutGrid },
    { key: 'notes', label: 'Notes', badge: String(notesCount), icon: NotebookPen },
    { key: 'charts', label: 'Charts', badge: `${chartsCount}/${maxCharts}`, icon: Images }
  ];

  return (
    <nav className="tam-tabs-bar" role="tablist" aria-label="Trade audit sections">
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = activeTab === tab.key;
        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            id={`tam-tab-${tab.key}`}
            aria-selected={isActive}
            aria-controls={`tam-panel-${tab.key}`}
            className={`tam-tab-btn ${isActive ? 'is-active' : ''}`}
            onClick={() => onSelectTab(tab.key)}
          >
            <Icon size={16} aria-hidden="true" />
            <span>{tab.label}</span>
            {tab.badge !== undefined && (
              <span className="tam-tab-counter">{tab.badge}</span>
            )}
          </button>
        );
      })}
    </nav>
  );
};
