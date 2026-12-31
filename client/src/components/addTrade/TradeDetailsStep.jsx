import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Search,
  X,
  Check,
  TrendingUp,
  TrendingDown,
  Calendar,
  Clock,
  Globe,
  Layers,
  ChevronDown,
  Coins,
  Bitcoin,
  ChartCandlestick,
  ChartNoAxesCombined,
  Currency
} from 'lucide-react';
import { INSTRUMENT_OPTIONS, filterInstrumentSymbols } from '../../utils/tradeClassification';
import { getInstrumentCategory } from '../../utils/tradeAuditModalMetrics';
import {
  PRESET_INSTRUMENTS,
  SETUP_RATING_OPTIONS,
  SESSION_OPTIONS,
  BIAS_OPTIONS,
  MARKET_REGIME_OPTIONS,
  ENTRY_TRIGGER_OPTIONS,
  CONFIRMATION_OPTIONS,
  TECHNICAL_LEVEL_SUGGESTIONS,
  getSetupRatingDescription,
  formatDateDDMMYYYYDisplay
} from '../../utils/addTradeModalHelpers';

const CATEGORY_ICON_MAP = {
  gold: Coins,
  crypto: Bitcoin,
  index: ChartNoAxesCombined,
  forex: ChartCandlestick,
  other: Currency
};

const getInstrumentIconComponent = (symbol) => {
  const cat = getInstrumentCategory(symbol);
  return { Icon: CATEGORY_ICON_MAP[cat] || Currency, category: cat };
};

export const DirectionSelector = ({ value, onChange }) => {
  const isBuy = value === 'Buy' || !value;
  const isSell = value === 'Sell';

  return (
    <div className="at-field">
      <span className="at-label">
        Trade Direction <span className="at-req">*</span>
      </span>
      <div className="at-direction-group" role="group" aria-label="Trade Direction">
        <button
          type="button"
          className={`at-dir-btn buy ${isBuy ? 'is-selected' : ''}`}
          aria-pressed={isBuy}
          onClick={() => onChange('Buy')}
        >
          <TrendingUp size={16} strokeWidth={2.3} aria-hidden="true" />
          <span>BUY (Long)</span>
        </button>
        <button
          type="button"
          className={`at-dir-btn sell ${isSell ? 'is-selected' : ''}`}
          aria-pressed={isSell}
          onClick={() => onChange('Sell')}
        >
          <TrendingDown size={16} strokeWidth={2.3} aria-hidden="true" />
          <span>SELL (Short)</span>
        </button>
      </div>
    </div>
  );
};

