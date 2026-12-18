import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json());

interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface Ticker24h {
  price: number;
  priceChange: number;
  priceChangePercent: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  quoteVolume24h: number;
}

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const VALID_INTERVALS = new Set(['5m', '15m', '1h', '4h', '1d']);
const marketCache = new Map<string, CacheEntry<unknown>>();
let usdThbCache: CacheEntry<number> | null = null;

async function fetchWithTimeout(url: string, timeoutMs = 4500): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'BTCPulseDesk/1.0',
        Accept: 'application/json',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function getUsdThbRate(): Promise<number> {
  if (usdThbCache && Date.now() < usdThbCache.expiresAt) {
    return usdThbCache.data;
  }
  try {
    const res = await fetchWithTimeout('https://open.er-api.com/v6/latest/USD', 3500);
    if (res.ok) {
      const json = (await res.json()) as { rates?: { THB?: number } };
      const rate = json?.rates?.THB;
      if (typeof rate === 'number' && rate > 20 && rate < 60) {
        usdThbCache = { data: rate, expiresAt: Date.now() + 10 * 60 * 1000 };
        return rate;
      }
    }
  } catch {
    // Fallback below
  }
  return usdThbCache?.data ?? 34.15;
}

async function fetchFromBinance(
  baseUrl: string,
  interval: string,
  limit: number,
): Promise<{ candles: Candle[]; ticker: Ticker24h; source: string } | null> {
  try {
    const [klineRes, tickerRes] = await Promise.all([
      fetchWithTimeout(`${baseUrl}/api/v3/klines?symbol=BTCUSDT&interval=${interval}&limit=${limit}`),
      fetchWithTimeout(`${baseUrl}/api/v3/ticker/24hr?symbol=BTCUSDT`),
    ]);

    if (!klineRes.ok || !tickerRes.ok) return null;
    const rawKlines = (await klineRes.json()) as unknown[][];
    const rawTicker = (await tickerRes.json()) as Record<string, string>;

    if (!Array.isArray(rawKlines) || rawKlines.length === 0) return null;

    const candles: Candle[] = rawKlines.map((k) => ({
      time: Number(k[0]),
      open: parseFloat(String(k[1])),
      high: parseFloat(String(k[2])),
      low: parseFloat(String(k[3])),
      close: parseFloat(String(k[4])),
      volume: parseFloat(String(k[5])),
    }));

    const ticker: Ticker24h = {
      price: parseFloat(rawTicker.lastPrice || String(candles[candles.length - 1].close)),
      priceChange: parseFloat(rawTicker.priceChange || '0'),
      priceChangePercent: parseFloat(rawTicker.priceChangePercent || '0'),
      high24h: parseFloat(rawTicker.highPrice || String(candles[candles.length - 1].high)),
      low24h: parseFloat(rawTicker.lowPrice || String(candles[candles.length - 1].low)),
      volume24h: parseFloat(rawTicker.volume || '0'),
      quoteVolume24h: parseFloat(rawTicker.quoteVolume || '0'),
    };

    const source = baseUrl.includes('vision') ? 'Binance Data Vision Live' : 'Binance Spot Live';
    return { candles, ticker, source };
  } catch {
    return null;
  }
}

const KRAKEN_INTERVAL_MAP: Record<string, number> = {
  '5m': 5,
  '15m': 15,
  '1h': 60,
  '4h': 240,
  '1d': 1440,
};

async function fetchFromKraken(
  interval: string,
  limit: number,
): Promise<{ candles: Candle[]; ticker: Ticker24h; source: string } | null> {
  try {
    const krakenInterval = KRAKEN_INTERVAL_MAP[interval] ?? 60;
    const [ohlcRes, tickerRes] = await Promise.all([
      fetchWithTimeout(`https://api.kraken.com/0/public/OHLC?pair=XBTUSD&interval=${krakenInterval}`),
      fetchWithTimeout('https://api.kraken.com/0/public/Ticker?pair=XBTUSD'),
    ]);

    if (!ohlcRes.ok || !tickerRes.ok) return null;
    const ohlcJson = (await ohlcRes.json()) as { result?: Record<string, unknown[][]> };
    const tickerJson = (await tickerRes.json()) as { result?: Record<string, Record<string, string[] | string>> };

    const pairKey = Object.keys(ohlcJson?.result ?? {}).find((k) => k !== 'last');
    if (!pairKey || !ohlcJson.result) return null;

    const rawRows = ohlcJson.result[pairKey];
    if (!Array.isArray(rawRows) || rawRows.length === 0) return null;

    const sliced = rawRows.slice(-limit);
    const candles: Candle[] = sliced.map((row) => ({
      time: Number(row[0]) * 1000,
      open: parseFloat(String(row[1])),
      high: parseFloat(String(row[2])),
      low: parseFloat(String(row[3])),
      close: parseFloat(String(row[4])),
      volume: parseFloat(String(row[6])),
    }));

    const tKey = Object.keys(tickerJson?.result ?? {})[0];
    const tData = tKey && tickerJson.result ? tickerJson.result[tKey] : null;
    const lastCandle = candles[candles.length - 1];
    const lastPrice = tData && Array.isArray(tData.c) ? parseFloat(tData.c[0]) : lastCandle.close;
    const open24h = tData && typeof tData.o === 'string' ? parseFloat(tData.o) : candles[0].open;
    const high24h = tData && Array.isArray(tData.h) ? parseFloat(tData.h[1]) : Math.max(...candles.slice(-24).map((c) => c.high));
    const low24h = tData && Array.isArray(tData.l) ? parseFloat(tData.l[1]) : Math.min(...candles.slice(-24).map((c) => c.low));
    const vol24h = tData && Array.isArray(tData.v) ? parseFloat(tData.v[1]) : 0;

    const priceChange = lastPrice - open24h;
    const priceChangePercent = open24h > 0 ? (priceChange / open24h) * 100 : 0;

    return {
      candles,
      ticker: {
        price: lastPrice,
        priceChange,
        priceChangePercent,
        high24h,
        low24h,
        volume24h: vol24h,
        quoteVolume24h: vol24h * lastPrice,
      },
      source: 'Kraken Spot Live',
    };
  } catch {
    return null;
  }
}

