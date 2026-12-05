/**
 * TradeJourn Technical Analysis Engine
 * =====================================
 * Mathematical indicators, market structure, and scenario planning
 * executed over real OHLCV candle arrays.
 */

// 1. Simple Moving Average (SMA)
function calculateSMA(candles, period = 20) {
  if (!candles || candles.length < period) return null;
  const slice = candles.slice(-period);
  const sum = slice.reduce((acc, c) => acc + c.close, 0);
  return Number((sum / period).toFixed(4));
}

// 2. Exponential Moving Average (EMA)
function calculateEMA(candles, period = 20) {
  if (!candles || candles.length < period) return null;
  const k = 2 / (period + 1);
  let ema = candles.slice(0, period).reduce((acc, c) => acc + c.close, 0) / period;
  for (let i = period; i < candles.length; i++) {
    ema = candles[i].close * k + ema * (1 - k);
  }
  return Number(ema.toFixed(4));
}

// 3. Relative Strength Index (RSI 14)
function calculateRSI(candles, period = 14) {
  if (!candles || candles.length <= period) return null;
  let gains = 0;
  let losses = 0;

  for (let i = 1; i <= period; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    if (diff >= 0) gains += diff;
    else losses += Math.abs(diff);
  }

  let avgGain = gains / period;
  let avgLoss = losses / period;

  for (let i = period + 1; i < candles.length; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    if (diff >= 0) {
      avgGain = (avgGain * (period - 1) + diff) / period;
      avgLoss = (avgLoss * (period - 1)) / period;
    } else {
      avgGain = (avgGain * (period - 1)) / period;
      avgLoss = (avgLoss * (period - 1) + Math.abs(diff)) / period;
    }
  }

  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  const rsi = 100 - (100 / (1 + rs));
  return Number(rsi.toFixed(1));
}

// 4. Moving Average Convergence Divergence (MACD)
function calculateMACD(candles, fast = 12, slow = 26, signalPeriod = 9) {
  if (!candles || candles.length < slow + signalPeriod) return null;

  const getEmaSeries = (data, p) => {
    const k = 2 / (p + 1);
    let val = data.slice(0, p).reduce((sum, c) => sum + c.close, 0) / p;
    const series = [val];
    for (let i = p; i < data.length; i++) {
      val = data[i].close * k + val * (1 - k);
      series.push(val);
    }
    return series;
  };

  const fastEma = getEmaSeries(candles, fast);
  const slowEma = getEmaSeries(candles, slow);

  const macdLine = [];
  const offset = slow - fast;
  for (let i = 0; i < slowEma.length; i++) {
    macdLine.push(fastEma[i + offset] - slowEma[i]);
  }

  // Signal Line
  const kSignal = 2 / (signalPeriod + 1);
  let sig = macdLine.slice(0, signalPeriod).reduce((sum, v) => sum + v, 0) / signalPeriod;
  for (let i = signalPeriod; i < macdLine.length; i++) {
    sig = macdLine[i] * kSignal + sig * (1 - kSignal);
  }

  const currentMacd = macdLine[macdLine.length - 1];
  const histogram = currentMacd - sig;

  return {
    macd: Number(currentMacd.toFixed(4)),
    signal: Number(sig.toFixed(4)),
    histogram: Number(histogram.toFixed(4)),
    momentum: histogram > 0 ? 'BULLISH' : 'BEARISH'
  };
}

// 5. Average True Range (ATR 14)
function calculateATR(candles, period = 14) {
  if (!candles || candles.length <= period) return null;
  const trs = [];
  for (let i = 1; i < candles.length; i++) {
    const high = candles[i].high;
    const low = candles[i].low;
    const prevClose = candles[i - 1].close;
    const tr = Math.max(high - low, Math.abs(high - prevClose), Math.abs(low - prevClose));
    trs.push(tr);
  }

  let atr = trs.slice(0, period).reduce((sum, v) => sum + v, 0) / period;
  for (let i = period; i < trs.length; i++) {
    atr = (atr * (period - 1) + trs[i]) / period;
  }
  return Number(atr.toFixed(4));
}

