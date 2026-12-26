import React, { useState, useMemo, useCallback } from 'react';
import {
  Calendar,
  CalendarDays,
  CalendarRange,
  CalendarCheck,
  ThumbsUp,
  ThumbsDown,
  Sparkles,
  BarChart3,
  TrendingUp,
  DollarSign,
  Award,
  Clock,
  Compass,
  Target,
  ShieldCheck,
  ShieldAlert,
  Ban
} from 'lucide-react';
import { useCurrency } from '../context/CurrencyContext';
import {
  normalizeTradeResult,
  getTradeProfitUSD,
  getTradeR,
  getTradeDisciplineScore,
  isEarlyExitTrade,
  formatProfitFactor,
  computeReviewMatrices
} from '../utils/reviewMetrics';
import { getTradePips, isCompletedTrade } from '../utils/tradeClassification';

const formatPipsStr = (t) => {
  if (!t) return '0 Pips';
  const pipsVal = getTradePips(t);
  const sign = pipsVal > 0 ? '+' : pipsVal < 0 ? '-' : '';
  return `${sign}${Math.abs(pipsVal).toFixed(1)} Pips`;
};

const getLocalDateStr = (d = new Date()) => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const ReviewsView = ({ reviews, trades = [] }) => {
  const { currency, format } = useCurrency();
  const [subTab, setSubTab] = useState('daily');

  const formatUSD = useCallback(
    (val) => format(val, { showSign: true, decimals: currency === 'JPY' ? 0 : 2 }),
    [format, currency]
  );

  // Strictly filter trades for the selected real-time audit timeframe
  const activePeriodTrades = useMemo(() => {
    if (!trades || !trades.length) return [];
    const todayStr = getLocalDateStr(new Date());
    const past7Str = getLocalDateStr(new Date(Date.now() - 7 * 24 * 60 * 60 * 1000));
    const past30Str = getLocalDateStr(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000));
    const past365Str = getLocalDateStr(new Date(Date.now() - 365 * 24 * 60 * 60 * 1000));
    const tradeDateOf = (t) => String(t?.date || '').trim().slice(0, 10);

    if (subTab === 'daily') {
      return trades.filter(t => tradeDateOf(t) === todayStr);
    }
    if (subTab === 'weekly') {
      return trades.filter(t => tradeDateOf(t) >= past7Str);
    }
    if (subTab === 'monthly') {
      return trades.filter(t => tradeDateOf(t) >= past30Str);
    }
    if (subTab === 'yearly') {
      return trades.filter(t => tradeDateOf(t) >= past365Str);
    }
    return trades;
  }, [trades, subTab]);

  // Compute all-time avoidance leaks and proven winning strengths strictly from full-history server matrices (with local fallback)
  const matrices = useMemo(
    () => (reviews?.matrices ? reviews.matrices : computeReviewMatrices(trades)),
    [reviews, trades]
  );

  const fallbackReviewData = useMemo(() => {
    const completedTrades = (activePeriodTrades || []).filter(isCompletedTrade);
    if (!completedTrades.length) {
      return {
        hasData: false,
        tradeCount: 0,
        winRate: 0,
        totalProfitUSD: 0,
        avgProfitUSD: 0,
        avgDiscipline: 0,
        earlyExits: 0,
        earlyExitPct: 0,
        bestTrade: null,
        worstTrade: null,
        hasLosses: false
      };
    }
    const count = completedTrades.length;
    const wins = completedTrades.filter(t => normalizeTradeResult(t) === 'WIN').length;
    const totalR = completedTrades.reduce((sum, t) => sum + getTradeR(t), 0);
    const avgR = totalR / count;
    const winRate = (wins / count) * 100;
    const earlyExits = completedTrades.filter(isEarlyExitTrade).length;
    const avgDiscipline = completedTrades.reduce((sum, t) => sum + getTradeDisciplineScore(t), 0) / count;
    const totalProfitUSD = completedTrades.reduce((sum, t) => sum + getTradeProfitUSD(t), 0);
    const avgProfitUSD = count ? totalProfitUSD / count : 0;

    // Only explicit WIN trades qualify for Best Trade highlight (never BE or LOSS)
    const winningTrades = completedTrades.filter(t => normalizeTradeResult(t) === 'WIN');
    const bestTrade = winningTrades.length > 0
      ? [...winningTrades].sort((a, b) => getTradeProfitUSD(b) - getTradeProfitUSD(a))[0]
      : null;

    // Only explicit LOSS trades qualify for Worst Trade highlight
    const losingTrades = completedTrades.filter(t => normalizeTradeResult(t) === 'LOSS');
    const worstTrade = losingTrades.length > 0
      ? [...losingTrades].sort((a, b) => getTradeProfitUSD(a) - getTradeProfitUSD(b))[0]
      : null;

    return {
      hasData: true,
      tradeCount: count,
      winRate,
      totalR,
      avgR,
      totalProfitUSD,
      avgProfitUSD,
      earlyExits,
      earlyExitPct: (earlyExits / count) * 100,
      avgDiscipline,
      bestTrade,
      worstTrade,
      hasLosses: losingTrades.length > 0
    };
  }, [activePeriodTrades]);

  const rawReviewData = reviews?.[subTab];
  // Prefer full-history server review data whenever loaded; fall back to local trades prop only when server reviews are absent
  const reviewData = (reviews && rawReviewData)
    ? rawReviewData
    : fallbackReviewData;

  const totalProfitUSD = reviewData?.totalProfitUSD !== undefined
    ? reviewData.totalProfitUSD
    : (reviewData?.bestTrade && !reviewData?.worstTrade && reviewData?.tradeCount === 1
        ? getTradeProfitUSD(reviewData.bestTrade)
        : (reviewData?.totalR || 0) * 100);

  const avgProfitUSD = reviewData?.avgProfitUSD !== undefined
    ? reviewData.avgProfitUSD
    : (reviewData?.tradeCount ? totalProfitUSD / reviewData.tradeCount : 0);

  const hasLosingTrade = Boolean(
    reviewData?.worstTrade && normalizeTradeResult(reviewData.worstTrade) === 'LOSS'
  );

  const hasWinningTrade = Boolean(
    reviewData?.bestTrade && normalizeTradeResult(reviewData.bestTrade) === 'WIN'
  );

  const { avoidance, strengths } = matrices;
  const habits = strengths.habits;
  const fallbackLocalMatrices = useMemo(() => computeReviewMatrices(trades), [trades]);
  const disciplineLeak = avoidance?.disciplineLeak || fallbackLocalMatrices.avoidance.disciplineLeak;

  const avoidanceDisciplineHeading = !matrices.hasAudits
    ? 'No Audit Data'
    : disciplineLeak.hasTopMistake
      ? `Top Mistake: ${disciplineLeak.topMistake.name}`
      : disciplineLeak.earlyExitCount > 0
        ? `${disciplineLeak.earlyExitPct.toFixed(0)}% Early Exits`
        : disciplineLeak.lowDisciplineCount > 0
          ? `${disciplineLeak.lowDisciplinePct.toFixed(0)}% Low Discipline (<75)`
          : 'Zero Execution Leaks';

  const strengthHabitHeading = !matrices.hasAudits
    ? 'No Audit Data'
    : habits.avgDiscipline >= 80 && habits.planHoldPct >= 80
      ? `${habits.avgDiscipline}/100 Elite Compliance`
      : habits.avgDiscipline >= 75
        ? `${habits.avgDiscipline}/100 Solid Discipline`
        : habits.planHoldPct >= 75
          ? `${habits.planHoldPct.toFixed(0)}% Full-Plan Exits`
          : habits.mistakeFreePct >= 75
            ? `${habits.mistakeFreePct.toFixed(0)}% Mistake-Free`
            : `${habits.avgDiscipline}/100 Focus Score`;

  return (
    <div className="reviews-page poppins-page" style={{ display: 'grid', gap: '22px' }}>
      {/* 1. Review Timeframe Switcher (Daily, Weekly, Monthly, 1 Year) */}
      <div className="reviews-timeframe-bar">
        <button
          type="button"
          className={subTab === 'daily' ? 'btn-primary' : 'btn-secondary'}
          onClick={() => setSubTab('daily')}
        >
          <Calendar size={14} />
          <span className="review-btn-full">Daily Performance Review</span>
          <span className="review-btn-short">Daily</span>
        </button>
        <button
          type="button"
          className={subTab === 'weekly' ? 'btn-primary' : 'btn-secondary'}
          onClick={() => setSubTab('weekly')}
        >
          <CalendarDays size={14} />
          <span className="review-btn-full">Weekly Rolling Audit (7 Days)</span>
          <span className="review-btn-short">Weekly (7D)</span>
        </button>
        <button
          type="button"
          className={subTab === 'monthly' ? 'btn-primary' : 'btn-secondary'}
          onClick={() => setSubTab('monthly')}
        >
          <CalendarRange size={14} />
          <span className="review-btn-full">Monthly Macro Audit (30 Days)</span>
          <span className="review-btn-short">Monthly (30D)</span>
        </button>
        <button
          type="button"
          className={subTab === 'yearly' ? 'btn-primary' : 'btn-secondary'}
          onClick={() => setSubTab('yearly')}
        >
          <CalendarCheck size={14} />
          <span className="review-btn-full">1 Year Macro Audit (365 Days)</span>
          <span className="review-btn-short">1 Year (365D)</span>
        </button>
      </div>

      <div style={{ display: 'grid', gap: '22px' }}>
        {/* 2. Top 5 KPI Cards (Responsive 2x2+1 grid on mobile) */}
        <div className="reviews-kpi-grid">
          <div className="kpi-card neutral">
            <div className="kpi-top">
              <span>Period Volume</span>
              <div className="kpi-icon"><BarChart3 size={15} /></div>
            </div>
            <div className="kpi-value">{reviewData.tradeCount || 0}</div>
            <p className="kpi-sub">Completed executions</p>
          </div>
          <div className={`kpi-card ${!reviewData.hasData ? 'neutral' : ((reviewData.winRate || 0) >= 50 ? 'positive' : 'negative')}`}>
            <div className="kpi-top">
              <span>Realized Win Rate</span>
              <div className="kpi-icon"><TrendingUp size={15} /></div>
            </div>
            <div className="kpi-value">{(reviewData.winRate || 0).toFixed(1)}%</div>
            <p className="kpi-sub">Target hit consistency</p>
          </div>
          <div className={`kpi-card ${!reviewData.hasData ? 'neutral' : (totalProfitUSD >= 0 ? 'positive' : 'negative')}`}>
            <div className="kpi-top">
              <span>Net Period Profit</span>
              <div className="kpi-icon"><DollarSign size={15} /></div>
            </div>
            <div className="kpi-value">{formatUSD(totalProfitUSD)}</div>
            <p className="kpi-sub">{formatUSD(avgProfitUSD)} avg / trade</p>
          </div>
          <div className={`kpi-card ${!reviewData.hasData ? 'neutral' : ((reviewData.avgDiscipline ?? 0) >= 75 ? 'positive' : 'warning')}`}>
            <div className="kpi-top">
              <span>Discipline Rating</span>
              <div className="kpi-icon"><Award size={15} /></div>
            </div>
            <div className="kpi-value">{reviewData.hasData ? `${Math.round(reviewData.avgDiscipline || 0)}/100` : '0/100'}</div>
            <p className="kpi-sub">Process compliance</p>
          </div>
          <div className={`kpi-card ${!reviewData.hasData ? 'neutral' : ((reviewData.earlyExits || 0) > 0 ? 'warning' : 'positive')}`}>
            <div className="kpi-top">
              <span>Early Exit Drag</span>
              <div className="kpi-icon"><Clock size={15} /></div>
            </div>
            <div className="kpi-value">{reviewData.earlyExits || 0} ({(reviewData.earlyExitPct || 0).toFixed(0)}%)</div>
            <p className="kpi-sub">Unrealized edge</p>
          </div>
        </div>

        {/* Empty State Banner when User Has Zero Trade Audits Yet */}
        {!matrices.hasAudits ? (
          <div className="dashboard-panel" style={{ textAlign: 'center', padding: '36px 24px', border: '1px dashed var(--border-medium)' }}>
            <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: 'rgba(100, 116, 139, 0.12)', display: 'grid', placeItems: 'center', margin: '0 auto 14px auto', color: 'var(--text-secondary)' }}>
              <BarChart3 size={22} />
            </div>
            <h4 style={{ margin: 0, fontSize: '1.08rem', fontWeight: '600' }}>No Trade Audits Logged Yet</h4>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: '18px' }}>
            {/* 3A. Actionable AI Avoidance Protocol & Execution Matrix */}
            <div className="ai-topic-box risk full-width">
              <div>
                <div className="ai-box-header">
                  <div className="ai-box-badge-row">
                    <div className="ai-box-icon risk"><ShieldAlert size={16} /></div>
                    <h5 className="ai-box-title">Actionable AI Avoidance Protocol &amp; Execution Matrix</h5>
                  </div>
                  <span className="ai-box-tag risk">Live Capital Shield</span>
                </div>
              </div>

              <div className="ai-box-desc" style={{ marginTop: '6px' }}>
                <div className="ai-avoidance-boxes-grid">
                  <div className="ai-avoidance-pill session">
                    <div className="ai-avoidance-pill-header">
                      <span className="pill-badge">
                        <Ban size={11} />
                        SESSIONS TO AVOID
                      </span>
                    </div>
                    <div className="ai-avoidance-pill-val">
                      {avoidance.hasSessionToAvoid
                        ? (/session$/i.test(avoidance.session.name) ? avoidance.session.name : `${avoidance.session.name} Session`)
                        : 'None Detected'}
                    </div>
                    <div className="ai-avoidance-pill-stat">
                      {avoidance.hasSessionToAvoid ? (
                        <>
                          <span style={{ color: 'var(--loss)' }}>
                            {avoidance.session.lossRate.toFixed(1)}% loss rate • {formatUSD(avoidance.session.profit)}
                          </span>
                          <span>
                            {' '}• {avoidance.session.avgR >= 0 ? '+' : ''}{avoidance.session.avgR.toFixed(2)}R avg
                          </span>
                          <span className="ai-avoidance-pill-count">
                            ({avoidance.session.count} Trade{avoidance.session.count === 1 ? '' : 's'})
                          </span>
                        </>
                      ) : (
                        <span style={{ color: 'var(--profit)' }}>
                          {avoidance.allSessionsPositive ? 'All sessions profitable' : 'No losing sessions'}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="ai-avoidance-pill day">
                    <div className="ai-avoidance-pill-header">
                      <span className="pill-badge">
                        <Ban size={11} />
                        DAYS TO AVOID
                      </span>
                    </div>
                    <div className="ai-avoidance-pill-val">
                      {avoidance.hasDayToAvoid ? `${avoidance.day.name}s` : 'None Detected'}
                    </div>
                    <div className="ai-avoidance-pill-stat">
                      {avoidance.hasDayToAvoid ? (
                        <>
                          <span style={{ color: 'var(--loss)' }}>
                            {avoidance.day.lossRate.toFixed(1)}% loss rate • {formatUSD(avoidance.day.profit)}
                          </span>
                          <span>
                            {' '}• {avoidance.day.avgR >= 0 ? '+' : ''}{avoidance.day.avgR.toFixed(2)}R avg
                          </span>
                          <span className="ai-avoidance-pill-count">
                            ({avoidance.day.count} Trade{avoidance.day.count === 1 ? '' : 's'})
                          </span>
                        </>
                      ) : (
                        <span style={{ color: 'var(--profit)' }}>
                          {avoidance.allDaysPositive ? 'All days profitable' : 'No losing days'}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="ai-avoidance-pill setup">
                    <div className="ai-avoidance-pill-header">
                      <span className="pill-badge">
                        <Ban size={11} />
                        SETUPS TO AVOID
                      </span>
                    </div>
                    <div className="ai-avoidance-pill-val">
                      {avoidance.hasSetupToAvoid ? avoidance.setup.name : 'None Detected'}
                    </div>
                    <div className="ai-avoidance-pill-stat">
                      {avoidance.hasSetupToAvoid ? (
                        <>
                          <span style={{ color: 'var(--loss)' }}>
                            {avoidance.setup.lossRate.toFixed(1)}% loss rate • {formatUSD(avoidance.setup.profit)}
                          </span>
                          <span>
                            {' '}• {avoidance.setup.avgR >= 0 ? '+' : ''}{avoidance.setup.avgR.toFixed(2)}R avg
                          </span>
                          <span className="ai-avoidance-pill-count">
                            ({avoidance.setup.count} Trade{avoidance.setup.count === 1 ? '' : 's'})
                          </span>
                        </>
                      ) : (
                        <span style={{ color: 'var(--profit)' }}>
                          {avoidance.allSetupsPositive ? 'All setups profitable' : 'No losing setups'}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="ai-avoidance-pill pair">
                    <div className="ai-avoidance-pill-header">
                      <span className="pill-badge">
                        <Ban size={11} />
                        PAIRS TO AVOID
                      </span>
                    </div>
                    <div className="ai-avoidance-pill-val">
                      {avoidance.hasInstrumentToAvoid ? avoidance.instrument.name : 'None Detected'}
                    </div>
                    <div className="ai-avoidance-pill-stat">
                      {avoidance.hasInstrumentToAvoid ? (
                        <>
                          <span style={{ color: 'var(--loss)' }}>
                            {avoidance.instrument.lossRate.toFixed(1)}% loss rate • {formatUSD(avoidance.instrument.profit)}
                          </span>
                          <span>
                            {' '}• {avoidance.instrument.avgR >= 0 ? '+' : ''}{avoidance.instrument.avgR.toFixed(2)}R avg
                          </span>
                          <span className="ai-avoidance-pill-count">
                            ({avoidance.instrument.count} Trade{avoidance.instrument.count === 1 ? '' : 's'})
                          </span>
                        </>
                      ) : (
                        <span style={{ color: 'var(--profit)' }}>
                          {avoidance.allInstrumentsPositive ? 'All pairs profitable' : 'No losing pairs'}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="ai-avoidance-pill discipline">
                    <div className="ai-avoidance-pill-header">
                      <span className="pill-badge">
                        <Ban size={11} />
                        DISCIPLINE &amp; MISTAKE LEAKS
                      </span>
                    </div>
                    <div className="ai-avoidance-pill-val">
                      {avoidanceDisciplineHeading}
                    </div>
                    <div className="ai-avoidance-pill-stat">
                      {disciplineLeak.hasTopMistake ? (
                        <>
                          <span style={{ color: disciplineLeak.topMistake.profit < 0 ? 'var(--loss)' : 'var(--warning)' }}>
                            {disciplineLeak.topMistake.profit < 0
                              ? `${formatUSD(disciplineLeak.topMistake.profit)} impact`
                              : `${disciplineLeak.topMistake.count}× logged`}
                          </span>
                          <span>
                            {' '}• {disciplineLeak.mistakeRatePct.toFixed(0)}% mistake rate • {disciplineLeak.earlyExitPct.toFixed(0)}% early exits
                          </span>
                        </>
                      ) : (disciplineLeak.earlyExitCount > 0 || disciplineLeak.lowDisciplineCount > 0) ? (
                        <>
                          <span style={{ color: 'var(--warning)' }}>
                            {disciplineLeak.earlyExitPct.toFixed(0)}% early exits
                          </span>
                          <span>
                            {' '}• {disciplineLeak.lowDisciplinePct.toFixed(0)}% low discipline
                          </span>
                        </>
                      ) : (
                        <span style={{ color: 'var(--profit)' }}>
                          100% clean plan execution • 0% early exits
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 3B. Proven Edge & Trader Strengths Matrix (Positive Performance Playbook) */}
            <div className="ai-topic-box strength full-width">
              <div>
                <div className="ai-box-header">
                  <div className="ai-box-badge-row">
                    <div className="ai-box-icon strength"><ShieldCheck size={16} /></div>
                    <h5 className="ai-box-title">Proven Edge &amp; Trader Strengths Matrix</h5>
                  </div>
                  <span className="ai-box-tag strength">Live Edge Playbook</span>
                </div>
              </div>

              <div className="ai-box-desc" style={{ marginTop: '6px' }}>
                <div className="ai-strength-boxes-grid">
                  <div className="ai-strength-pill session">
                    <div className="ai-strength-pill-header">
                      <span className="pill-badge">
                        <Compass size={11} />
                        BEST SESSION TO SCALE
                      </span>
                    </div>
                    <div className="ai-strength-pill-val">
                      {strengths.hasBestSession
                        ? (/session$/i.test(strengths.session.name) ? strengths.session.name : `${strengths.session.name} Session`)
                        : 'Building Baseline'}
                    </div>
                    <div className="ai-strength-pill-stat">
                      {strengths.hasBestSession ? (
                        <>
                          <span style={{ color: 'var(--profit)' }}>
                            {formatUSD(strengths.session.profit)}
                          </span>
                          <span>
                            {' '}• {strengths.session.winRate.toFixed(1)}% WR • PF {formatProfitFactor(strengths.session.profitFactor)}
                          </span>
                          <span className="ai-strength-pill-count">
                            ({strengths.session.count}T)
                          </span>
                        </>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>Log a net-positive session</span>
                      )}
                    </div>
                  </div>

                  <div className="ai-strength-pill day">
                    <div className="ai-strength-pill-header">
                      <span className="pill-badge">
                        <CalendarCheck size={11} />
                        STRONGEST TRADING DAY
                      </span>
                    </div>
                    <div className="ai-strength-pill-val">
                      {strengths.hasBestDay ? `${strengths.day.name}s` : 'Building Baseline'}
                    </div>
                    <div className="ai-strength-pill-stat">
                      {strengths.hasBestDay ? (
                        <>
                          <span style={{ color: 'var(--profit)' }}>
                            {formatUSD(strengths.day.profit)}
                          </span>
                          <span>
                            {' '}• {strengths.day.winRate.toFixed(1)}% win rate
                          </span>
                          <span className="ai-strength-pill-count">
                            ({strengths.day.count} Trade{strengths.day.count === 1 ? '' : 's'})
                          </span>
                        </>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>Log a profitable weekday</span>
                      )}
                    </div>
                  </div>

                  <div className="ai-strength-pill setup">
                    <div className="ai-strength-pill-header">
                      <span className="pill-badge">
                        <Target size={11} />
                        TOP WINNING SETUP
                      </span>
                    </div>
                    <div className="ai-strength-pill-val">
                      {strengths.hasBestSetup
                        ? (/setup/i.test(strengths.setup.name) ? strengths.setup.name : `${strengths.setup.name} Setup`)
                        : 'Building Baseline'}
                    </div>
                    <div className="ai-strength-pill-stat">
                      {strengths.hasBestSetup ? (
                        <>
                          <span style={{ color: 'var(--profit)' }}>
                            {formatUSD(strengths.setup.profit)}
                          </span>
                          <span>
                            {' '}• {strengths.setup.winRate.toFixed(1)}% WR • {strengths.setup.avgR >= 0 ? '+' : ''}{strengths.setup.avgR.toFixed(2)}R avg
                          </span>
                          <span className="ai-strength-pill-count">
                            ({strengths.setup.count}T)
                          </span>
                        </>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>No net-positive setup yet</span>
                      )}
                    </div>
                  </div>

                  <div className="ai-strength-pill pair">
                    <div className="ai-strength-pill-header">
                      <span className="pill-badge">
                        <TrendingUp size={11} />
                        TOP PROFITABLE PAIR
                      </span>
                    </div>
                    <div className="ai-strength-pill-val">
                      {strengths.hasBestInstrument ? strengths.instrument.name : 'Building Baseline'}
                    </div>
                    <div className="ai-strength-pill-stat">
                      {strengths.hasBestInstrument ? (
                        <>
                          <span style={{ color: 'var(--profit)' }}>
                            {formatUSD(strengths.instrument.profit)}
                          </span>
                          <span>
                            {' '}• {strengths.instrument.winRate.toFixed(1)}% WR • {strengths.instrument.avgR >= 0 ? '+' : ''}{strengths.instrument.avgR.toFixed(2)}R avg
                          </span>
                          <span className="ai-strength-pill-count">
                            ({strengths.instrument.count}T)
                          </span>
                        </>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>No net-positive pair yet</span>
                      )}
                    </div>
                  </div>

                  <div className="ai-strength-pill discipline">
                    <div className="ai-strength-pill-header">
                      <span className="pill-badge">
                        <ShieldCheck size={11} />
                        DISCIPLINE &amp; PLAN EXECUTION
                      </span>
                    </div>
                    <div className="ai-strength-pill-val">
                      {strengthHabitHeading}
                    </div>
                    <div className="ai-strength-pill-stat">
                      <span style={{ color: habits.hasStrongHabits ? 'var(--profit)' : 'var(--text-secondary)' }}>
                        {habits.mistakeFreePct.toFixed(0)}% mistake-free
                      </span>
                      <span>
                        {' '}• {habits.planHoldPct.toFixed(0)}% full-plan exits
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 4. Trade Highlights: Best vs Worst of Period */}
        {(reviewData.bestTrade || reviewData.worstTrade) && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '18px' }}>
            <div className="dashboard-panel review-highlight-card best" style={{ marginBottom: 0 }}>
              <h4 className="review-highlight-header" style={{ color: 'var(--profit)' }}>
                <ThumbsUp size={15} />
                <span>Highlight: Best Trade of Period</span>
              </h4>
              {hasWinningTrade ? (
                <div>
                  <p className="review-highlight-title">{reviewData.bestTrade.tradeName}</p>
                  <p className="review-highlight-meta">
                    {reviewData.bestTrade.date} • {reviewData.bestTrade.instrument} • {reviewData.bestTrade.session}
                  </p>
                  <div className="review-highlight-metrics">
                    <span className="review-highlight-pnl" style={{ color: 'var(--profit)' }}>
                      {formatUSD(getTradeProfitUSD(reviewData.bestTrade))}
                    </span>
                    <span className="review-highlight-pips positive">
                      {formatPipsStr(reviewData.bestTrade)}
                    </span>
                  </div>
                </div>
              ) : (
                <div style={{ padding: '4px 0' }}>
                  <p className="review-highlight-title" style={{ fontSize: '1.02rem' }}>No Winning Trades</p>
                  <p className="review-highlight-meta" style={{ marginBottom: 0 }}>
                    No profitable executions logged in this period.
                  </p>
                </div>
              )}
            </div>

            <div className={`dashboard-panel review-highlight-card ${hasLosingTrade ? 'worst' : 'clean'}`} style={{ marginBottom: 0 }}>
              {hasLosingTrade ? (
                <>
                  <h4 className="review-highlight-header" style={{ color: 'var(--loss)' }}>
                    <ThumbsDown size={15} />
                    <span>Friction: Worst Trade of Period</span>
                  </h4>
                  <div>
                    <p className="review-highlight-title">{reviewData.worstTrade.tradeName}</p>
                    <p className="review-highlight-meta">
                      {reviewData.worstTrade.date} • {reviewData.worstTrade.instrument} • {reviewData.worstTrade.session}
                    </p>
                    <div className="review-highlight-metrics">
                      <span className="review-highlight-pnl" style={{ color: 'var(--loss)' }}>
                        {formatUSD(getTradeProfitUSD(reviewData.worstTrade))}
                      </span>
                      <span className="review-highlight-pips negative">
                        {formatPipsStr(reviewData.worstTrade)}
                      </span>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <h4 className="review-highlight-header" style={{ color: 'var(--profit)' }}>
                    <Sparkles size={15} />
                    <span>Zero Friction: No Losses Logged</span>
                  </h4>
                  <div>
                    <p className="review-highlight-title" style={{ fontSize: '1.08rem' }}>100% Capital Preservation</p>
                    <p className="review-highlight-meta">
                      Zero losing trades recorded in this period. Every execution closed in profit or breakeven.
                    </p>
                    <div className="review-zero-friction-badge">
                      <ShieldCheck size={14} />
                      <span>Zero Negative Friction</span>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

