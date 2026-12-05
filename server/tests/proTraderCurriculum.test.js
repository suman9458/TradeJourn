/**
 * Pro-Trader Curriculum Training & Integration Audit Suite
 * ========================================================
 * Validates systematic training across:
 * 1. SMC 15m Bearish/Bullish FVG (Proximal, 50% CE, Distal, IFVG) & BTCUSD Chart Workflow
 * 2. Fidelity / Kirkpatrick CMT Chart Patterns, Breakout Confirmation Filters, Stop-and-Reverse, NR4/Pipe/Gap Pivot
 * 3. Zerodha Varsity Mod 10: Trading Systems (Correlation Pair Trading, Cointegration ADF/Error Ratio/Z-Score, Calendar Spreads, Momentum)
 * 4. Zerodha Varsity Mod 9: Risk & Psychology (Variance-Covariance, Efficient Frontier, VaR/CVaR, Gambler's Fallacy, Van Tharp Equity/ATR/Kelly, 6 Cognitive Biases)
 * 5. Zerodha Varsity Mod 1/4/8: Stock Market Plumbing, Corporate Actions, Futures SPAN/M2M/Cost of Carry/OI/Beta Hedge, FX IRP/Carry, Commodities Black-76/CTM/Devolvement
 * 6. Dual-Mode AI Delivery (Offline Deterministic Grounding + Mocked Live Gemini Multimodal & RAG Context Injection)
 */

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const {
  KNOWLEDGE_DOCUMENTS,
  retrieveKnowledgeDocuments,
  getKnowledgeCatalogCoverage
} = require('../services/ai/knowledgeBaseService');
const { classifyIntent } = require('../services/ai/intentClassifier');
const { processAiCoachChat } = require('../services/ai/aiCoachService');

