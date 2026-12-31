const { z } = require('zod');
const {
  isValidCalendarDate,
  isValidTimeHHmm,
  normalizeDirection,
  normalizeTradeResult,
  normalizeSetupRating
} = require('../utils/tradeClassification');

const directionSchema = z
  .string()
  .trim()
  .transform((val) => {
    if (!val) return undefined;
    return normalizeDirection(val);
  })
  .refine((val) => val === undefined || val === 'Buy' || val === 'Sell', {
    message: 'Direction must be Buy or Sell.'
  });

const ALLOWED_INPUT_RESULTS = new Set([
  'WIN',
  'W',
  'PROFIT',
  'LOSS',
  'L',
  'BE',
  'BREAKEVEN',
  'BREAK-EVEN',
  'BREAK EVEN',
  'PENDING',
  'DRAFT',
  'UNKNOWN'
]);

const resultSchema = z
  .string()
  .trim()
  .refine((val) => val === '' || ALLOWED_INPUT_RESULTS.has(val.toUpperCase()), {
    message: 'Result must be WIN, LOSS, BE, PENDING, DRAFT, or UNKNOWN.'
  })
  .transform((val) => normalizeTradeResult(val));

const dateSchema = z
  .string()
  .trim()
  .refine((val) => isValidCalendarDate(val), {
    message: 'Date must be a valid calendar date in YYYY-MM-DD format.'
  });

const timeSchema = z
  .string()
  .trim()
  .refine((val) => val === '' || isValidTimeHHmm(val), {
    message: 'Time must be a valid 24-hour HH:mm value.'
  });

const baseTradeFields = {
  tradeName: z.string().trim().max(160).optional(),
  autoIdentifier: z.boolean().optional(),
  date: dateSchema,
  time: timeSchema.optional(),
  instrument: z.string().trim().min(1, 'Instrument is required').max(60),
  levelTraded: z.string().trim().max(160).optional(),
  session: z.enum(['Asian', 'London', 'New York', 'London + New York', 'Other']).optional(),
  direction: directionSchema.optional(),
  bias: z.enum(['Bullish', 'Bearish', 'Neutral']).optional(),
  result: resultSchema.optional(),
  entryType: z.enum(['Confirmation', 'Early Entry', 'Retest', 'Breakout', 'Liquidity Sweep', 'Other']).optional(),
  rr: z.coerce.number().finite().min(0).max(1000).optional(),
  rResult: z.coerce.number().finite().min(-1000).max(1000).optional(),
  pips: z.coerce.number().finite().min(-1000000).max(1000000).optional(),
  takeProfit: z.coerce.number().finite().min(-100000000).max(100000000).optional(),
  takeProfitUSD: z.coerce.number().finite().min(-100000000).max(100000000).optional(),
  setupRating: z
    .string()
    .trim()
    .transform((val) => (val ? normalizeSetupRating(val, '') : undefined))
    .refine((val) => val === undefined || ['A', 'B', 'C', 'D'].includes(val), {
      message: 'Setup rating must be A, B, C, or D.'
    })
    .optional(),
  confirmation: z.enum(['Yes', 'No', 'Partial']).optional(),
  emotion: z.enum([
    'Calm',
    'Confident',
    'Focused',
    'Fear',
    'Greed',
    'Impatient',
    'Revenge',
    'FOMO',
    'Overconfident',
    'Frustrated',
    'Anxious',
    'Hesitant',
    'Bored',
    'Other'
  ]).optional(),
  reasonEarlyExit: z.string().trim().max(120).optional(),
  marketCondition: z.enum(['Trending', 'Ranging', 'Choppy', 'Volatile', 'Low Volatility']).optional(),
  isPropTrade: z.boolean().optional(),
  mistakes: z.array(z.string().trim().max(80)).max(20).optional(),
  notes: z.string().trim().max(5000).optional(),
  images: z.array(z.string().trim().max(250000)).max(3).optional(),
  screenshotUrl: z.string().trim().max(250000).optional(),
  imageUrl: z.string().trim().max(250000).optional(),
  journalStatus: z.enum(['pending', 'draft', 'completed']).optional(),
  lotSize: z.coerce.number().finite().min(0).max(10000).optional(),
  commission: z.coerce.number().finite().min(-1000000).max(1000000).optional(),
  swap: z.coerce.number().finite().min(-1000000).max(1000000).optional(),
  entryPrice: z.coerce.number().finite().min(0).max(10000000).optional(),
  exitPrice: z.coerce.number().finite().min(0).max(10000000).optional(),
  stopLoss: z.coerce.number().finite().min(0).max(10000000).optional(),
  clientRequestId: z.string().trim().max(128).optional().nullable()
};

const createTradeSchema = z.object(baseTradeFields);

const updateTradeSchema = z.object(baseTradeFields).partial();

const queryTradeSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(10000).default(50),
  sortBy: z.enum(['date', 'tradeName', 'instrument', 'result', 'rResult', 'createdAt', 'pips', 'takeProfitUSD', 'disciplineScore']).optional().default('date'),
  order: z.enum(['asc', 'desc']).optional().default('desc'),
  search: z.string().trim().max(120).optional(),
  session: z.string().trim().max(60).optional(),
  setupRating: z.string().trim().max(30).optional(),
  result: z.string().trim().max(30).optional(),
  instrument: z.string().trim().max(60).optional(),
  emotion: z.string().trim().max(40).optional(),
  timeframe: z.enum(['today', 'week', 'month', 'year']).optional(),
  view: z.string().trim().max(50).optional(),
  startDate: dateSchema.optional(),
  endDate: dateSchema.optional(),
  todayDate: dateSchema.optional(),
  includeFacets: z.enum(['true', 'false']).optional()
});

module.exports = {
  createTradeSchema,
  updateTradeSchema,
  queryTradeSchema
};
