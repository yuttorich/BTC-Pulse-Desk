import type {
  Candle,
  DailyOptimalSummary,
  IndicatorSeries,
  OptimalTradePair,
  SignalAnalysis,
  SupportResistanceLevel,
} from '../types/trading';
import { formatThaiDate, getBangkokDayKey } from './formatters';

function computeEMA(values: number[], period: number): (number | null)[] {
  const result: (number | null)[] = new Array(values.length).fill(null);
  if (values.length < period) return result;

  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += values[i];
  }
  let prevEma = sum / period;
  result[period - 1] = prevEma;

  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    prevEma = values[i] * k + prevEma * (1 - k);
    result[i] = prevEma;
  }
  return result;
}

function computeBollinger(
  values: number[],
  period = 20,
  mult = 2,
): {
  upper: (number | null)[];
  middle: (number | null)[];
  lower: (number | null)[];
} {
  const upper: (number | null)[] = new Array(values.length).fill(null);
  const middle: (number | null)[] = new Array(values.length).fill(null);
  const lower: (number | null)[] = new Array(values.length).fill(null);

  for (let i = period - 1; i < values.length; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) {
      sum += values[j];
    }
    const mean = sum / period;
    let sq = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const diff = values[j] - mean;
      sq += diff * diff;
    }
    const std = Math.sqrt(sq / period);
    middle[i] = mean;
    upper[i] = mean + mult * std;
    lower[i] = mean - mult * std;
  }

  return { upper, middle, lower };
}