// 6. Bollinger Bands (20, 2)
function calculateBollingerBands(candles, period = 20, multiplier = 2) {
  if (!candles || candles.length < period) return null;
  const slice = candles.slice(-period);
  const sma = slice.reduce((sum, c) => sum + c.close, 0) / period;
  const variance = slice.reduce((sum, c) => sum + Math.pow(c.close - sma, 2), 0) / period;
  const stdDev = Math.sqrt(variance);

  return {
    upper: Number((sma + multiplier * stdDev).toFixed(4)),
    middle: Number(sma.toFixed(4)),
    lower: Number((sma - multiplier * stdDev).toFixed(4))
  };
}

// 7. Swing Highs & Lows
function detectSwingPoints(candles, left = 2, right = 2) {
  if (!candles || candles.length < left + right + 1) return { swingHighs: [], swingLows: [] };
  const swingHighs = [];
  const swingLows = [];

  for (let i = left; i < candles.length - right; i++) {
    const currentHigh = candles[i].high;
    const currentLow = candles[i].low;

    let isHigh = true;
    let isLow = true;

    for (let j = i - left; j <= i + right; j++) {
      if (j === i) continue;
      if (candles[j].high >= currentHigh) isHigh = false;
      if (candles[j].low <= currentLow) isLow = false;
    }

    if (isHigh) swingHighs.push({ price: currentHigh, time: candles[i].time });
    if (isLow) swingLows.push({ price: currentLow, time: candles[i].time });
  }

  return { swingHighs, swingLows };
}

// 8. Market Structure & Trend
function detectMarketStructure(candles) {
  if (!candles || candles.length < 10) return { trend: 'NEUTRAL', structure: 'Ranging / Accumulation' };
  const { swingHighs, swingLows } = detectSwingPoints(candles);

  if (swingHighs.length >= 2 && swingLows.length >= 2) {
    const lastHigh = swingHighs[swingHighs.length - 1].price;
    const prevHigh = swingHighs[swingHighs.length - 2].price;
    const lastLow = swingLows[swingLows.length - 1].price;
    const prevLow = swingLows[swingLows.length - 2].price;

    if (lastHigh > prevHigh && lastLow > prevLow) {
      return { trend: 'BULLISH', structure: 'Higher Highs (HH) & Higher Lows (HL)' };
    }
    if (lastHigh < prevHigh && lastLow < prevLow) {
      return { trend: 'BEARISH', structure: 'Lower Highs (LH) & Lower Lows (LL)' };
    }
  }

  // Fallback to EMA slope
  const ema20 = calculateEMA(candles, 10);
  const lastClose = candles[candles.length - 1].close;
  if (ema20 && lastClose > ema20) {
    return { trend: 'BULLISH', structure: 'Trading above 10 EMA' };
  } else if (ema20 && lastClose < ema20) {
    return { trend: 'BEARISH', structure: 'Trading below 10 EMA' };
  }

  return { trend: 'NEUTRAL', structure: 'Consolidation' };
}

// 9. Break of Structure (BOS) and Change of Character (CHOCH)
function detectBOSandCHOCH(candles) {
  if (!candles || candles.length < 12) return { events: [], currentStatus: 'Insufficient candles' };
  const { swingHighs, swingLows } = detectSwingPoints(candles);
  if (!swingHighs.length || !swingLows.length) return { events: [], currentStatus: 'Consolidation' };

  const lastHigh = swingHighs[swingHighs.length - 1].price;
  const lastLow = swingLows[swingLows.length - 1].price;
  const lastBar = candles[candles.length - 1];
  const prevBar = candles[candles.length - 2];

  const events = [];

  // Check BOS / CHOCH on latest candle close
  if (lastBar.close > lastHigh && prevBar.close <= lastHigh) {
    events.push({
      type: 'BOS_BULLISH',
      level: lastHigh,
      time: lastBar.time,
      description: `Candle closed above swing high (${lastHigh}), confirming bullish break of structure.`
    });
  } else if (lastBar.close < lastLow && prevBar.close >= lastLow) {
    events.push({
      type: 'BOS_BEARISH',
      level: lastLow,
      time: lastBar.time,
      description: `Candle closed below swing low (${lastLow}), confirming bearish break of structure.`
    });
  }

  return {
    events,
    swingHigh: lastHigh,
    swingLow: lastLow,
    currentStatus: events.length > 0 ? events[0].description : 'Price operating within established swing bounds'
  };
}

