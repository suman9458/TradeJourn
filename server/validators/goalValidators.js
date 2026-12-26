const { z } = require('zod');

const updateGoalSchema = z.object({
  // Prop firm challenge configuration fields matching Goal schema
  isChallengeActive: z.boolean().optional(),
  challengeStartedAt: z.union([z.string().trim(), z.date(), z.null()]).optional(),
  startNow: z.boolean().optional(),
  resetChallenge: z.boolean().optional(),
  accountSize: z.coerce.number().min(100).max(100000000).optional(),
  profitTarget: z.coerce.number().min(0).max(100000000).optional(),
  maxLoss: z.coerce.number().min(0).max(100000000).optional(),
  maxDailyLoss: z.coerce.number().min(0).max(100000000).optional(),
  hasConsistencyRule: z.boolean().optional(),
  consistencyPct: z.coerce.number().min(0).max(100).optional(),
  minTradingDays: z.coerce.number().int().min(0).max(365).optional(),
  todayDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),

  // Legacy & optional goal target fields
  monthlyRTarget: z.coerce.number().min(0).max(1000).optional(),
  weeklyRTarget: z.coerce.number().min(0).max(500).optional(),
  monthlyPipsTarget: z.coerce.number().min(0).max(1000000).optional(),
  weeklyPipsTarget: z.coerce.number().min(0).max(500000).optional(),
  maxDailyTrades: z.coerce.number().int().min(1).max(500).optional(),
  maxDailyLossR: z.coerce.number().min(0).max(100).optional(),
  targetWinRate: z.coerce.number().min(0).max(100).optional(),
  targetAverageRR: z.coerce.number().min(0).max(50).optional(),
  maxEarlyExitPct: z.coerce.number().min(0).max(100).optional(),
  targetAPlusSetupPct: z.coerce.number().min(0).max(100).optional(),
  targetDisciplineScore: z.coerce.number().min(0).max(100).optional(),
  monthlyPnlTarget: z.coerce.number().optional(),
  maxDailyDrawdown: z.coerce.number().optional(),
  maxTotalDrawdown: z.coerce.number().optional(),
  profitTargetUSD: z.coerce.number().optional(),
  winRateTarget: z.coerce.number().min(0).max(100).optional(),
  maxTradesPerDay: z.coerce.number().int().min(1).max(500).optional(),
  riskPerTrade: z.coerce.number().min(0).max(100).optional(),
  notes: z.string().trim().max(2000).optional()
});

module.exports = {
  updateGoalSchema
};

