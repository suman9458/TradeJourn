const express = require('express');
const router = express.Router();
const {
  getTrades,
  getTradeById,
  createTrade,
  updateTrade,
  deleteTrade,
  clearAllTrades,
  exportTradesCSV,
  importTradesCSV,
  getTradeAuditLogs,
  seedSampleTrades,
  checkSuspectedDuplicates,
  standardizeTrades
} = require('../controllers/tradeController');
const { protect, preventDemoModification } = require('../middleware/auth');
const { validateBody, validateQuery } = require('../middleware/validate');
const {
  createTradeSchema,
  updateTradeSchema,
  queryTradeSchema
} = require('../validators/tradeValidators');

router.use(protect);

router.post('/seed', preventDemoModification, seedSampleTrades);
router.post('/standardize', preventDemoModification, standardizeTrades);

router.route('/')
  .get(validateQuery(queryTradeSchema), getTrades)
  .post(preventDemoModification, validateBody(createTradeSchema), createTrade)
  .delete(preventDemoModification, clearAllTrades);

router.get('/duplicates', checkSuspectedDuplicates);
router.get('/export/csv', exportTradesCSV);
router.post('/import/csv', preventDemoModification, importTradesCSV);
router.get('/audit-logs', getTradeAuditLogs);

router.route('/:id')
  .get(getTradeById)
  .put(preventDemoModification, validateBody(updateTradeSchema), updateTrade)
  .delete(preventDemoModification, deleteTrade);

module.exports = router;