const INTERVAL_MS: Record<string, number> = {
  '5m': 5 * 60 * 1000,
  '15m': 15 * 60 * 1000,
  '1h': 60 * 60 * 1000,
  '4h': 4 * 60 * 60 * 1000,
  '1d': 24 * 60 * 60 * 1000,
};

// Deterministic fallback generator if upstream crypto APIs are blocked in sandbox
function generateFallbackMarket(interval: string, limit: number): { candles: Candle[]; ticker: Ticker24h; source: string } {
  const stepMs = INTERVAL_MS[interval] ?? 60 * 60 * 1000;
  const nowAligned = Math.floor(Date.now() / stepMs) * stepMs;
  const candles: Candle[] = [];

  let price = 94200;
  let seed = 42197;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let i = limit - 1; i >= 0; i--) {
    const time = nowAligned - i * stepMs;
    const cycle = Math.sin(i * 0.14) * 420 + Math.cos(i * 0.05) * 680;
    const drift = (nextRand() - 0.495) * (interval === '1d' ? 1850 : interval === '4h' ? 880 : 390);
    const open = price;
    const close = Math.max(55000, open + drift + cycle * 0.05);
    const spread = Math.abs(close - open) + (120 + nextRand() * 340);
    const high = Math.max(open, close) + spread * (0.35 + nextRand() * 0.45);
    const low = Math.min(open, close) - spread * (0.35 + nextRand() * 0.45);
    const volume = 320 + nextRand() * 1450;

    candles.push({
      time,
      open: Number(open.toFixed(2)),
      high: Number(high.toFixed(2)),
      low: Number(low.toFixed(2)),
      close: Number(close.toFixed(2)),
      volume: Number(volume.toFixed(2)),
    });
    price = close;
  }

  const last = candles[candles.length - 1];
  const refIdx = Math.max(0, candles.length - 25);
  const open24h = candles[refIdx].open;
  const recent = candles.slice(refIdx);
  const high24h = Math.max(...recent.map((c) => c.high));
  const low24h = Math.min(...recent.map((c) => c.low));
  const vol24h = recent.reduce((acc, c) => acc + c.volume, 0);

  return {
    candles,
    ticker: {
      price: last.close,
      priceChange: Number((last.close - open24h).toFixed(2)),
      priceChangePercent: Number((((last.close - open24h) / open24h) * 100).toFixed(2)),
      high24h,
      low24h,
      volume24h: Number(vol24h.toFixed(2)),
      quoteVolume24h: Number((vol24h * last.close).toFixed(2)),
    },
    source: 'ข้อมูลตลาดจำลอง (ออฟไลน์)',
  };
}

app.get('/api/btc/market', async (req, res) => {
  const intervalParam = String(req.query.interval || '15m');
  const interval = VALID_INTERVALS.has(intervalParam) ? intervalParam : '15m';
  const limitRaw = Number(req.query.limit || 220);
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.round(limitRaw), 60), 500) : 220;

  const cacheKey = `${interval}:${limit}`;
  const cached = marketCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    res.json(cached.data);
    return;
  }

  const [usdThb, binanceGlobal, binanceVision] = await Promise.all([
    getUsdThbRate(),
    fetchFromBinance('https://api.binance.com', interval, limit),
    fetchFromBinance('https://data-api.binance.vision', interval, limit),
  ]);

  let result = binanceGlobal ?? binanceVision;
  let isLive = Boolean(result);

  if (!result) {
    result = await fetchFromKraken(interval, limit);
    isLive = Boolean(result);
  }

  if (!result) {
    result = generateFallbackMarket(interval, limit);
    isLive = false;
  }

  const payload = {
    candles: result.candles,
    ticker: result.ticker,
    usdThb,
    interval,
    source: result.source,
    isLive,
    fetchedAt: Date.now(),
  };

  const ttlMs = interval === '5m' || interval === '15m' ? 10_000 : 25_000;
  marketCache.set(cacheKey, { data: payload, expiresAt: Date.now() + ttlMs });

  res.json(payload);
});

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BTC Pulse Desk server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