describe('TradeJourn Pro-Trader Curriculum Training Suite', () => {
  test('1. Curriculum expansion preserves metadata schema and adds all 16 institutional modules', () => {
    assert.ok(KNOWLEDGE_DOCUMENTS.length >= 31, `Expected >= 31 docs, found ${KNOWLEDGE_DOCUMENTS.length}`);
    const ids = new Set(KNOWLEDGE_DOCUMENTS.map(d => d.id));
    assert.equal(ids.size, KNOWLEDGE_DOCUMENTS.length, 'All knowledge doc IDs must be unique');

    const expectedNewIds = [
      'fvg_institutional_mitigation_playbook',
      'classical_chart_patterns_kirkpatrick_playbook',
      'breakout_confirmation_traps_retracements_doctrine',
      'short_term_candlesticks_volatility_patterns',
      'systematic_pair_trading_correlation_method',
      'statistical_arbitrage_cointegration_adf_zscore',
      'futures_calendar_spreads_mean_reversion',
      'systematic_momentum_portfolio_construction',
      'portfolio_math_covariance_efficient_frontier',
      'value_at_risk_var_cvar_tail_risk',
      'gamblers_fallacy_asymmetric_recovery_equity_models',
      'van_tharp_position_sizing_volatility_kelly',
      'cognitive_trading_biases_six_traps_playbook',
      'equity_markets_corporate_actions_ipo_settlement',
      'futures_margins_m2m_pricing_arbitrage',
      'open_interest_volume_beta_hedging_mastery',
      'currency_fx_mechanics_irp_carry_trade',
      'commodities_precious_energy_metals_agri_options'
    ];

    for (const id of expectedNewIds) {
      assert.ok(ids.has(id), `Missing trained curriculum document: ${id}`);
    }

    for (const doc of KNOWLEDGE_DOCUMENTS) {
      assert.ok(doc.title && doc.category && doc.type && doc.source && doc.lastUpdated);
      assert.ok(['Beginner', 'Intermediate', 'Advanced'].includes(doc.difficulty));
      assert.ok(doc.content.length > 200);
      assert.ok(Array.isArray(doc.keywords) && doc.keywords.length >= 4);
      assert.ok(Array.isArray(doc.suggestedFollowups) && doc.suggestedFollowups.length >= 2);
    }

    const coverage = getKnowledgeCatalogCoverage();
    assert.ok(coverage.coveredAreas.length >= 18);
  });

  test('2. SMC FVG & Kirkpatrick Chart Patterns retrieval accuracy', () => {
    const fvgRes = retrieveKnowledgeDocuments('15 min fvg proximal edge 50% consequent encroachment distal edge ifvg btcusd');
    assert.equal(fvgRes.passages[0]?.id, 'fvg_institutional_mitigation_playbook');
    assert.ok(fvgRes.passages[0].content.includes('46111.67'));
    assert.ok(fvgRes.passages[0].content.includes('Consequent Encroachment'));
    assert.ok(fvgRes.passages[0].content.includes('Inverse FVG'));

    const patRes = retrieveKnowledgeDocuments('kirkpatrick head and shoulders neckline rectangle shortfall cup and handle');
    assert.equal(patRes.passages[0]?.id, 'classical_chart_patterns_kirkpatrick_playbook');
    assert.ok(patRes.passages[0].content.includes('does NOT exist as a live trade until the actual breakout'));

    const trapRes = retrieveKnowledgeDocuments('false breakout failed breakout stop and reverse throwback pullback confirmation filters');
    assert.equal(trapRes.passages[0]?.id, 'breakout_confirmation_traps_retracements_doctrine');
    assert.ok(trapRes.passages[0].content.includes('Stop-and-Reverse'));

    const barRes = retrieveKnowledgeDocuments('nr4 narrow range 4 pipe bottom explosion gap pivot inside bar');
    assert.equal(barRes.passages[0]?.id, 'short_term_candlesticks_volatility_patterns');
    assert.ok(barRes.passages[0].content.includes('Explosion Gap Pivot'));
  });

  test('3. Varsity Mod 10 Quantitative Systems (Correlation Pair, Cointegration ADF/Z-Score, Calendar Spread, Momentum)', () => {
    const corrRes = retrieveKnowledgeDocuments('mark whistler pair trading correlation density curve norm.dist ratio');
    assert.equal(corrRes.passages[0]?.id, 'systematic_pair_trading_correlation_method');
    assert.ok(corrRes.passages[0].content.includes('0.025'));
    assert.ok(corrRes.passages[0].content.includes('0.975'));

    const cointRes = retrieveKnowledgeDocuments('cointegration error ratio linear regression adf test p-value residual z-score beta neutral');
    assert.equal(cointRes.passages[0]?.id, 'statistical_arbitrage_cointegration_adf_zscore');
    assert.ok(cointRes.passages[0].content.includes('Z <= -2.5'));
    assert.ok(cointRes.passages[0].content.includes('Z >= +2.5'));
    assert.ok(cointRes.passages[0].content.includes('p-value <= 0.05'));

    const calRes = retrieveKnowledgeDocuments('futures calendar spread near month current month mean 1 sd transaction cost');
    assert.equal(calRes.passages[0]?.id, 'futures_calendar_spreads_mean_reversion');
    assert.ok(calRes.passages[0].content.includes('Mean + 1 SD'));

    const momRes = retrieveKnowledgeDocuments('systematic momentum portfolio equal weight top 15 stocks monthly rebalancing momentum crash');
    assert.equal(momRes.passages[0]?.id, 'systematic_momentum_portfolio_construction');
    assert.ok(momRes.passages[0].content.includes('150–200'));
  });

  test('4. Varsity Mod 9 Risk Management & Behavioral Finance (Covariance, VaR/CVaR, Equity Models, ATR/Kelly, 6 Biases)', () => {
    const covRes = retrieveKnowledgeDocuments('variance covariance matrix efficient frontier minimum variance portfolio annualized volatility');
    assert.equal(covRes.passages[0]?.id, 'portfolio_math_covariance_efficient_frontier');
    assert.ok(covRes.passages[0].content.includes('√252'));

    const varRes = retrieveKnowledgeDocuments('value at risk 95% var cvar expected shortfall black monday fat tails');
    assert.equal(varRes.passages[0]?.id, 'value_at_risk_var_cvar_tail_risk');
    assert.ok(varRes.passages[0].content.includes('Expected Shortfall'));

    const eqRes = retrieveKnowledgeDocuments('gamblers fallacy recovery trauma van tharp reduced total equity core equity');
    assert.equal(eqRes.passages[0]?.id, 'gamblers_fallacy_asymmetric_recovery_equity_models');
    assert.ok(eqRes.passages[0].content.includes('Reduced Total Equity'));

    const posRes = retrieveKnowledgeDocuments('percentage volatility atr sizing portfolio heat 15% fractional kelly criterion');
    assert.equal(posRes.passages[0]?.id, 'van_tharp_position_sizing_volatility_kelly');
    assert.ok(posRes.passages[0].content.includes('0.25 (25% Full Kelly!)'));

    const biasRes = retrieveKnowledgeDocuments('illusion of control recency bias anchoring focalism functional fixedness confirmation bias attribution bias');
    assert.equal(biasRes.passages[0]?.id, 'cognitive_trading_biases_six_traps_playbook');
    assert.ok(biasRes.passages[0].content.includes('Anchoring Bias'));
    assert.ok(biasRes.passages[0].content.includes('Attribution Bias'));
  });

  test('5. Varsity Mod 1, 4, 8 Equity, Futures, FX & Commodities Mastery', () => {
    const eqPlumb = retrieveKnowledgeDocuments('sebi nsdl cdsl ofs fpo bonus issue stock split rights issue buyback btst short delivery');
    assert.equal(eqPlumb.passages[0]?.id, 'equity_markets_corporate_actions_ipo_settlement');
    assert.ok(eqPlumb.passages[0].content.includes('Ex-Dividend Date'));

    const futRes = retrieveKnowledgeDocuments('span margin exposure margin m2m mark to market impact cost cost of carry contango backwardation cash and carry');
    assert.equal(futRes.passages[0]?.id, 'futures_margins_m2m_pricing_arbitrage');
    assert.ok(futRes.passages[0].content.includes('SPAN Margin'));
    assert.ok(futRes.passages[0].content.includes('Contango'));

    const oiRes = retrieveKnowledgeDocuments('open interest oi 4 quadrant short covering long buildup portfolio beta hedging index futures');
    assert.equal(oiRes.passages[0]?.id, 'open_interest_volume_beta_hedging_mastery');
    assert.ok(oiRes.passages[0].content.includes('SLOPE(Stock Daily Returns, Index Daily Returns)'));

    const fxRes = retrieveKnowledgeDocuments('interest rate parity forward premia rbi reference rate hawkish dovish usdinr cross currency');
    assert.equal(fxRes.passages[0]?.id, 'currency_fx_mechanics_irp_carry_trade');
    assert.ok(fxRes.passages[0].content.includes('R_quote'));

    const comRes = retrieveKnowledgeDocuments('mcx tick size compulsory delivery brent vs wti black 76 ctm explicit instruction devolvement margin');
    assert.equal(comRes.passages[0]?.id, 'commodities_precious_energy_metals_agri_options');
    assert.ok(comRes.passages[0].content.includes('Black-76'));
    assert.ok(comRes.passages[0].content.includes('Long Put -> Short Futures'));
  });

  test('6. Word boundary & noise resilience prevents short finance tokens matching substrings', () => {
    const noiseRes = retrieveKnowledgeDocuments('hello how is the weather going around coins globally');
    assert.equal(noiseRes.retrieved, 0, 'Short acronyms like oi/ob/co must never false-match inside "going/coins/global"');
  });

  test('7. Intent routing, Hinglish language mirroring, market preservation, and 0-trade isolation', () => {
    const hinglishFvg = classifyIntent('FVG me Consequent Encroachment aur IFVG kya hota hai?');
    assert.equal(hinglishFvg.intent, 'TRADING_EDUCATION');
    assert.equal(hinglishFvg.language, 'hinglish');
    assert.equal(hinglishFvg.needsJournal, false);
    assert.ok(hinglishFvg.fastAnswer.includes('Proximal Edge'));

    const cointIntent = classifyIntent('Walk me through cointegration ADF test p-value and Error Ratio rules');
    assert.equal(cointIntent.intent, 'KNOWLEDGE_RETRIEVAL');
    assert.equal(cointIntent.needsJournal, false);

    const liveChartIntent = classifyIntent('Analyse BTCUSD on 15m chart for pullback setup');
    assert.equal(liveChartIntent.intent, 'MARKET_QUERY');
    assert.equal(liveChartIntent.extractedSymbol, 'BTCUSD');
    assert.equal(liveChartIntent.extractedTimeframe, '15m');

    const oiIntent = classifyIntent('Explain short covering and long buildup in open interest matrix');
    assert.equal(oiIntent.intent, 'KNOWLEDGE_RETRIEVAL');
    assert.equal(oiIntent.needsJournal, false);
  });

  test('8. End-to-end offline processAiCoachChat delivers grounded curriculum without journal leak', async () => {
    const res = await processAiCoachChat({
      question: 'Explain Black-76 commodity options, CTM explicit instruction, and devolvement margin',
      user: { _id: 'test_curriculum_user_1' },
      userApiKey: 'offline'
    });

    assert.equal(res.success, true);
    assert.equal(res.intent, 'KNOWLEDGE_RETRIEVAL');
    assert.ok(res.answer.includes('Black-76'));
    assert.ok(res.answer.includes('Explicit Exercise Instruction'));
    assert.ok(res.answer.includes('Source: TradeJourn Verified Knowledge Base'));
    assert.ok(!res.answer.includes('0 closed trades'), 'Must never leak 0 closed trades on curriculum questions');
  });

  test('9. Chart image attachment handles offline disclosure cleanly & injects FVG/Pattern doctrine into Gemini payload', async () => {
    const fakePngDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

    const offlineImg = await processAiCoachChat({
      question: 'Inspect this BTCUSD 15m FVG chart setup',
      image: fakePngDataUrl,
      user: { _id: 'test_curriculum_user_2' },
      userApiKey: 'offline'
    });

    assert.equal(offlineImg.success, true);
    assert.ok(offlineImg.answer.includes('OFFLINE MODE DISCLOSURE'));
    assert.ok(offlineImg.answer.includes('Proximal Edge'));
    assert.ok(offlineImg.answer.includes('Consequent Encroachment'));
    assert.ok(offlineImg.answer.includes('Distal Edge'));

    // Mock Gemini fetch to inspect live prompt payload (image + knowledge doctrine injection)
    const originalFetch = global.fetch;
    let capturedBody = null;

    global.fetch = async (_url, init) => {
      capturedBody = JSON.parse(init.body);
      return {
        ok: true,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: 'Bearish 15m FVG detected around 46111.67 proximal edge with sell-side liquidity target near 43700.'
                  }
                ]
              }
            }
          ]
        })
      };
    };

    try {
      const liveImg = await processAiCoachChat({
        question: 'Inspect this BTCUSD 15m FVG chart setup',
        image: fakePngDataUrl,
        user: { _id: 'test_curriculum_user_3' },
        userApiKey: 'mock-gemini-test-key'
      });

      assert.equal(liveImg.success, true);
      assert.equal(liveImg.provider, 'gemini');
      assert.ok(liveImg.answer.includes('46111.67'));

      const userContents = capturedBody.contents.filter(c => c.role === 'user');
      const allUserTexts = userContents.flatMap(c => c.parts.filter(p => p.text).map(p => p.text)).join('\n');
      const hasInlineImage = userContents.some(c => c.parts.some(p => p.inline_data && p.inline_data.mime_type === 'image/png'));

      assert.ok(hasInlineImage, 'Must forward inline_data image bytes to Gemini');
      assert.ok(allUserTexts.includes('Proximal Edge'), 'Must include 4-point institutional chart audit prompt');
      assert.ok(allUserTexts.includes('KNOWLEDGE') && allUserTexts.includes('Consequent Encroachment'), 'Must inject retrieved FVG/chart doctrine into Gemini context');
    } finally {
      global.fetch = originalFetch;
    }
  });
});
