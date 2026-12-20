import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Target, Edit3, Check, Trophy, ShieldCheck, DollarSign, Calendar, ShieldAlert, CheckCircle2, AlertTriangle, RotateCcw, Clock } from 'lucide-react';
import { useCurrency } from '../context/CurrencyContext';
import { useToast } from '../context/ToastContext';
import { api } from '../services/api';
import {
  getTradeProfitUSD,
  isCompletedTrade,
  getLocalTodayDateString
} from '../utils/tradeClassification';

export const GoalsView = ({ stats, trades = [] }) => {
  const { currency, symbol, convert, format } = useCurrency();
  const { showToast } = useToast();
  const [goals, setGoals] = useState(null);
  const [serverChallengeSummary, setServerChallengeSummary] = useState(null);
  const [goalsLoading, setGoalsLoading] = useState(true);
  const [goalsError, setGoalsError] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [editForm, setEditForm] = useState({
    isChallengeActive: false,
    challengeStartedAt: null,
    accountSize: 50000,
    profitTarget: 5000,
    maxLoss: 5000,
    maxDailyLoss: 2500,
    hasConsistencyRule: true,
    consistencyPct: 50,
    minTradingDays: 5
  });

  const loadGoals = useCallback(async () => {
    try {
      setGoalsLoading(true);
      setGoalsError('');
      const res = await api.getGoals({ todayDate: getLocalTodayDateString() });
      if (res.success && res.goal) {
        setGoals(res.goal);
        if (res.challengeSummary) {
          setServerChallengeSummary(res.challengeSummary);
        }
        const hasRule = res.goal.hasConsistencyRule !== undefined
          ? Boolean(res.goal.hasConsistencyRule)
          : (res.goal.consistencyPct > 0);
        const storedStartTime = res.goal.challengeStartedAt || localStorage.getItem('tradejourn_challenge_started_at');
        setEditForm({
          isChallengeActive: res.goal.isChallengeActive !== undefined ? Boolean(res.goal.isChallengeActive) : false,
          challengeStartedAt: storedStartTime || null,
          accountSize: res.goal.accountSize || 50000,
          profitTarget: res.goal.profitTarget || 5000,
          maxLoss: res.goal.maxLoss || 5000,
          maxDailyLoss: res.goal.maxDailyLoss || 2500,
          hasConsistencyRule: hasRule,
          consistencyPct: res.goal.consistencyPct !== undefined ? res.goal.consistencyPct : 50,
          minTradingDays: res.goal.minTradingDays || 5
        });
      }
    } catch (err) {
      setGoalsError(err.message || 'Unable to load prop firm challenge goals. Please try again.');
    } finally {
      setGoalsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadGoals();
  }, [loadGoals, stats?.totalTrades, stats?.totalProfit]);

  const handleFormChange = (field, value) => {
    let cleanVal = value;
    if (typeof cleanVal === 'string' && /^0[0-9]+/.test(cleanVal)) {
      cleanVal = cleanVal.replace(/^0+/, '');
    }
    setEditForm(prev => ({ ...prev, [field]: cleanVal }));
  };

  const toggleChallengeActive = async () => {
    const currentActive = Boolean(goals?.isChallengeActive ?? editForm.isChallengeActive);
    const nextState = !currentActive;

    // When turning ON, record timestamp so only trades added AFTER turning ON are tracked
    let nextStartTime = goals?.challengeStartedAt || editForm.challengeStartedAt;
    if (nextState) {
      nextStartTime = new Date().toISOString();
      try {
        localStorage.setItem('tradejourn_challenge_started_at', nextStartTime);
      } catch (e) {}
    }

    setGoals(prev => prev ? { ...prev, isChallengeActive: nextState, challengeStartedAt: nextStartTime } : { isChallengeActive: nextState, challengeStartedAt: nextStartTime });
    setEditForm(prev => ({ ...prev, isChallengeActive: nextState, challengeStartedAt: nextStartTime }));
    try {
      const payload = {
        accountSize: Number(editForm.accountSize) || 50000,
        profitTarget: Number(editForm.profitTarget) || 5000,
        maxLoss: Number(editForm.maxLoss) || 5000,
        maxDailyLoss: Number(editForm.maxDailyLoss) || 2500,
        hasConsistencyRule: Boolean(editForm.hasConsistencyRule),
        consistencyPct: editForm.hasConsistencyRule
          ? (editForm.consistencyPct !== '' && editForm.consistencyPct !== undefined ? Number(editForm.consistencyPct) : 50)
          : 0,
        minTradingDays: Number(editForm.minTradingDays) || 5,
        isChallengeActive: nextState,
        challengeStartedAt: nextStartTime
      };
      const res = await api.updateGoals(payload);
      if (res.success && res.goal) {
        setGoals(res.goal);
        if (res.challengeSummary) {
          setServerChallengeSummary(res.challengeSummary);
        }
      }
    } catch (err) {
      setGoals(prev => prev ? { ...prev, isChallengeActive: currentActive } : null);
      setEditForm(prev => ({ ...prev, isChallengeActive: currentActive }));
      showToast(err.message || 'Could not update challenge tracking status.', 'error', { dedupeKey: 'goals-toggle-error' });
    }
  };

  const handleResetChallenge = async () => {
    if (!window.confirm('Reset prop firm challenge tracking? This will start a fresh challenge cycle from right now.')) {
      return;
    }
    const newStartTime = new Date().toISOString();
    try {
      localStorage.setItem('tradejourn_challenge_started_at', newStartTime);
    } catch (e) {}

    setGoals(prev => ({ ...(prev || {}), isChallengeActive: true, challengeStartedAt: newStartTime }));
    setEditForm(prev => ({ ...prev, isChallengeActive: true, challengeStartedAt: newStartTime }));
    try {
      const payload = {
        accountSize: Number(editForm.accountSize) || 50000,
        profitTarget: Number(editForm.profitTarget) || 5000,
        maxLoss: Number(editForm.maxLoss) || 5000,
        maxDailyLoss: Number(editForm.maxDailyLoss) || 2500,
        hasConsistencyRule: Boolean(editForm.hasConsistencyRule),
        consistencyPct: editForm.hasConsistencyRule
          ? (editForm.consistencyPct !== '' && editForm.consistencyPct !== undefined ? Number(editForm.consistencyPct) : 50)
          : 0,
        minTradingDays: Number(editForm.minTradingDays) || 5,
        isChallengeActive: true,
        challengeStartedAt: newStartTime
      };
      const res = await api.updateGoals(payload);
      if (res.success && res.goal) {
        setGoals(res.goal);
        if (res.challengeSummary) {
          setServerChallengeSummary(res.challengeSummary);
        }
      }
    } catch (err) {
      showToast(err.message || 'Could not reset challenge cycle. Please try again.', 'error', { dedupeKey: 'goals-reset-error' });
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (isSaving) return;
    const payload = {
      isChallengeActive: Boolean(editForm.isChallengeActive),
      challengeStartedAt: editForm.challengeStartedAt || goals?.challengeStartedAt || null,
      accountSize: Number(editForm.accountSize) || 50000,
      profitTarget: Number(editForm.profitTarget) || 5000,
      maxLoss: Number(editForm.maxLoss) || 5000,
      maxDailyLoss: Number(editForm.maxDailyLoss) || 2500,
      hasConsistencyRule: Boolean(editForm.hasConsistencyRule),
      consistencyPct: editForm.hasConsistencyRule
        ? (editForm.consistencyPct !== '' && editForm.consistencyPct !== undefined ? Number(editForm.consistencyPct) : 50)
        : 0,
      minTradingDays: Number(editForm.minTradingDays) || 5
    };
    try {
      setIsSaving(true);
      const res = await api.updateGoals(payload);
      if (res.success) {
        setGoals(res.goal);
        if (res.challengeSummary) {
          setServerChallengeSummary(res.challengeSummary);
        }
        setIsEditing(false);
        showToast('Challenge rules saved.', 'success', { dedupeKey: 'goals-save-ok' });
      }
    } catch (err) {
      showToast(err.message || 'Could not save challenge rules. Please try again.', 'error', { dedupeKey: 'goals-save-error' });
    } finally {
      setIsSaving(false);
    }
  };

  const applyPreset = (size) => {
    setEditForm(prev => ({
      ...prev,
      accountSize: size,
      profitTarget: Math.round(size * 0.10), // 10%
      maxLoss: Math.round(size * 0.10),       // 10%
      maxDailyLoss: Math.round(size * 0.05),   // 5%
      consistencyPct: prev.consistencyPct || 50,
      minTradingDays: prev.minTradingDays || 5
    }));
  };

  // Calculations for Prop Firm Challenge Rules
  const challengeMetrics = useMemo(() => {
    const isChallengeActive = goals?.isChallengeActive !== undefined
      ? Boolean(goals.isChallengeActive)
      : Boolean(editForm.isChallengeActive);

    const challengeStartedAt = goals?.challengeStartedAt || editForm.challengeStartedAt || localStorage.getItem('tradejourn_challenge_started_at');

    const accountSize = goals?.accountSize || editForm.accountSize || 50000;
    const profitTarget = goals?.profitTarget || editForm.profitTarget || 5000;
    const maxLoss = goals?.maxLoss || editForm.maxLoss || 5000;
    const maxDailyLoss = goals?.maxDailyLoss || editForm.maxDailyLoss || 2500;
    const hasConsistencyRule = goals?.hasConsistencyRule !== undefined
      ? Boolean(goals.hasConsistencyRule)
      : Boolean(editForm.hasConsistencyRule);
    const consistencyPct = goals?.consistencyPct !== undefined ? goals.consistencyPct : (editForm.consistencyPct || 50);
    const minTradingDays = goals?.minTradingDays || editForm.minTradingDays || 5;

    let totalNetProfitUSD = 0;
    let totalGrossProfit = 0;
    let bestSingleTradeProfit = 0;
    let currentOverallLoss = 0;
    let worstDailyLossUSD = 0;
    let worstDailyLossDate = null;
    let todayNetPnL = 0;
    let todayDailyLossUSD = 0;
    let uniqueTradingDays = 0;
    let challengeTradesCount = 0;

    if (isChallengeActive && serverChallengeSummary) {
      // Authoritative full-history calculation from MongoDB (unaffected by page size or 1,000-trade caps)
      totalNetProfitUSD = Number(serverChallengeSummary.totalNetProfitUSD || 0);
      totalGrossProfit = Number(serverChallengeSummary.totalGrossProfit || 0);
      bestSingleTradeProfit = Number(serverChallengeSummary.bestSingleTradeProfit || 0);
      currentOverallLoss = Number(serverChallengeSummary.currentOverallLoss || 0);
      worstDailyLossUSD = Number(serverChallengeSummary.worstDailyLossUSD || 0);
      worstDailyLossDate = serverChallengeSummary.worstDailyLossDate || null;
      todayNetPnL = Number(serverChallengeSummary.todayNetPnL || 0);
      todayDailyLossUSD = todayNetPnL < 0 ? Math.abs(todayNetPnL) : 0;
      uniqueTradingDays = Number(serverChallengeSummary.uniqueTradingDays || 0);
      challengeTradesCount = Number(serverChallengeSummary.challengeTradesCount || 0);
    } else {
      // Fallback calculation if serverChallengeSummary is unavailable
      let challengeTrades = [];
      if (isChallengeActive) {
        const startTimeMs = challengeStartedAt ? (new Date(challengeStartedAt).getTime() - 2000) : 0;
        challengeTrades = trades.filter(t => {
          if (t.isPropTrade === false || !isCompletedTrade(t)) return false;
          if (!startTimeMs) return true;

          if (t.createdAt) {
            const cTime = new Date(t.createdAt).getTime();
            if (!isNaN(cTime)) return cTime >= startTimeMs;
          }

          if (t.date) {
            const timeStr = t.time || '00:00';
            const pDate = new Date(`${t.date}T${timeStr}:00`).getTime();
            if (!isNaN(pDate)) return pDate >= startTimeMs;
            const dayStr = t.date.slice(0, 10);
            const startDayStr = getLocalTodayDateString(new Date(startTimeMs));
            return dayStr >= startDayStr;
          }

          return false;
        });
      }

      const dailyProfitsMap = {};
      const dailyTradesCountMap = {};
      const sortedTrades = [...challengeTrades].sort((a, b) => new Date(a.date || a.createdAt || 0) - new Date(b.date || b.createdAt || 0));

      sortedTrades.forEach(t => {
        const pnl = getTradeProfitUSD(t);
        totalNetProfitUSD += pnl;

        if (pnl > 0) {
          totalGrossProfit += pnl;
          if (pnl > bestSingleTradeProfit) {
            bestSingleTradeProfit = pnl;
          }
        }

        let dateKey = t.date ? String(t.date).slice(0, 10) : '';
        if (!dateKey && t.createdAt) {
          dateKey = getLocalTodayDateString(new Date(t.createdAt));
        }
        if (dateKey) {
          dailyProfitsMap[dateKey] = (dailyProfitsMap[dateKey] || 0) + pnl;
          dailyTradesCountMap[dateKey] = (dailyTradesCountMap[dateKey] || 0) + 1;
        }
      });

      currentOverallLoss = Math.max(0, -totalNetProfitUSD);
      Object.entries(dailyProfitsMap).forEach(([dateKey, dayPnl]) => {
        const dayLoss = dayPnl < 0 ? Math.abs(dayPnl) : 0;
        if (dayLoss > worstDailyLossUSD) {
          worstDailyLossUSD = dayLoss;
          worstDailyLossDate = dateKey;
        }
      });

      const todayStr = getLocalTodayDateString();
      todayNetPnL = dailyProfitsMap[todayStr] ?? 0;
      todayDailyLossUSD = todayNetPnL < 0 ? Math.abs(todayNetPnL) : 0;
      uniqueTradingDays = isChallengeActive
        ? Object.keys(dailyTradesCountMap).filter(d => dailyTradesCountMap[d] > 0).length
        : 0;
      challengeTradesCount = challengeTrades.length;
    }

    // 4. Consistency (%): (best single trade profit / total gross profit) < % consistency
    const consistencyCurrentPct = totalGrossProfit > 0 ? (bestSingleTradeProfit / totalGrossProfit) * 100 : 0;

    // Challenge Evaluation
    const targetMet = isChallengeActive && totalNetProfitUSD >= profitTarget;
    const maxLossBreached = isChallengeActive && currentOverallLoss > maxLoss;
    const dailyLossBreached = isChallengeActive && worstDailyLossUSD > maxDailyLoss;
    const consistencyBreached = isChallengeActive && hasConsistencyRule && (consistencyCurrentPct > consistencyPct && totalGrossProfit > 0);
    const minDaysMet = isChallengeActive && uniqueTradingDays >= minTradingDays;

    const isPassed = isChallengeActive && targetMet && !maxLossBreached && !dailyLossBreached && !consistencyBreached && minDaysMet;
    const isFailed = isChallengeActive && (maxLossBreached || dailyLossBreached);

    return {
      isChallengeActive,
      challengeStartedAt,
      accountSize,
      profitTarget,
      maxLoss,
      maxDailyLoss,
      hasConsistencyRule,
      consistencyPct,
      minTradingDays,
      totalNetProfitUSD,
      currentOverallLoss,
      worstDailyLossUSD,
      worstDailyLossDate,
      todayNetPnL,
      todayDailyLossUSD,
      bestSingleTradeProfit,
      totalGrossProfit,
      consistencyCurrentPct,
      uniqueTradingDays,
      challengeTradesCount,
      targetMet,
      maxLossBreached,
      dailyLossBreached,
      consistencyBreached,
      minDaysMet,
      isPassed,
      isFailed
    };
  }, [goals, editForm, trades, serverChallengeSummary]);

  if (goalsLoading && !goals) {
    return (
      <div className="dashboard-panel poppins-page">
        <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '30px' }}>Loading Prop Firm Challenge Rules...</p>
      </div>
    );
  }

  if (goalsError && !goals) {
    return (
      <div className="tj-error-state poppins-page" role="alert">
        <div className="tj-error-state-icon" aria-hidden="true">
          <AlertTriangle size={24} />
        </div>
        <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '8px', color: 'var(--text-white)' }}>
          Goals & Challenge Rules Unavailable
        </h3>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.86rem', marginBottom: '16px' }}>
          {goalsError}
        </p>
        <button type="button" className="btn-primary" onClick={loadGoals}>
          Retry
        </button>
      </div>
    );
  }

  const {
    isChallengeActive,
    challengeStartedAt,
    accountSize,
    profitTarget,
    maxLoss,
    maxDailyLoss,
    hasConsistencyRule,
    consistencyPct,
    minTradingDays,
    totalNetProfitUSD,
    currentOverallLoss,
    worstDailyLossUSD,
    todayNetPnL,
    bestSingleTradeProfit,
    consistencyCurrentPct,
    uniqueTradingDays,
    challengeTradesCount,
    targetMet,
    maxLossBreached,
    dailyLossBreached,
    consistencyBreached,
    minDaysMet,
    isPassed,
    isFailed
  } = challengeMetrics;

  const challengeItems = [
    {
      id: 'account_size',
      label: 'Challenge Account Size',
      currentDisplay: format(accountSize, { showSign: false, decimals: 0 }),
      targetDisplay: 'Base Account',
      pct: 100,
      ringLabel: 'Capital',
      isPassed: true,
      sub: 'Initial starting capital allocated for challenge',
      badge: 'ACCOUNT BASELINE',
      tone: 'info'
    },
    {
      id: 'profit_target',
      label: `1. Target Profit (${symbol})`,
      currentDisplay: format(totalNetProfitUSD, { showSign: true, decimals: 2 }),
      targetDisplay: format(profitTarget, { showSign: false, decimals: 0 }),
      pct: Math.min(100, Math.max(0, (totalNetProfitUSD / (profitTarget || 1)) * 100)),
      ringLabel: 'Progress',
      isPassed: targetMet,
      sub: 'Required net profit milestone to pass challenge stage',
      badge: targetMet ? 'TARGET ACHIEVED' : `${format(Math.max(0, profitTarget - totalNetProfitUSD), { showSign: false, decimals: 2 })} REMAINING`,
      tone: targetMet ? 'success' : 'info'
    },
    {
      id: 'max_loss',
      label: `2. Maximum Overall Loss (${symbol})`,
      currentDisplay: `-${format(currentOverallLoss, { showSign: false, decimals: 2 })}`,
      targetDisplay: `-${format(maxLoss, { showSign: false, decimals: 0 })} Limit`,
      pct: Math.min(100, Math.max(0, (currentOverallLoss / (maxLoss || 1)) * 100)),
      ringLabel: 'Used',
      isPassed: !maxLossBreached,
      sub: `Net account loss (recovers with profits, stops at ${symbol}0.00)`,
      badge: maxLossBreached ? 'MAX LOSS BREACHED' : 'DRAWDOWN WITHIN LIMIT',
      tone: maxLossBreached ? 'danger' : 'success'
    },
    {
      id: 'max_daily_loss',
      label: `3. Max Daily Loss (${symbol})`,
      currentDisplay: `-${format(worstDailyLossUSD, { showSign: false, decimals: 2 })}`,
      targetDisplay: `-${format(maxDailyLoss, { showSign: false, decimals: 0 })} Daily Limit`,
      pct: Math.min(100, Math.max(0, (worstDailyLossUSD / (maxDailyLoss || 1)) * 100)),
      ringLabel: 'Used',
      isPassed: !dailyLossBreached,
      sub: `Worst single-day net loss (Today's Net: ${format(todayNetPnL, { showSign: true, decimals: 2 })})`,
      badge: dailyLossBreached ? 'DAILY LOSS BREACHED' : 'DAILY LOSS WITHIN LIMIT',
      tone: dailyLossBreached ? 'danger' : 'success'
    },
    {
      id: 'consistency',
      label: '4. Consistency Rule (%)',
      currentDisplay: hasConsistencyRule ? `${consistencyCurrentPct.toFixed(1)}%` : 'N/A',
      targetDisplay: hasConsistencyRule ? `< ${consistencyPct}% Target` : 'No Rule',
      pct: hasConsistencyRule ? Math.min(100, Math.max(0, (consistencyCurrentPct / (consistencyPct || 1)) * 100)) : 100,
      ringLabel: 'Share',
      isPassed: !consistencyBreached,
      sub: hasConsistencyRule
        ? `Formula: (Best single trade profit ${format(bestSingleTradeProfit, { decimals: 0 })} / Total gross profit) < ${consistencyPct}%`
        : 'Prop firm challenge has no consistency rule requirement',
      badge: !hasConsistencyRule ? 'RULE NOT REQUIRED' : (consistencyBreached ? 'CONSISTENCY BREACHED' : 'COMPLIANT CONSISTENCY'),
      tone: !hasConsistencyRule ? 'info' : (consistencyBreached ? 'warning' : 'success')
    },
    {
      id: 'min_days',
      label: '5. Minimum Trading Days',
      currentDisplay: `${uniqueTradingDays} Days`,
      targetDisplay: `${minTradingDays} Days Required`,
      pct: Math.min(100, Math.max(0, (uniqueTradingDays / (minTradingDays || 1)) * 100)),
      ringLabel: 'Progress',
      isPassed: minDaysMet,
      sub: `Days with trade entries logged since challenge started (${challengeTradesCount} trades logged)`,
      badge: minDaysMet ? 'DAYS REQUIREMENT MET' : `${Math.max(0, minTradingDays - uniqueTradingDays)} DAYS REMAINING`,
      tone: minDaysMet ? 'success' : 'info'
    }
  ];

  return (
    <div className="poppins-page" style={{ display: 'grid', gap: '22px' }}>
      <div className="dashboard-panel">
        <div className="panel-header prop-tracker-header" style={{ flexWrap: 'wrap', gap: '14px', marginBottom: '20px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Target size={24} color={isChallengeActive ? 'var(--profit)' : 'var(--text-muted)'} />
              <h3 style={{ fontSize: '1.2rem', fontWeight: '800', letterSpacing: '0.04em' }}>
                PROP FIRM CHALLENGE TRACKER
              </h3>
            </div>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '4px' }}>
              Real-time monitoring of account size, profit targets, max loss limits, consistency rules & trading days
            </p>
          </div>

          <div className="prop-tracker-actions" style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
            {/* ON / OFF Toggle Switch */}
            <div className="prop-toggle-wrap" style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '6px 14px', borderRadius: 'var(--radius-pill)' }}>
              <span style={{ fontSize: '0.82rem', fontWeight: '800', color: isChallengeActive ? 'var(--profit)' : 'var(--text-muted)', letterSpacing: '0.04em' }}>
                CHALLENGE TRACKING: {isChallengeActive ? 'ON' : 'OFF'}
              </span>
              <button
                type="button"
                onClick={toggleChallengeActive}
                title={isChallengeActive ? 'Click to Disable Prop Challenge Tracking' : 'Click to Enable Prop Challenge Tracking'}
                style={{
                  width: '54px',
                  height: '28px',
                  borderRadius: '14px',
                  background: isChallengeActive ? 'linear-gradient(90deg, #00f59b, #00d2ff)' : 'rgba(255, 255, 255, 0.15)',
                  border: isChallengeActive ? '1px solid #00f59b' : '1px solid var(--border-medium)',
                  position: 'relative',
                  cursor: 'pointer',
                  transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                  padding: 0,
                  outline: 'none',
                  boxShadow: isChallengeActive ? '0 0 12px rgba(0, 245, 155, 0.4)' : 'none'
                }}
              >
                <div
                  style={{
                    width: '22px',
                    height: '22px',
                    borderRadius: '50%',
                    background: '#fff',
                    position: 'absolute',
                    top: '2px',
                    left: isChallengeActive ? '28px' : '3px',
                    transition: 'left 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
                    boxShadow: '0 2px 5px rgba(0,0,0,0.3)'
                  }}
                />
              </button>
            </div>

            {isChallengeActive && (
              <button
                type="button"
                className="btn-secondary"
                onClick={handleResetChallenge}
                title="Restart challenge with a fresh timestamp from right now"
                style={{ fontSize: '0.84rem', padding: '8px 14px', display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                <RotateCcw size={14} />
                <span>Reset Challenge</span>
              </button>
            )}

            <button
              className="btn-secondary"
              onClick={() => setIsEditing(!isEditing)}
              style={{ fontSize: '0.84rem', padding: '8px 16px', display: 'flex', alignItems: 'center', gap: '8px' }}
            >
              <Edit3 size={15} />
              <span>{isEditing ? 'Cancel Edit' : 'Configure Challenge Rules'}</span>
            </button>
          </div>
        </div>

        {/* Challenge Overview Banner */}
        <div
          className={`prop-status-banner ${!isChallengeActive ? 'inactive' : isFailed ? 'failed' : isPassed ? 'passed' : 'active'}`}
          style={{
            borderRadius: 'var(--radius-md)',
            padding: '20px 24px',
            marginBottom: '24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '16px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            {!isChallengeActive ? (
              <div style={{ width: '48px', height: '48px', borderRadius: '50%', background: 'rgba(255, 255, 255, 0.05)', border: '1px solid var(--border-medium)', display: 'grid', placeItems: 'center' }}>
                <Target size={26} color="var(--text-muted)" />
              </div>
            ) : isFailed ? (
              <div style={{ width: '48px', height: '48px', borderRadius: '50%', background: 'rgba(255, 77, 77, 0.2)', border: '1px solid rgba(255, 77, 77, 0.5)', display: 'grid', placeItems: 'center' }}>
                <ShieldAlert size={26} color="#ff4d4d" />
              </div>
            ) : isPassed ? (
              <div style={{ width: '48px', height: '48px', borderRadius: '50%', background: 'rgba(0, 245, 155, 0.2)', border: '1px solid rgba(0, 245, 155, 0.5)', display: 'grid', placeItems: 'center' }}>
                <Trophy size={26} color="var(--profit)" />
              </div>
            ) : (
              <div style={{ width: '48px', height: '48px', borderRadius: '50%', background: 'rgba(0, 210, 255, 0.2)', border: '1px solid rgba(0, 210, 255, 0.5)', display: 'grid', placeItems: 'center' }}>
                <ShieldCheck size={26} color="var(--accent-cyan)" />
              </div>
            )}

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ fontSize: '1.1rem', fontWeight: '800', color: 'var(--text-white)' }}>
                  {format(accountSize, { decimals: 0 })} Challenge Status:
                </span>
                <span
                  style={{
                    fontSize: '0.8rem',
                    fontWeight: '800',
                    padding: '3px 10px',
                    borderRadius: 'var(--radius-pill)',
                    background: !isChallengeActive
                      ? 'rgba(255,255,255,0.08)'
                      : isFailed
                      ? 'rgba(255,77,77,0.2)'
                      : isPassed
                      ? 'rgba(0,245,155,0.2)'
                      : 'rgba(0,210,255,0.2)',
                    color: !isChallengeActive
                      ? 'var(--text-muted)'
                      : isFailed
                      ? '#ff4d4d'
                      : isPassed
                      ? 'var(--profit)'
                      : 'var(--accent-cyan)',
                    border: `1px solid ${!isChallengeActive ? 'var(--border-medium)' : isFailed ? 'rgba(255,77,77,0.4)' : isPassed ? 'rgba(0,245,155,0.4)' : 'rgba(0,210,255,0.4)'}`
                  }}
                >
                  {!isChallengeActive
                    ? 'TRACKING OFF'
                    : isFailed
                    ? 'CHALLENGE FAILED / BREACHED'
                    : isPassed
                    ? 'CHALLENGE PASSED'
                    : 'IN PROGRESS (ACTIVE)'}
                </span>
              </div>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.84rem', marginTop: '4px' }}>
                {!isChallengeActive
                  ? 'Prop Firm Challenge Tracking is OFF. Turn ON to automatically evaluate all new journal trades against rules.'
                  : isFailed
                  ? 'One or more risk limits (Max Loss or Daily Loss) have been breached.'
                  : isPassed
                  ? 'Congratulations! All profit, risk, consistency, and trading day rules are satisfied.'
                  : `Challenge Active • Evaluating only trades logged after turning ON • Net PnL: ${format(totalNetProfitUSD, { showSign: true, decimals: 2 })} (${((totalNetProfitUSD / accountSize) * 100).toFixed(2)}%)`}
              </p>
            </div>
          </div>

          <div className="prop-hud-pill-bar" style={{ display: 'flex', gap: '20px', padding: '12px 18px', borderRadius: 'var(--radius-md)', flexWrap: 'wrap' }}>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Account Size</div>
              <div style={{ fontSize: '1rem', fontWeight: '800', color: 'var(--text-white)', marginTop: '2px' }}>{format(accountSize, { compact: true })}</div>
            </div>
            <div style={{ width: '1px', background: 'var(--border-medium)' }} />
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Net PnL</div>
              <div style={{ fontSize: '1rem', fontWeight: '800', color: totalNetProfitUSD >= 0 ? 'var(--profit)' : '#ff4d4d', marginTop: '2px' }}>
                {format(totalNetProfitUSD, { showSign: true, decimals: 0 })}
              </div>
            </div>
            <div style={{ width: '1px', background: 'var(--border-medium)' }} />
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Max Loss Used</div>
              <div style={{ fontSize: '1rem', fontWeight: '800', color: maxLossBreached ? '#ff4d4d' : 'var(--text-primary)', marginTop: '2px' }}>
                {format(currentOverallLoss, { decimals: 0 })} / {format(maxLoss, { decimals: 0 })}
              </div>
            </div>
            <div style={{ width: '1px', background: 'var(--border-medium)' }} />
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Trading Days</div>
              <div style={{ fontSize: '1rem', fontWeight: '800', color: minDaysMet ? 'var(--profit)' : 'var(--text-primary)', marginTop: '2px' }}>
                {uniqueTradingDays} / {minTradingDays}
              </div>
            </div>
          </div>
        </div>

        {/* Configure Form Section */}
        {isEditing && (
          <form onSubmit={handleSave} className="prop-config-form">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h4 style={{ fontSize: '0.92rem', color: 'var(--accent-cyan)', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                Configure Target Milestones
              </h4>
              <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Prop Firm Challenge Parameters</span>
            </div>

            {/* Quick Presets & Account Size Selector */}
            <div className="prop-preset-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: '800', color: 'var(--accent-cyan)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  CHALLENGE ACCOUNT SIZE PRESET:
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  Selected Capital: <strong style={{ color: 'var(--text-white)', fontSize: '0.9rem' }}>${Number(editForm.accountSize || 0).toLocaleString()}</strong>
                </div>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                {[5000, 10000, 25000, 50000, 100000, 200000].map((size) => (
                  <button
                    key={size}
                    type="button"
                    onClick={() => applyPreset(size)}
                    className={`prop-preset-btn ${Number(editForm.accountSize) === size ? 'active' : ''}`}
                  >
                    ${size >= 1000 ? `${size / 1000}k` : size}
                  </button>
                ))}
              </div>
            </div>

            {/* Input Grid for Challenge Parameters */}
            <div className="form-grid-3" style={{ marginBottom: '20px' }}>
              <label>
                <span style={{ fontWeight: '700' }}>1. Target in Amount ($)</span>
                <input
                  type="number"
                  step="100"
                  min="0"
                  value={editForm.profitTarget ?? ''}
                  onFocus={(e) => e.target.select()}
                  onChange={e => handleFormChange('profitTarget', e.target.value)}
                  placeholder="5000"
                  required
                />
              </label>

              <label>
                <span style={{ fontWeight: '700' }}>2. Max Loss ($)</span>
                <input
                  type="number"
                  step="100"
                  min="0"
                  value={editForm.maxLoss ?? ''}
                  onFocus={(e) => e.target.select()}
                  onChange={e => handleFormChange('maxLoss', e.target.value)}
                  placeholder="5000"
                  required
                />
              </label>

              <label>
                <span style={{ fontWeight: '700' }}>3. Max Daily Loss ($)</span>
                <input
                  type="number"
                  step="100"
                  min="0"
                  value={editForm.maxDailyLoss ?? ''}
                  onFocus={(e) => e.target.select()}
                  onChange={e => handleFormChange('maxDailyLoss', e.target.value)}
                  placeholder="2500"
                  required
                />
              </label>

              <label>
                <span style={{ fontWeight: '700' }}>4. Is Consistency Rule Applicable?</span>
                <select
                  value={editForm.hasConsistencyRule ? 'Yes' : 'No'}
                  onChange={e => {
                    const isYes = e.target.value === 'Yes';
                    setEditForm(prev => ({
                      ...prev,
                      hasConsistencyRule: isYes,
                      consistencyPct: isYes ? (prev.consistencyPct || 50) : 50
                    }));
                  }}
                  style={{
                    fontWeight: '700',
                    color: editForm.hasConsistencyRule ? 'var(--profit)' : 'var(--text-muted)'
                  }}
                >
                  <option value="Yes">Yes (Consistency Rule Applicable)</option>
                  <option value="No">No (No Consistency Rule)</option>
                </select>
              </label>

              {editForm.hasConsistencyRule && (
                <label>
                  <span style={{ fontWeight: '700', color: 'var(--accent-cyan)' }}>Consistency Target (%) *</span>
                  <input
                    type="number"
                    step="1"
                    min="1"
                    max="100"
                    value={editForm.consistencyPct ?? ''}
                    onFocus={(e) => e.target.select()}
                    onChange={e => handleFormChange('consistencyPct', e.target.value)}
                    placeholder="50"
                    required
                  />
                  <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                    (Max 1 trade profit / Total profit &lt; % consistency)
                  </span>
                </label>
              )}

              <label>
                <span style={{ fontWeight: '700' }}>5. Min Trading Days</span>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={editForm.minTradingDays ?? ''}
                  onFocus={(e) => e.target.select()}
                  onChange={e => handleFormChange('minTradingDays', e.target.value)}
                  placeholder="5"
                  required
                />
              </label>
            </div>

            <div style={{ display: 'flex', gap: '12px' }}>
              <button type="submit" className="btn-primary" style={{ padding: '10px 24px', fontSize: '0.88rem' }}>
                <Check size={16} />
                <span>Save Milestones</span>
              </button>
              <button type="button" className="btn-secondary" onClick={() => setIsEditing(false)} style={{ padding: '10px 18px', fontSize: '0.88rem' }}>
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* Prop Firm Milestone Circular Progress Cards */}
        <div className="prop-milestones-grid">
          {challengeItems.map((item) => {
            const isOK = item.isPassed;
            const ringRadius = 46;
            const ringCircumference = 2 * Math.PI * ringRadius;
            const clampedPct = Math.min(100, Math.max(0, Number(item.pct) || 0));
            const ringOffset = ringCircumference - (clampedPct / 100) * ringCircumference;
            const gradId = `prop-ring-grad-${item.id}`;

            return (
              <div
                key={item.id}
                className={`prop-milestone-card prop-milestone-circle-card ${!isOK ? 'failed' : ''}`}
              >
                <div className="prop-circle-card-top">
                  <span className="prop-circle-card-title">{item.label}</span>
                  <span className={`prop-circle-badge ${item.tone}`}>
                    {isOK ? <CheckCircle2 size={11} /> : <AlertTriangle size={11} />}
                    <span>{item.badge}</span>
                  </span>
                </div>

                {/* Circular SVG Gauge */}
                <div className="prop-circle-gauge-wrap">
                  <svg className="prop-circle-svg" viewBox="0 0 112 112" aria-label={`${item.label} ${Math.round(clampedPct)}%`}>
                    <defs>
                      <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
                        {!isOK ? (
                          <>
                            <stop offset="0%" stopColor="#ff4d4d" />
                            <stop offset="100%" stopColor="#ff8000" />
                          </>
                        ) : item.id === 'account_size' ? (
                          <>
                            <stop offset="0%" stopColor="#0ea5e9" />
                            <stop offset="100%" stopColor="#6366f1" />
                          </>
                        ) : (
                          <>
                            <stop offset="0%" stopColor="#10b981" />
                            <stop offset="100%" stopColor="#0ea5e9" />
                          </>
                        )}
                      </linearGradient>
                    </defs>
                    <circle
                      className="prop-circle-track"
                      cx="56"
                      cy="56"
                      r={ringRadius}
                    />
                    <circle
                      className="prop-circle-progress"
                      cx="56"
                      cy="56"
                      r={ringRadius}
                      stroke={`url(#${gradId})`}
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringOffset}
                    />
                  </svg>
                  <div className="prop-circle-center">
                    <span
                      className="prop-circle-pct"
                      style={{ color: !isOK ? '#ef4444' : item.id === 'account_size' ? 'var(--accent-cyan)' : 'var(--text-white)' }}
                    >
                      {Math.round(clampedPct)}%
                    </span>
                    <span className="prop-circle-sub-label">{item.ringLabel}</span>
                  </div>
                </div>

                <div className="prop-circle-values">
                  <strong style={{ color: isOK ? (item.id === 'account_size' ? 'var(--accent-cyan)' : 'var(--profit)') : '#ef4444' }}>
                    {item.currentDisplay}
                  </strong>
                  <span className="prop-circle-slash">/</span>
                  <span className="prop-circle-target">{item.targetDisplay}</span>
                </div>

                <div className="prop-circle-desc">
                  {item.sub}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
