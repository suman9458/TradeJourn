import React, { useId } from 'react';
import { ChevronRight } from 'lucide-react';
import { useCurrency } from '../../context/CurrencyContext';
import { clampPercent, formatPercentLabel, toSafeNum } from '../../utils/deepAnalyticsMetrics';

/**
 * Shared institutional card shell used across all 7 Deep Analytics sections.
 */
export const DeepAnalyticsCard = ({ className = '', ariaLabel, children }) => (
  <section className={`da-card ${className}`.trim()} aria-label={ariaLabel}>
    {children}
  </section>
);

/**
 * Clean header with tinted Lucide icon, title, and optional right-side segmented/sort controls.
 */
export const DeepAnalyticsHeader = ({ icon: IconComponent, iconTone = 'blue', title, rightSlot = null }) => (
  <div className="da-card-header">
    <div className="da-card-title-group">
      {IconComponent && (
        <span className={`da-icon-box tone-${iconTone}`} aria-hidden="true">
          <IconComponent size={18} strokeWidth={2} />
        </span>
      )}
      <h3 className="da-card-title">{title}</h3>
    </div>
    {rightSlot && <div className="da-card-controls">{rightSlot}</div>}
  </div>
);

/**
 * Compact segmented control with independent active state and accent highlight.
 */
export const SegmentedControl = ({ options = [], value, onChange, ariaLabel, accent = 'emerald' }) => (
  <div className={`da-segmented accent-${accent}`} role="group" aria-label={ariaLabel}>
    {options.map((opt) => {
      const isActive = value === opt.value;
      return (
        <button
          key={opt.value}
          type="button"
          className={`da-seg-btn${isActive ? ' is-active' : ''}`}
          aria-pressed={isActive}
          onClick={() => onChange(opt.value)}
        >
          {opt.label}
        </button>
      );
    })}
  </div>
);

/**
 * Theme-aware signed currency value formatter respecting user active currency settings.
 */
export const FinancialValue = ({ amountUSD = 0, compact = false, prefix = '', className = '' }) => {
  const { currency, convert, format, formatCompact } = useCurrency();
  const numeric = toSafeNum(amountUSD, 0);
  const converted = convert(numeric);
  const absConverted = Math.abs(converted);
  const isZero = absConverted < 0.005;
  const toneClass = isZero ? 'is-neutral' : converted > 0 ? 'is-profit' : 'is-loss';

  let text;
  if (compact) {
    text = formatCompact(isZero ? 0 : numeric, !isZero);
  } else {
    const isEffectivelyInt = Math.abs(absConverted - Math.round(absConverted)) < 0.005;
    const decimals = (currency === 'JPY' || isEffectivelyInt) ? 0 : 2;
    text = format(isZero ? 0 : numeric, { showSign: !isZero, decimals });
  }

  return (
    <span className={`da-fin-val ${toneClass} ${className}`.trim()}>
      {prefix ? `${prefix}${text}` : text}
    </span>
  );
};

/**
 * Thin rounded win rate indicator paired with right-aligned percentage label.
 */
export const WinRateProgress = ({ winRate = 0, barTone = 'emerald' }) => {
  const pct = clampPercent(winRate);
  return (
    <div className="da-winrate-cell">
      <div className="da-mini-track" aria-hidden="true">
        <div
          className={`da-mini-fill tone-${barTone}`}
          style={{ width: `${pct > 0 ? pct : 0}%` }}
        />
      </div>
      <span className="da-winrate-text">{formatPercentLabel(pct)}%</span>
    </div>
  );
};

/**
 * Minimal empty state panel message without misleading placeholders.
 */
export const AnalyticsEmptyState = ({ message }) => (
  <div className="da-empty-state" role="status">
    {message}
  </div>
);

/**
 * Reusable expandable table/list row supporting keyboard navigation (Enter/Space/Escape)
 * and ARIA disclosure semantics.
 */
export const ExpandableAnalyticsRow = ({
  isExpanded = false,
  onToggle,
  onCollapse,
  className = '',
  expandedContent = null,
  ariaLabel,
  children
}) => {
  const panelId = useId();

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (onToggle) onToggle();
    } else if (e.key === 'Escape' && isExpanded) {
      e.preventDefault();
      if (onCollapse) onCollapse();
      else if (onToggle) onToggle();
    }
  };

  return (
    <div className={`da-row-wrap${isExpanded ? ' is-expanded' : ''} ${className}`.trim()}>
      <div
        role="button"
        tabIndex={0}
        aria-expanded={isExpanded}
        aria-controls={panelId}
        aria-label={ariaLabel}
        className={`da-row-trigger${isExpanded ? ' is-expanded' : ''}`}
        onClick={onToggle}
        onKeyDown={handleKeyDown}
      >
        {children}
        <span className={`da-row-chevron${isExpanded ? ' is-expanded' : ''}`} aria-hidden="true">
          <ChevronRight size={15} strokeWidth={2} />
        </span>
      </div>

      {isExpanded && expandedContent && (
        <div id={panelId} className="da-row-details">
          {expandedContent}
        </div>
      )}
    </div>
  );
};

/**
 * Consistent metric detail strip shown inside expanded rows with thin vertical dividers.
 */
export const ExpandedMetricsStrip = ({ items = [] }) => (
  <div className="da-expanded-grid">
    {items.map((item) => (
      <div key={item.label} className="da-expanded-stat">
        <span className="da-expanded-label">{item.label}</span>
        <span className="da-expanded-value">{item.value}</span>
      </div>
    ))}
  </div>
);

/**
 * Theme-aware skeleton layout displayed while analytics data is initially loading.
 */
export const DeepAnalyticsSkeleton = () => (
  <div className="poppins-page deep-analytics-page da-shell" aria-label="Deep Analytics loading">
    <div className="da-page-header">
      <div className="da-skeleton da-skel-title" />
      <div className="da-skeleton da-skel-sub" />
    </div>
    <div className="da-grid-two-col">
      {Array.from({ length: 6 }).map((_, idx) => (
        <div key={idx} className="da-card da-skel-card">
          <div className="da-card-header">
            <div className="da-skeleton da-skel-card-title" />
            <div className="da-skeleton da-skel-toggle" />
          </div>
          <div className="da-skel-rows">
            <div className="da-skeleton da-skel-row" />
            <div className="da-skeleton da-skel-row" />
            <div className="da-skeleton da-skel-row" />
            <div className="da-skeleton da-skel-row" />
          </div>
        </div>
      ))}
    </div>
    <div className="da-card da-skel-card">
      <div className="da-card-header">
        <div className="da-skeleton da-skel-card-title" />
        <div className="da-skeleton da-skel-toggle" />
      </div>
      <div className="da-skeleton da-skel-bar" />
    </div>
  </div>
);