export const SetupRatingSelector = ({ value, onChange }) => {
  const activeDescription = getSetupRatingDescription(value);

  return (
    <div className="at-field">
      <div className="at-label-split">
        <span className="at-label">Setup Rating</span>
        {activeDescription && (
          <span className="at-rating-desc">{activeDescription}</span>
        )}
      </div>

      <div className="at-rating-group" role="radiogroup" aria-label="Setup Rating">
        {SETUP_RATING_OPTIONS.map((opt) => {
          const isSelected = value === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={isSelected}
              className={`at-rating-pill ${isSelected ? 'is-selected' : ''}`}
              onClick={() => onChange(opt.value)}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const TradeDetailsStep = ({
  form,
  isOtherInstrument,
  customInstrument,
  instrumentQuery,
  onChangeForm,
  onDateChange,
  onTimeChange,
  onSelectPresetInstrument,
  onSelectCustomInstrument,
  onInstrumentInputChange,
  onCustomInstrumentChange,
  onClearInstrument
}) => {
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [showAdvancedContext, setShowAdvancedContext] = useState(false);

  const dropdownWrapRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!isDropdownOpen) return undefined;
    const handleOutside = (e) => {
      if (dropdownWrapRef.current && !dropdownWrapRef.current.contains(e.target)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isDropdownOpen]);

  const trimmedQuery = instrumentQuery.trim();
  const matches = useMemo(() => {
    if (!trimmedQuery) return INSTRUMENT_OPTIONS;
    return filterInstrumentSymbols(trimmedQuery);
  }, [trimmedQuery]);

  const customCandidate = trimmedQuery.toUpperCase();
  const canOfferCustom = Boolean(
    customCandidate &&
    customCandidate !== 'OTHER' &&
    !PRESET_INSTRUMENTS.includes(customCandidate)
  );

  const activeSymbolDisplay = isOtherInstrument
    ? (customInstrument || customCandidate || 'OTHER')
    : (form.instrument || instrumentQuery || 'EURUSD');
  const { Icon: ActiveAssetIcon, category: activeAssetCat } = getInstrumentIconComponent(activeSymbolDisplay);

  const formattedDateChip = formatDateDDMMYYYYDisplay(form.date);

  const selectOption = (optValue) => {
    onSelectPresetInstrument(optValue);
    setIsDropdownOpen(false);
    setHighlightedIdx(0);
  };

  const selectCustom = (sym) => {
    onSelectCustomInstrument(sym);
    setIsDropdownOpen(false);
    setHighlightedIdx(0);
  };

  return (
    <div className="at-step-pane" role="region" aria-label="Step 1: Trade Details">
      {/* SECTION A — BASIC TRADE INFORMATION */}
      <div className="at-section">
        <div className="at-grid-2">
          {/* LEFT: Searchable Instrument / Market */}
          <div className="at-field at-instrument-field" ref={dropdownWrapRef}>
            <label htmlFor="at-instrument-input" className="at-label">
              Instrument / Market <span className="at-req">*</span>
            </label>

            <div className="at-input-wrap">
              <span className={`at-input-asset-icon is-${activeAssetCat}`} aria-hidden="true">
                <ActiveAssetIcon size={16} />
              </span>
              <input
                ref={inputRef}
                id="at-instrument-input"
                type="text"
                className="at-input at-input-with-prefix at-input-with-clear at-symbol-input"
                placeholder="Search symbol (e.g. EURUSD, XAUUSD, NAS100)"
                value={instrumentQuery}
                autoComplete="off"
                role="combobox"
                aria-expanded={isDropdownOpen}
                aria-autocomplete="list"
                aria-controls="at-instrument-listbox"
                onFocus={(e) => {
                  e.target.select();
                  setIsDropdownOpen(true);
                  setHighlightedIdx(0);
                }}
                onChange={(e) => {
                  const val = e.target.value.toUpperCase();
                  onInstrumentInputChange(val);
                  setIsDropdownOpen(true);
                  setHighlightedIdx(0);
                }}
                onKeyDown={(e) => {
                  const totalItems = matches.length + (canOfferCustom ? 1 : 0);
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setIsDropdownOpen(true);
                    if (totalItems > 0) {
                      setHighlightedIdx((prev) => (prev + 1) % totalItems);
                    }
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setIsDropdownOpen(true);
                    if (totalItems > 0) {
                      setHighlightedIdx((prev) => (prev - 1 + totalItems) % totalItems);
                    }
                  } else if (e.key === 'Escape') {
                    setIsDropdownOpen(false);
                  } else if (e.key === 'Enter' && isDropdownOpen) {
                    if (matches.length > 0 && highlightedIdx < matches.length) {
                      e.preventDefault();
                      selectOption(matches[highlightedIdx].value);
                    } else if (canOfferCustom && highlightedIdx === matches.length) {
                      e.preventDefault();
                      selectCustom(customCandidate);
                    } else if (matches.length > 0) {
                      e.preventDefault();
                      selectOption(matches[0].value);
                    } else if (canOfferCustom) {
                      e.preventDefault();
                      selectCustom(customCandidate);
                    }
                  }
                }}
              />

              {instrumentQuery ? (
                <button
                  type="button"
                  className="at-clear-btn"
                  title="Clear instrument"
                  aria-label="Clear selected instrument"
                  onClick={() => {
                    onClearInstrument();
                    setIsDropdownOpen(true);
                    setHighlightedIdx(0);
                    inputRef.current?.focus();
                  }}
                >
                  <X size={14} />
                </button>
              ) : (
                <button
                  type="button"
                  className="at-clear-btn"
                  title="Show supported instruments"
                  aria-label="Toggle instrument list"
                  onClick={() => setIsDropdownOpen((prev) => !prev)}
                >
                  <Search size={14} />
                </button>
              )}
            </div>

            {isDropdownOpen && (
              <div id="at-instrument-listbox" className="at-dropdown-menu" role="listbox" aria-label="Instruments">
                {matches.length === 0 ? (
                  <div className="at-dropdown-empty">
                    <span>No matching pair/symbol</span>
                    {canOfferCustom && (
                      <button
                        type="button"
                        className="at-custom-symbol-btn"
                        onClick={() => selectCustom(customCandidate)}
                      >
                        + Use &quot;{customCandidate}&quot; as custom symbol
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    {matches.map((opt, idx) => {
                      const isSelected = !isOtherInstrument && form.instrument === opt.value;
                      const isHighlighted = idx === highlightedIdx;
                      const { Icon: ItemIcon, category: itemCat } = getInstrumentIconComponent(opt.value);
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          className={`at-dropdown-item ${isSelected ? 'is-selected' : ''} ${isHighlighted ? 'is-highlighted' : ''}`}
                          onMouseEnter={() => setHighlightedIdx(idx)}
                          onClick={() => selectOption(opt.value)}
                        >
                          <span className="at-dropdown-item-left">
                            <span className={`at-dropdown-item-icon is-${itemCat}`} aria-hidden="true">
                              <ItemIcon size={14} />
                            </span>
                            <span className="at-dropdown-item-sym">{opt.value}</span>
                          </span>
                          {isSelected && <Check size={14} className="at-dropdown-check" />}
                        </button>
                      );
                    })}

                    {canOfferCustom && (
                      <button
                        type="button"
                        className={`at-dropdown-item is-custom ${highlightedIdx === matches.length ? 'is-highlighted' : ''}`}
                        onMouseEnter={() => setHighlightedIdx(matches.length)}
                        onClick={() => selectCustom(customCandidate)}
                      >
                        <span>+ Use &quot;{customCandidate}&quot; as custom symbol</span>
                      </button>
                    )}
                  </>
                )}
              </div>
            )}

            {isOtherInstrument && (
              <div className="at-custom-inline-box">
                <label htmlFor="at-custom-instrument" className="at-custom-inline-label">
                  Custom Market Ticker *
                </label>
                <input
                  id="at-custom-instrument"
                  type="text"
                  className="at-input at-input-compact"
                  placeholder="e.g. RELIANCE, NIFTY 25000 CE, SOLUSDT"
                  value={customInstrument}
                  onChange={(e) => onCustomInstrumentChange(e.target.value.toUpperCase())}
                />
              </div>
            )}
          </div>

          {/* RIGHT: Trade Direction */}
          <DirectionSelector
            value={form.direction}
            onChange={(nextDir) => {
              onChangeForm((prev) => ({
                ...prev,
                direction: nextDir,
                bias:
                  nextDir === 'Buy'
                    ? (prev.bias === 'Bearish' ? 'Bullish' : prev.bias)
                    : (prev.bias === 'Bullish' ? 'Bearish' : prev.bias)
              }));
            }}
          />
        </div>

        {/* SECOND ROW: Entry Date, Entry Time, Trading Session */}
        <div className="at-grid-3">
          <div className="at-field">
            <div className="at-label-split">
              <label htmlFor="at-date-input" className="at-label">
                Entry Date <span className="at-req">*</span>
              </label>
              {formattedDateChip && (
                <span className="at-micro-badge tabular-nums">{formattedDateChip}</span>
              )}
            </div>
            <div className="at-input-wrap">
              <Calendar size={15} className="at-input-icon" aria-hidden="true" />
              <input
                id="at-date-input"
                type="date"
                className="at-input at-input-with-prefix"
                required
                value={form.date}
                onChange={(e) => onDateChange(e.target.value)}
              />
            </div>
          </div>

          <div className="at-field">
            <div className="at-label-split">
              <label htmlFor="at-time-input" className="at-label">
                Entry Time <span className="at-req">*</span>
              </label>
              <span className="at-micro-badge">24h</span>
            </div>
            <div className="at-input-wrap">
              <Clock size={15} className="at-input-icon" aria-hidden="true" />
              <input
                id="at-time-input"
                type="time"
                className="at-input at-input-with-prefix"
                required
                value={form.time}
                onChange={(e) => onTimeChange(e.target.value)}
              />
            </div>
          </div>

          <div className="at-field">
            <label htmlFor="at-session-select" className="at-label">
              Trading Session
            </label>
            <div className="at-input-wrap">
              <Globe size={15} className="at-input-icon" aria-hidden="true" />
              <select
                id="at-session-select"
                className="at-input at-select at-input-with-prefix"
                value={form.session}
                onChange={(e) => onChangeForm((prev) => ({ ...prev, session: e.target.value }))}
              >
                {SESSION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      <div className="at-divider" />

      {/* SECTION B — TRADE SETUP */}
      <div className="at-section">
        <div className="at-section-heading">
          <Layers size={15} className="at-emerald-icon" aria-hidden="true" />
          <span>Trade Setup</span>
        </div>

        <div className="at-grid-2">
          <div className="at-field">
            <label htmlFor="at-level-input" className="at-label">
              Technical Level
            </label>
            <input
              id="at-level-input"
              type="text"
              list="at-technical-level-options"
              className="at-input"
              placeholder="e.g. Support, Order Block, Trendline"
              value={form.levelTraded}
              onChange={(e) => onChangeForm((prev) => ({ ...prev, levelTraded: e.target.value }))}
            />
            <datalist id="at-technical-level-options">
              {TECHNICAL_LEVEL_SUGGESTIONS.map((lvl) => (
                <option key={lvl} value={lvl} />
              ))}
            </datalist>
          </div>

          <div className="at-field">
            <label htmlFor="at-bias-select" className="at-label">
              Macro / HTF Bias
            </label>
            <div className="at-input-wrap">
              <span
                className={`at-bias-dot ${
                  form.bias === 'Bullish' ? 'is-bull' : form.bias === 'Bearish' ? 'is-bear' : 'is-neutral'
                }`}
                aria-hidden="true"
              />
              <select
                id="at-bias-select"
                className={`at-input at-select at-input-with-dot ${
                  form.bias === 'Bullish' ? 'is-bull' : form.bias === 'Bearish' ? 'is-bear' : 'is-neutral'
                }`}
                value={form.bias}
                onChange={(e) => onChangeForm((prev) => ({ ...prev, bias: e.target.value }))}
              >
                {BIAS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <SetupRatingSelector
          value={form.setupRating}
          onChange={(rating) => onChangeForm((prev) => ({ ...prev, setupRating: rating }))}
        />

        {/* Compact disclosure preserving existing Market Regime, Entry Trigger & Confirmation DB fields */}
        <div className="at-context-drawer">
          <button
            type="button"
            className="at-context-toggle"
            aria-expanded={showAdvancedContext}
            onClick={() => setShowAdvancedContext((prev) => !prev)}
          >
            <span className="at-context-toggle-left">
              <span>Execution Context</span>
              <span className="at-context-summary-pills">
                {form.marketCondition} · {form.entryType} · {form.confirmation === 'Yes' ? 'Confirmed' : form.confirmation}
              </span>
            </span>
            <ChevronDown
              size={15}
              className={`at-context-chevron ${showAdvancedContext ? 'is-open' : ''}`}
              aria-hidden="true"
            />
          </button>

          {showAdvancedContext && (
            <div className="at-context-body at-grid-3">
              <div className="at-field">
                <label htmlFor="at-regime-select" className="at-label">
                  Market Regime
                </label>
                <select
                  id="at-regime-select"
                  className="at-input at-select"
                  value={form.marketCondition}
                  onChange={(e) => onChangeForm((prev) => ({ ...prev, marketCondition: e.target.value }))}
                >
                  {MARKET_REGIME_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="at-field">
                <label htmlFor="at-trigger-select" className="at-label">
                  Entry Trigger
                </label>
                <select
                  id="at-trigger-select"
                  className="at-input at-select"
                  value={form.entryType}
                  onChange={(e) => onChangeForm((prev) => ({ ...prev, entryType: e.target.value }))}
                >
                  {ENTRY_TRIGGER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="at-field">
                <label htmlFor="at-confirmation-select" className="at-label">
                  Confirmation
                </label>
                <select
                  id="at-confirmation-select"
                  className="at-input at-select"
                  value={form.confirmation}
                  onChange={(e) => onChangeForm((prev) => ({ ...prev, confirmation: e.target.value }))}
                >
                  {CONFIRMATION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