// 10. Liquidity Sweep Detector (Purge & Revert)
function detectLiquiditySweep(candles) {
  if (!candles || candles.length < 10) return { detected: false };
  const { swingHighs, swingLows } = detectSwingPoints(candles);
  if (!swingHighs.length || !swingLows.length) return { detected: false };

  const recentCandles = candles.slice(-5);
  const priorHigh = swingHighs[swingHighs.length - 1].price;
  const priorLow = swingLows[swingLows.length - 1].price;

  for (const c of recentCandles) {
    // Buy-side liquidity sweep: High pierced swing high, but close remained below it
    if (c.high > priorHigh && c.close < priorHigh) {
      return {
        detected: true,
        type: 'BUY_SIDE_LIQUIDITY_SWEEP',
        level: priorHigh,
        wickHigh: c.high,
        time: c.time,
        implication: 'Buy-side liquidity swept above resistance. Watch for bearish displacement or rejection.'
      };
    }
    // Sell-side liquidity sweep: Low pierced swing low, but close remained above it
    if (c.low < priorLow && c.close > priorLow) {
      return {
        detected: true,
        type: 'SELL_SIDE_LIQUIDITY_SWEEP',
        level: priorLow,
        wickLow: c.low,
        time: c.time,
        implication: 'Sell-side liquidity swept below support. Watch for bullish displacement or rebound.'
      };
    }
  }

  return { detected: false };
}

// 11. Fair Value Gap (FVG) Imbalance Detection
function detectFairValueGaps(candles) {
  if (!candles || candles.length < 3) return [];
  const fvgs = [];

  for (let i = 2; i < candles.length; i++) {
    const c1 = candles[i - 2];
    const c2 = candles[i - 1];
    const c3 = candles[i];

    // Bullish FVG: c1.high < c3.low
    if (c1.high < c3.low) {
      fvgs.push({
        type: 'BULLISH_FVG',
        top: Number(c3.low.toFixed(4)),
        bottom: Number(c1.high.toFixed(4)),
        imbalanceSize: Number((c3.low - c1.high).toFixed(4)),
        time: c2.time
      });
    }
    // Bearish FVG: c1.low > c3.high
    else if (c1.low > c3.high) {
      fvgs.push({
        type: 'BEARISH_FVG',
        top: Number(c1.low.toFixed(4)),
        bottom: Number(c3.high.toFixed(4)),
        imbalanceSize: Number((c1.low - c3.high).toFixed(4)),
        time: c2.time
      });
    }
  }

  return fvgs.slice(-3); // return last 3 active imbalances
}

// 12. RSI Regular Divergence Detection
function detectRSIDivergence(candles) {
  if (!candles || candles.length < 25) return null;
  const rsiValues = [];
  for (let i = 15; i <= candles.length; i++) {
    rsiValues.push({
      time: candles[i - 1].time,
      price: candles[i - 1].close,
      rsi: calculateRSI(candles.slice(0, i), 14)
    });
  }

  if (rsiValues.length < 6) return null;

  const last = rsiValues[rsiValues.length - 1];
  const prev = rsiValues[rsiValues.length - 5];

  if (!last.rsi || !prev.rsi) return null;

  // Bearish Divergence: Price Higher High, RSI Lower High
  if (last.price > prev.price && last.rsi < prev.rsi && last.rsi > 60) {
    return {
      type: 'BEARISH_DIVERGENCE',
      description: 'Price printed a higher high while RSI printed a lower high (momentum exhaustion).'
    };
  }

  // Bullish Divergence: Price Lower Low, RSI Higher Low
  if (last.price < prev.price && last.rsi > prev.rsi && last.rsi < 40) {
    return {
      type: 'BULLISH_DIVERGENCE',
      description: 'Price printed a lower low while RSI printed a higher low (selling exhaustion).'
    };
  }

  return null;
}

