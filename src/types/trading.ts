export type Timeframe = '5m' | '15m' | '1h' | '4h' | '1d';

export type CurrencyMode = 'USD' | 'THB';

export interface Candle {
  time: number; // Unix timestamp in milliseconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface Ticker24h {
  price: number;
  priceChange: number;
  priceChangePercent: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  quoteVolume24h: number;
}

export interface MarketPayload {
  candles: Candle[];
  ticker: Ticker24h;
  usdThb: number;
  interval: Timeframe;
  source: string;
  isLive: boolean;
  fetchedAt: number;
}

export interface OptimalTradePair {
  id: string;
  dayKey: string;
  buyIndex: number;
  sellIndex: number;
  buyTime: number;
  sellTime: number;
  buyPrice: number;
  sellPrice: number;
  grossReturnPct: number;
  netReturnPct: number;
  profitPerBtcUsd: number;
}

export interface DailyOptimalSummary {
  dayKey: string; // YYYY-MM-DD in Asia/Bangkok
  displayDate: string;
  candleCount: number;
  dayOpen: number;
  dayHigh: number;
  dayLow: number;
  dayClose: number;
  dayChangePct: number;
  // Best 1 buy -> 1 sell pair in the day
  singleBest: OptimalTradePair | null;
  // Multi-swing optimal strategy (accounts for fee %)
  multiTrades: OptimalTradePair[];
  multiCompoundNetPct: number;
  multiTotalProfitPerBtcUsd: number;
}

export interface IndicatorSeries {
  ema9: (number | null)[];
  ema21: (number | null)[];
  ema50: (number | null)[];
  bbUpper: (number | null)[];
  bbMiddle: (number | null)[];
  bbLower: (number | null)[];
  rsi14: (number | null)[];
  macdLine: (number | null)[];
  macdSignal: (number | null)[];
  macdHist: (number | null)[];
}

export interface SupportResistanceLevel {
  price: number;
  type: 'support' | 'resistance';
  strength: number;
}

export type SignalDirection = 'BUY' | 'SELL' | 'HOLD';

export interface SignalAnalysis {
  direction: SignalDirection;
  actionLabelTh: string;
  confidenceLabel: string;
  trendLabelTh: string;
  currentPrice: number;
  suggestedEntry: number;
  takeProfit: number;
  stopLoss: number;
  riskRewardRatio: number;
  rsiValue: number | null;
  macdHistValue: number | null;
  emaAlignment: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  reasons: {
    indicator: string;
    reading: string;
    bias: 'bullish' | 'bearish' | 'neutral';
    summaryTh: string;
  }[];
  supports: SupportResistanceLevel[];
  resistances: SupportResistanceLevel[];
}

export interface PaperOrder {
  id: string;
  side: 'BUY' | 'SELL';
  type: 'MARKET' | 'LIMIT';
  amountBtc: number;
  priceUsd: number;
  totalUsd: number;
  feeUsd: number;
  status: 'FILLED' | 'OPEN' | 'CANCELLED';
  takeProfitUsd?: number;
  stopLossUsd?: number;
  createdAt: number;
  filledAt?: number;
  realizedPnlUsd?: number;
  note?: string;
}

export interface PaperPortfolio {
  initialUsd: number;
  usdtBalance: number;
  btcBalance: number;
  avgEntryUsd: number;
  realizedPnlUsd: number;
  orders: PaperOrder[];
}