function computeRSI(values: number[], period = 14): (number | null)[] {
  const rsi: (number | null)[] = new Array(values.length).fill(null);
  if (values.length <= period) return rsi;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = values[i] - values[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum += Math.abs(diff);
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  rsi[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < values.length; i++) {
    const diff = values[i] - values[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    rsi[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }

  return rsi;
}

function computeMACD(values: number[]): {
  line: (number | null)[];
  signal: (number | null)[];
  hist: (number | null)[];
} {
  const ema12 = computeEMA(values, 12);
  const ema26 = computeEMA(values, 26);
  const line: (number | null)[] = values.map((_, i) =>
    ema12[i] !== null && ema26[i] !== null ? ema12[i]! - ema26[i]! : null,
  );

  const validStart = line.findIndex((v) => v !== null);
  const signal: (number | null)[] = new Array(values.length).fill(null);
  const hist: (number | null)[] = new Array(values.length).fill(null);

  if (validStart !== -1) {
    const validMacd = line.slice(validStart).map((v) => v ?? 0);
    const sigSlice = computeEMA(validMacd, 9);
    for (let i = 0; i < sigSlice.length; i++) {
      const idx = validStart + i;
      signal[idx] = sigSlice[i];
      if (sigSlice[i] !== null && line[idx] !== null) {
        hist[idx] = line[idx]! - sigSlice[i]!;
      }
    }
  }

  return { line, signal, hist };
}

export function calculateIndicators(candles: Candle[]): IndicatorSeries {
  const closes = candles.map((c) => c.close);
  const ema9 = computeEMA(closes, 9);
  const ema21 = computeEMA(closes, 21);
  const ema50 = computeEMA(closes, 50);
  const bb = computeBollinger(closes, 20, 2);
  const rsi14 = computeRSI(closes, 14);
  const macd = computeMACD(closes);

  return {
    ema9,
    ema21,
    ema50,
    bbUpper: bb.upper,
    bbMiddle: bb.middle,
    bbLower: bb.lower,
    rsi14,
    macdLine: macd.line,
    macdSignal: macd.signal,
    macdHist: macd.hist,
  };
}

/**
 * Exact O(n) single optimal Buy -> Sell pair within a day's candle slice.
 * Guarantees netReturnPct accounts for round-trip exchange fee.
 */
function solveSingleBestForSlice(
  candles: Candle[],
  indices: number[],
  dayKey: string,
  feeRate: number,
): OptimalTradePair | null {
  if (indices.length < 2) return null;

  let minIdx = indices[0];
  let minPrice = candles[minIdx].close;
  let bestBuyIdx = -1;
  let bestSellIdx = -1;
  let bestRatio = 1; // sell / buy factor after fees

  for (let k = 1; k < indices.length; k++) {
    const idx = indices[k];
    const price = candles[idx].close;
    const ratioAfterFee = (price / minPrice) * (1 - feeRate) * (1 - feeRate);

    if (ratioAfterFee > bestRatio) {
      bestRatio = ratioAfterFee;
      bestBuyIdx = minIdx;
      bestSellIdx = idx;
    }

    if (price < minPrice) {
      minPrice = price;
      minIdx = idx;
    }
  }

  if (bestBuyIdx === -1 || bestSellIdx === -1 || bestRatio <= 1) {
    return null;
  }

  const buyC = candles[bestBuyIdx];
  const sellC = candles[bestSellIdx];
  const grossReturnPct = ((sellC.close - buyC.close) / buyC.close) * 100;
  const netReturnPct = (bestRatio - 1) * 100;
  const profitPerBtcUsd = sellC.close * (1 - feeRate) - buyC.close / (1 - feeRate);

  return {
    id: `${dayKey}-single-${bestBuyIdx}-${bestSellIdx}`,
    dayKey,
    buyIndex: bestBuyIdx,
    sellIndex: bestSellIdx,
    buyTime: buyC.time,
    sellTime: sellC.time,
    buyPrice: buyC.close,
    sellPrice: sellC.close,
    grossReturnPct,
    netReturnPct,
    profitPerBtcUsd,
  };
}

/**
 * Exact Dynamic Programming solver for multiple optimal Buy -> Sell swings in a day
 * accounting for transaction fees (feeRate per side) and minimum profit threshold.
 */
function solveMultiOptimalForSlice(
  candles: Candle[],
  indices: number[],
  dayKey: string,
  feeRate: number,
): { trades: OptimalTradePair[]; compoundNetPct: number; totalProfitPerBtcUsd: number } {
  const n = indices.length;
  if (n < 2) {
    return { trades: [], compoundNetPct: 0, totalProfitPerBtcUsd: 0 };
  }

  const cash = new Array<number>(n).fill(1);
  const btc = new Array<number>(n).fill(0);
  // Track state transitions for backtracking
  const cashFromBtc = new Array<boolean>(n).fill(false);
  const btcFromCash = new Array<boolean>(n).fill(false);

  const p0 = candles[indices[0]].close;
  cash[0] = 1;
  btc[0] = (1 / p0) * (1 - feeRate);
  btcFromCash[0] = true;

  for (let k = 1; k < n; k++) {
    const p = candles[indices[k]].close;
    const sellCandidate = btc[k - 1] * p * (1 - feeRate);
    if (sellCandidate > cash[k - 1]) {
      cash[k] = sellCandidate;
      cashFromBtc[k] = true;
    } else {
      cash[k] = cash[k - 1];
      cashFromBtc[k] = false;
    }

    const buyCandidate = (cash[k - 1] / p) * (1 - feeRate);
    if (buyCandidate > btc[k - 1]) {
      btc[k] = buyCandidate;
      btcFromCash[k] = true;
    } else {
      btc[k] = btc[k - 1];
      btcFromCash[k] = false;
    }
  }

  // Reconstruct exact buy/sell pairs ending in cash
  const pairs: { buyK: number; sellK: number }[] = [];
  let state: 'CASH' | 'BTC' = 'CASH';
  let pendingSellK = -1;

  for (let k = n - 1; k >= 0; k--) {
    if (state === 'CASH') {
      if (cashFromBtc[k]) {
        pendingSellK = k;
        state = 'BTC';
      }
    } else {
      if (btcFromCash[k]) {
        if (pendingSellK !== -1) {
          pairs.push({ buyK: k, sellK: pendingSellK });
          pendingSellK = -1;
        }
        state = 'CASH';
      }
    }
  }

  pairs.reverse();

  const trades: OptimalTradePair[] = [];
  let totalProfitPerBtcUsd = 0;

  for (let t = 0; t < pairs.length; t++) {
    const buyIdx = indices[pairs[t].buyK];
    const sellIdx = indices[pairs[t].sellK];
    const buyC = candles[buyIdx];
    const sellC = candles[sellIdx];
    const grossReturnPct = ((sellC.close - buyC.close) / buyC.close) * 100;
    const ratioAfterFee = (sellC.close / buyC.close) * (1 - feeRate) * (1 - feeRate);
    const netReturnPct = (ratioAfterFee - 1) * 100;
    if (netReturnPct <= 0.01) continue;

    const profitPerBtcUsd = sellC.close * (1 - feeRate) - buyC.close / (1 - feeRate);
    totalProfitPerBtcUsd += profitPerBtcUsd;

    trades.push({
      id: `${dayKey}-multi-${t}-${buyIdx}-${sellIdx}`,
      dayKey,
      buyIndex: buyIdx,
      sellIndex: sellIdx,
      buyTime: buyC.time,
      sellTime: sellC.time,
      buyPrice: buyC.close,
      sellPrice: sellC.close,
      grossReturnPct,
      netReturnPct,
      profitPerBtcUsd,
    });
  }

  const compoundNetPct = (cash[n - 1] - 1) * 100;
  return {
    trades,
    compoundNetPct: Math.max(0, compoundNetPct),
    totalProfitPerBtcUsd: Math.max(0, totalProfitPerBtcUsd),
  };
}

export function computeDailyOptimalBreakdown(
  candles: Candle[],
  feePct = 0.1,
): DailyOptimalSummary[] {
  if (candles.length === 0) return [];
  const feeRate = Math.max(0, feePct) / 100;

  const grouped = new Map<string, number[]>();
  candles.forEach((c, idx) => {
    const dayKey = getBangkokDayKey(c.time);
    const arr = grouped.get(dayKey);
    if (arr) arr.push(idx);
    else grouped.set(dayKey, [idx]);
  });

  const summaries: DailyOptimalSummary[] = [];

  for (const [dayKey, indices] of grouped.entries()) {
    const first = candles[indices[0]];
    const last = candles[indices[indices.length - 1]];
    let dayHigh = -Infinity;
    let dayLow = Infinity;

    for (const idx of indices) {
      if (candles[idx].high > dayHigh) dayHigh = candles[idx].high;
      if (candles[idx].low < dayLow) dayLow = candles[idx].low;
    }

    const dayChangePct = ((last.close - first.open) / first.open) * 100;
    const singleBest = solveSingleBestForSlice(candles, indices, dayKey, feeRate);
    const multi = solveMultiOptimalForSlice(candles, indices, dayKey, feeRate);

    summaries.push({
      dayKey,
      displayDate: formatThaiDate(first.time),
      candleCount: indices.length,
      dayOpen: first.open,
      dayHigh,
      dayLow,
      dayClose: last.close,
      dayChangePct,
      singleBest,
      multiTrades: multi.trades,
      multiCompoundNetPct: multi.compoundNetPct,
      multiTotalProfitPerBtcUsd: multi.totalProfitPerBtcUsd,
    });
  }

  // Most recent day first
  return summaries.reverse();
}

export function detectSupportResistance(candles: Candle[]): SupportResistanceLevel[] {
  if (candles.length < 15) return [];

  const lastPrice = candles[candles.length - 1].close;
  const pivots: { price: number; type: 'support' | 'resistance' }[] = [];
  const window = 4;

  for (let i = window; i < candles.length - window; i++) {
    let isHigh = true;
    let isLow = true;
    for (let j = i - window; j <= i + window; j++) {
      if (j === i) continue;
      if (candles[j].high >= candles[i].high) isHigh = false;
      if (candles[j].low <= candles[i].low) isLow = false;
    }
    if (isHigh) pivots.push({ price: candles[i].high, type: 'resistance' });
    if (isLow) pivots.push({ price: candles[i].low, type: 'support' });
  }

  // Cluster nearby levels (within 0.55%)
  const clusters: { priceSum: number; count: number; type: 'support' | 'resistance' }[] = [];
  for (const p of pivots) {
    const match = clusters.find(
      (c) => Math.abs(c.priceSum / c.count - p.price) / p.price < 0.0055,
    );
    if (match) {
      match.priceSum += p.price;
      match.count += 1;
    } else {
      clusters.push({ priceSum: p.price, count: 1, type: p.type });
    }
  }

  return clusters
    .map((c) => {
      const avg = c.priceSum / c.count;
      return {
        price: Number(avg.toFixed(2)),
        type: avg >= lastPrice ? ('resistance' as const) : ('support' as const),
        strength: c.count,
      };
    })
    .sort((a, b) => b.strength - a.strength || Math.abs(a.price - lastPrice) - Math.abs(b.price - lastPrice))
    .slice(0, 6);
}

export function analyzeMarketSignal(
  candles: Candle[],
  indicators: IndicatorSeries,
): SignalAnalysis {
  const n = candles.length;
  const last = candles[n - 1];
  const prev = candles[Math.max(0, n - 2)];
  const currentPrice = last.close;

  const ema9 = indicators.ema9[n - 1];
  const ema21 = indicators.ema21[n - 1];
  const ema50 = indicators.ema50[n - 1];
  const rsi = indicators.rsi14[n - 1];
  const macdHist = indicators.macdHist[n - 1];
  const prevMacdHist = indicators.macdHist[Math.max(0, n - 2)];
  const bbUpper = indicators.bbUpper[n - 1];
  const bbLower = indicators.bbLower[n - 1];
  const bbMid = indicators.bbMiddle[n - 1];

  const srLevels = detectSupportResistance(candles);
  const supports = srLevels
    .filter((l) => l.type === 'support' && l.price < currentPrice)
    .sort((a, b) => b.price - a.price);
  const resistances = srLevels
    .filter((l) => l.type === 'resistance' && l.price > currentPrice)
    .sort((a, b) => a.price - b.price);

  let score = 0;
  const reasons: SignalAnalysis['reasons'] = [];

  // 1. EMA Alignment
  let emaAlignment: SignalAnalysis['emaAlignment'] = 'NEUTRAL';
  if (ema9 !== null && ema21 !== null) {
    if (ema9 > ema21 && (ema50 === null || ema21 > ema50)) {
      score += 2;
      emaAlignment = 'BULLISH';
      reasons.push({
        indicator: 'EMA 9 / 21 / 50',
        reading: `EMA9 > EMA21`,
        bias: 'bullish',
        summaryTh: 'เส้นค่าเฉลี่ยเรียงตัวขาขึ้น โมเมนตัมระยะสั้นแข็งแรง',
      });
    } else if (ema9 < ema21 && (ema50 === null || ema21 < ema50)) {
      score -= 2;
      emaAlignment = 'BEARISH';
      reasons.push({
        indicator: 'EMA 9 / 21 / 50',
        reading: `EMA9 < EMA21`,
        bias: 'bearish',
        summaryTh: 'เส้นค่าเฉลี่ยเรียงตัวขาลง แรงขายยังคุมตลาด',
      });
    } else {
      reasons.push({
        indicator: 'EMA 9 / 21 / 50',
        reading: `Sideway Cross`,
        bias: 'neutral',
        summaryTh: 'เส้นค่าเฉลี่ยตัดสลับกัน ตลาดกำลังสะสมพลัง',
      });
    }
  }

  // 2. RSI (14)
  if (rsi !== null) {
    if (rsi <= 35) {
      score += 2;
      reasons.push({
        indicator: 'RSI (14)',
        reading: rsi.toFixed(1),
        bias: 'bullish',
        summaryTh: 'โซนขายมากเกินไป (Oversold) มีโอกาสเด้งกลับขึ้นสูง',
      });
    } else if (rsi >= 68) {
      score -= 2;
      reasons.push({
        indicator: 'RSI (14)',
        reading: rsi.toFixed(1),
        bias: 'bearish',
        summaryTh: 'โซนซื้อมากเกินไป (Overbought) เสี่ยงย่อตัวทำกำไร',
      });
    } else if (rsi > 52) {
      score += 1;
      reasons.push({
        indicator: 'RSI (14)',
        reading: rsi.toFixed(1),
        bias: 'bullish',
        summaryTh: 'แรงซื้อเหนือระดับกลาง 50 หนุนแนวโน้มขาขึ้น',
      });
    } else {
      reasons.push({
        indicator: 'RSI (14)',
        reading: rsi.toFixed(1),
        bias: 'neutral',
        summaryTh: 'RSI อยู่ในโซนสมดุล รอสัญญาณเลือกทางที่ชัดเจน',
      });
    }
  }

  // 3. MACD Momentum
  if (macdHist !== null && prevMacdHist !== null) {
    const rising = macdHist > prevMacdHist;
    if (macdHist > 0 && rising) {
      score += 1.5;
      reasons.push({
        indicator: 'MACD (12,26,9)',
        reading: `+${macdHist.toFixed(1)}`,
        bias: 'bullish',
        summaryTh: 'MACD แดนบวกและขยายตัวต่อเนื่อง ยืนยันแรงส่งขาขึ้น',
      });
    } else if (macdHist < 0 && !rising) {
      score -= 1.5;
      reasons.push({
        indicator: 'MACD (12,26,9)',
        reading: macdHist.toFixed(1),
        bias: 'bearish',
        summaryTh: 'MACD แดนลบและอ่อนแรงลง ควรระวังแรงเทขายต่อเนื่อง',
      });
    } else {
      reasons.push({
        indicator: 'MACD (12,26,9)',
        reading: `${macdHist >= 0 ? '+' : ''}${macdHist.toFixed(1)}`,
        bias: rising ? 'bullish' : 'bearish',
        summaryTh: rising
          ? 'ฮิสโตแกรมเริ่มฟื้นตัว ส่งสัญญาณชะลอการลง'
          : 'ฮิสโตแกรมเริ่มชะลอตัว โมเมนตัมกำลังอ่อนลง',
      });
    }
  }

  // 4. Bollinger Bands
  if (bbUpper !== null && bbLower !== null && bbMid !== null) {
    if (currentPrice <= bbLower * 1.003) {
      score += 1.5;
      reasons.push({
        indicator: 'Bollinger (20,2)',
        reading: 'แตะขอบล่าง',
        bias: 'bullish',
        summaryTh: 'ราคาทดสอบกรอบล่าง Bollinger มีโอกาสรีบาวด์กลับหาค่ากลาง',
      });
    } else if (currentPrice >= bbUpper * 0.997) {
      score -= 1.5;
      reasons.push({
        indicator: 'Bollinger (20,2)',
        reading: 'แตะขอบบน',
        bias: 'bearish',
        summaryTh: 'ราคาชนกรอบบน Bollinger เหมาะแบ่งขายทำกำไรระยะสั้น',
      });
    } else {
      reasons.push({
        indicator: 'Bollinger (20,2)',
        reading: currentPrice >= bbMid ? 'เหนือค่ากลาง' : 'ใต้ค่ากลาง',
        bias: currentPrice >= bbMid ? 'bullish' : 'neutral',
        summaryTh: 'ราคาเคลื่อนไหวภายในกรอบความผันผวนปกติ',
      });
    }
  }

  // Compute ATR-like volatility from recent 14 candles for realistic SL/TP
  const recentSlice = candles.slice(-14);
  const avgRange =
    recentSlice.reduce((acc, c) => acc + (c.high - c.low), 0) / Math.max(1, recentSlice.length);

  let direction: SignalAnalysis['direction'] = 'HOLD';
  let actionLabelTh = 'รอดูจังหวะ (Wait / Hold)';
  if (score >= 2) {
    direction = 'BUY';
    actionLabelTh = 'สัญญาณเข้าซื้อ (Buy Setup)';
  } else if (score <= -2) {
    direction = 'SELL';
    actionLabelTh = 'สัญญาณขายทำกำไร (Sell / Short Setup)';
  }

  const absScore = Math.abs(score);
  const confidenceLabel =
    absScore >= 4 ? 'ความสอดคล้องสูง' : absScore >= 2 ? 'ความสอดคล้องปานกลาง' : 'ตลาดแกว่งออกข้าง';

  const trendLabelTh =
    emaAlignment === 'BULLISH'
      ? 'แนวโน้มขาขึ้น (Uptrend)'
      : emaAlignment === 'BEARISH'
        ? 'แนวโน้มขาลง (Downtrend)'
        : 'แนวโน้มไซด์เวย์ (Sideway)';

  const nearestSupport = supports[0]?.price ?? currentPrice - avgRange * 1.4;
  const nearestResistance = resistances[0]?.price ?? currentPrice + avgRange * 2.2;

  let suggestedEntry = currentPrice;
  let takeProfit = currentPrice + avgRange * 2.4;
  let stopLoss = currentPrice - avgRange * 1.2;

  if (direction === 'BUY') {
    suggestedEntry = Number(Math.min(currentPrice, Math.max(nearestSupport, currentPrice - avgRange * 0.35)).toFixed(2));
    stopLoss = Number(Math.min(suggestedEntry - avgRange * 1.15, nearestSupport * 0.996).toFixed(2));
    const risk = Math.max(avgRange * 0.8, suggestedEntry - stopLoss);
    takeProfit = Number(Math.max(nearestResistance, suggestedEntry + risk * 2.0).toFixed(2));
  } else if (direction === 'SELL') {
    suggestedEntry = Number(Math.max(currentPrice, Math.min(nearestResistance, currentPrice + avgRange * 0.35)).toFixed(2));
    stopLoss = Number(Math.max(suggestedEntry + avgRange * 1.15, nearestResistance * 1.004).toFixed(2));
    const risk = Math.max(avgRange * 0.8, stopLoss - suggestedEntry);
    takeProfit = Number(Math.min(nearestSupport, suggestedEntry - risk * 2.0).toFixed(2));
  } else {
    // Hold / wait for pullback to nearest support
    suggestedEntry = Number(Math.max(nearestSupport, prev.low).toFixed(2));
    stopLoss = Number((suggestedEntry - avgRange * 1.2).toFixed(2));
    takeProfit = Number(Math.max(nearestResistance, currentPrice + avgRange * 1.8).toFixed(2));
  }

  const riskDist = Math.abs(suggestedEntry - stopLoss);
  const rewardDist = Math.abs(takeProfit - suggestedEntry);
  const riskRewardRatio = riskDist > 0 ? Number((rewardDist / riskDist).toFixed(2)) : 1.5;

  return {
    direction,
    actionLabelTh,
    confidenceLabel,
    trendLabelTh,
    currentPrice,
    suggestedEntry,
    takeProfit,
    stopLoss,
    riskRewardRatio,
    rsiValue: rsi,
    macdHistValue: macdHist,
    emaAlignment,
    reasons,
    supports,
    resistances,
  };
}