// 13. Institutional Order Block & Dealing Range (Premium vs Discount)
function detectOrderBlocksAndZones(candles) {
  if (!candles || candles.length < 8) {
    return { orderBlocks: [], dealingRange: null };
  }

  const { swingHighs, swingLows } = detectSwingPoints(candles);
  let dealingRange = null;

  const high = swingHighs.length > 0 ? swingHighs[swingHighs.length - 1].price : Math.max(...candles.map(c => c.high));
  const low = swingLows.length > 0 ? swingLows[swingLows.length - 1].price : Math.min(...candles.map(c => c.low));
  const currentPrice = candles[candles.length - 1].close;
  const equilibrium = Number(((high + low) / 2).toFixed(4));
  const pricingZone = currentPrice > equilibrium
    ? 'PREMIUM (Above 50% Equilibrium — Favorable for short setups / take-profit)'
    : 'DISCOUNT (Below 50% Equilibrium — Favorable for long setups / value buying)';

  dealingRange = {
    swingHigh: high,
    swingLow: low,
    equilibrium,
    currentPrice,
    pricingZone
  };

  const orderBlocks = [];
  for (let i = 2; i < candles.length - 1; i++) {
    const candle = candles[i];
    const nextCandle = candles[i + 1];

    // Bullish Order Block: down candle followed by aggressive expansion candle
    if (candle.close < candle.open && nextCandle.close > nextCandle.open && (nextCandle.close - nextCandle.open) > (candle.open - candle.close) * 1.5) {
      orderBlocks.push({
        type: 'BULLISH_ORDER_BLOCK',
        top: Math.max(candle.open, candle.close),
        bottom: candle.low,
        time: candle.time,
        note: 'Institutional demand zone. Re-tests can offer high-probability long execution.'
      });
    }

    // Bearish Order Block: up candle followed by aggressive drop
    if (candle.close > candle.open && nextCandle.close < nextCandle.open && (nextCandle.open - nextCandle.close) > (candle.close - candle.open) * 1.5) {
      orderBlocks.push({
        type: 'BEARISH_ORDER_BLOCK',
        top: candle.high,
        bottom: Math.min(candle.open, candle.close),
        time: candle.time,
        note: 'Institutional supply zone. Rallies into this zone can offer high-probability short execution.'
      });
    }
  }

  return {
    dealingRange,
    orderBlocks: orderBlocks.slice(-3)
  };
}

/**
 * Format prices cleanly according to instrument scale (no noisy 4-decimal trailing digits on Gold/BTC)
 */
function formatMarketPrice(val, symbol = '') {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return 'N/A';
  const n = Number(val);
  const sym = (symbol || '').toUpperCase();
  if (/JPY/.test(sym)) return Number(n.toFixed(3)).toString();
  if (Math.abs(n) < 20) return n.toFixed(4);
  if (Math.abs(n) < 500) return Number(n.toFixed(2)).toString();
  return Number(n.toFixed(1)).toString();
}

function getHumanInstrumentName(symbol = '') {
  const map = {
    XAUUSD: 'Gold (XAUUSD)',
    XAGUSD: 'Silver (XAGUSD)',
    BTCUSD: 'Bitcoin (BTCUSD)',
    ETHUSD: 'Ethereum (ETHUSD)',
    US30: 'Dow Jones (US30)',
    NAS100: 'Nasdaq 100 (NAS100)'
  };
  const key = (symbol || 'Instrument').toUpperCase();
  return map[key] || key;
}

/**
 * Resolve true overhead resistance (> price) and underlying support (< price)
 */
function resolveKeyLevels({ price, swingHighs, swingLows, bb, high24h, low24h, candles, atrValue }) {
  const minGap = Math.max(atrValue * 0.15, price * 0.0005);

  const aboveCandidates = [
    ...swingHighs.map(h => h.price),
    bb?.upper,
    high24h,
    ...(candles ? [Math.max(...candles.slice(-20).map(c => c.high))] : [])
  ].filter(v => typeof v === 'number' && !Number.isNaN(v) && v > price + minGap);

  const belowCandidates = [
    ...swingLows.map(l => l.price),
    bb?.lower,
    low24h,
    ...(candles ? [Math.min(...candles.slice(-20).map(c => c.low))] : [])
  ].filter(v => typeof v === 'number' && !Number.isNaN(v) && v < price - minGap);

  // Closest overhead resistance and closest underlying support
  aboveCandidates.sort((a, b) => a - b);
  belowCandidates.sort((a, b) => b - a);

  const nearestResistance = aboveCandidates.length > 0
    ? aboveCandidates[0]
    : (high24h && high24h > price ? high24h : price + atrValue * 1.2);

  const nearestSupport = belowCandidates.length > 0
    ? belowCandidates[0]
    : (low24h && low24h < price ? low24h : price - atrValue * 1.2);

  return { nearestResistance, nearestSupport };
}

/**
 * Generate Concise, Human-Like Market Analysis Outlook
 * Preserves verified feed transparency, key levels above/below price,
 * both directional scenarios with invalidations, and non-promissory risk guidance.
 */
function generateStructuredOutlook(marketData, options = {}) {
  const isHi = options?.language === 'hinglish';
  const label = getHumanInstrumentName(marketData?.symbol);

  if (!marketData || marketData.status === 'UNAVAILABLE' || !marketData.candles || marketData.candles.length === 0) {
    return isHi
      ? `**${label}**: Live market feed abhi unavailable ya closed hai, isliye main bina verified data ke price levels guess nahi karunga. Market reopen hone par dubara poochhein—tab tak apni playbook aur 1%–2% risk plan ready rakhein.`
      : `**${label}**: External market feed is currently unavailable or closed for the weekend, so I won't guess or fabricate prices. Check back once liquid market hours resume—until then, stick to your playbook and risk rules.`;
  }

  const {
    symbol,
    price,
    change24h = 0,
    high24h,
    low24h,
    candles,
    provider,
    source,
    timestamp,
    timeframe = '1h',
    status = 'LIVE',
    cacheAgeSeconds,
    candleIntegrity,
    isVerifiedExternal
  } = marketData;

  const rsi = calculateRSI(candles, 14);
  const macd = calculateMACD(candles);
  const atr = calculateATR(candles, 14);
  const bb = calculateBollingerBands(candles, 20);
  const structure = detectMarketStructure(candles);
  const { swingHighs, swingLows } = detectSwingPoints(candles);
  const bosData = detectBOSandCHOCH(candles);
  const liquiditySweep = detectLiquiditySweep(candles);
  const fvgs = detectFairValueGaps(candles);
  const divergence = detectRSIDivergence(candles);
  const obData = detectOrderBlocksAndZones(candles);

  const atrValue = atr || Number((price * 0.005).toFixed(4));
  const { nearestResistance, nearestSupport } = resolveKeyLevels({
    price,
    swingHighs,
    swingLows,
    bb,
    high24h,
    low24h,
    candles,
    atrValue
  });

  const fmt = v => formatMarketPrice(v, symbol);
  const priceStr = fmt(price);
  const resStr = fmt(nearestResistance);
  const supStr = fmt(nearestSupport);
  const bullTargetStr = fmt(nearestResistance + atrValue * 1.2);
  const bearTargetStr = fmt(nearestSupport - atrValue * 1.2);
  const changeStr = `${change24h >= 0 ? '+' : ''}${Number(change24h).toFixed(2)}%`;

  // Honest concise feed badge
  let statusText = 'Live';
  if (status === 'DELAYED') statusText = 'Delayed ~15m';
  else if (status === 'CACHED') statusText = `Cached (${cacheAgeSeconds || '<30'}s)`;
  else if (status === 'LIVE') statusText = 'Verified Live';
  else if (status === 'MARKET_CLOSED') statusText = 'Weekend Closed';

  const providerName = provider || source || 'External Feed';
  const verifyTag = isVerifiedExternal ? 'Verified Provider' : 'Offline Sandbox';
  const timeStr = timestamp ? new Date(timestamp).toUTCString() : 'N/A';

  // Pick single most actionable SMC clue (no raw snake_case enum spam)
  const biasWord = structure.trend === 'BULLISH' ? (isHi ? 'bullish' : 'bullish')
    : structure.trend === 'BEARISH' ? (isHi ? 'bearish' : 'bearish')
    : (isHi ? 'sideways/neutral' : 'range-bound');
  const eqVal = obData.dealingRange ? fmt(obData.dealingRange.equilibrium) : null;
  const inPremium = obData.dealingRange && price > obData.dealingRange.equilibrium;

  let rsiNote = '';
  if (rsi) {
    if (rsi > 70) rsiNote = isHi ? `RSI ${rsi} (overbought)` : `RSI ${rsi} (stretched/overbought)`;
    else if (rsi < 30) rsiNote = isHi ? `RSI ${rsi} (oversold)` : `RSI ${rsi} (oversold)`;
    else rsiNote = `RSI ${rsi}`;
  }

  // Pick at most ONE closest relevant FVG / OB / Sweep note in plain human wording
  let zoneNote = '';
  const nearbyFvg = fvgs.slice().reverse().find(f => f.top <= price + atrValue && f.bottom >= price - atrValue * 3);
  if (liquiditySweep.detected) {
    const dir = liquiditySweep.type.includes('BUY') ? (isHi ? 'resistance ke upar liquidity sweep' : 'liquidity sweep above swing high') : (isHi ? 'support ke neeche liquidity sweep' : 'liquidity sweep below swing low');
    zoneNote = isHi ? ` Recent candle me **${dir}** (${fmt(liquiditySweep.level)}) dikha hai.` : ` Watch the recent **${dir}** around **${fmt(liquiditySweep.level)}**.`;
  } else if (nearbyFvg) {
    const kind = nearbyFvg.type === 'BULLISH_FVG' ? (isHi ? 'bullish FVG demand' : 'bullish FVG demand zone') : (isHi ? 'bearish FVG supply' : 'bearish FVG supply zone');
    zoneNote = isHi
      ? ` Paas me **${kind}** (${fmt(nearbyFvg.bottom)}–${fmt(nearbyFvg.top)}) active hai.`
      : ` Keep an eye on the nearby **${kind}** (**${fmt(nearbyFvg.bottom)}–${fmt(nearbyFvg.top)}**).`;
  } else if (divergence) {
    zoneNote = isHi ? ` Momentum me ${divergence.type === 'BEARISH_DIVERGENCE' ? 'bearish' : 'bullish'} RSI divergence dikh raha hai.` : ` ${divergence.description}`;
  }

  const gapNotice = candleIntegrity?.hasGaps ? ` *(${candleIntegrity.gaps.length} feed candle gap detected.)*` : '';
  const macdLean = macd ? (macd.histogram > 0 ? 'MACD positive' : 'MACD soft') : '';
  const momentumBit = [rsiNote, macdLean].filter(Boolean).join(', ');

  if (isHi) {
    const zoneLabel = eqVal ? (inPremium ? `Premium zone (${eqVal} equilibrium se upar)` : `Discount zone (${eqVal} equilibrium se neeche)`) : '';
    return `**${label} (${timeframe}) — ${priceStr}** (${changeStr}) · *${statusText} (${providerName}, ${verifyTag} · ${timeStr})*${gapNotice}

Abhi bias **${biasWord}** hai (${structure.structure})${zoneLabel ? `, price **${zoneLabel}** me hai` : ''}${momentumBit ? ` with ${momentumBit}` : ''}.${zoneNote}

• **Key Levels:** Support **${supStr}** | Resistance **${resStr}**
• **Bullish Case:** **${supStr}** hold hone ya **${resStr}** ke upar clean 1h close par next target **${bullTargetStr}** (invalid agar **${supStr}** ke neeche close ho).
• **Bearish Case:** **${resStr}** se rejection ya **${supStr}** breakdown par **${bearTargetStr}** tak slide ho sakta hai (invalid agar **${resStr}** ke upar close de).

*Risk Note: Ye probabilistic levels hain, profit guarantee nahi hai — max 1%–2% capital risk aur hard stop-loss follow karein.*`;
  }

  const rangePhrase = eqVal ? ` in **${inPremium ? 'Premium' : 'Discount'}** (${inPremium ? 'above' : 'below'} the **${eqVal}** equilibrium)` : '';
  const statusSuffix = status === 'MARKET_CLOSED' ? ' once markets reopen' : '';

  return `**${label} (${timeframe}) — ${priceStr}** (${changeStr}) · *${statusText} (${providerName}, ${verifyTag} · ${timeStr})*${gapNotice}

Structure is leaning **${biasWord}** (${structure.structure})${rangePhrase}${momentumBit ? `, with ${momentumBit}` : ''}.${zoneNote}

• **Key Levels:** Support **${supStr}** | Resistance **${resStr}**
• **Bullish Plan:** Holding **${supStr}** or closing cleanly above **${resStr}** opens **${bullTargetStr}**; invalidated on a close below **${supStr}**.
• **Bearish Plan:** Rejecting near **${resStr}** or breaking below **${supStr}** exposes **${bearTargetStr}**; invalidated on a close above **${resStr}**.

*Risk note: Probabilistic scenarios only—never a guaranteed return. Risk 1%–2% max with a hard stop-loss${statusSuffix}.*`;
}

module.exports = {
  calculateSMA,
  calculateEMA,
  calculateRSI,
  calculateMACD,
  calculateATR,
  calculateBollingerBands,
  detectSwingPoints,
  detectMarketStructure,
  detectBOSandCHOCH,
  detectLiquiditySweep,
  detectFairValueGaps,
  detectRSIDivergence,
  detectOrderBlocksAndZones,
  generateStructuredOutlook
};

