import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Moon, RefreshCw, Sun } from 'lucide-react';
import { BitcoinChart, type OptimalStrategyMode } from './components/BitcoinChart';
import { DailyOptimalTable } from './components/DailyOptimalTable';
import { PortfolioLedger } from './components/PortfolioLedger';
import { TradePanel } from './components/TradePanel';
import type {
  CurrencyMode,
  MarketPayload,
  PaperOrder,
  PaperPortfolio,
  Timeframe,
} from './types/trading';
import {
  analyzeMarketSignal,
  calculateIndicators,
  computeDailyOptimalBreakdown,
} from './utils/btcAnalysis';
import {
  formatCompactVolume,
  formatMoney,
  formatPct,
  formatThaiTime,
} from './utils/formatters';

const PORTFOLIO_STORAGE_KEY = 'btc_pulse_desk_portfolio_v1';

const DEFAULT_PORTFOLIO: PaperPortfolio = {
  initialUsd: 10000,
  usdtBalance: 10000,
  btcBalance: 0,
  avgEntryUsd: 0,
  realizedPnlUsd: 0,
  orders: [],
};

function loadPortfolio(): PaperPortfolio {
  try {
    const raw = localStorage.getItem(PORTFOLIO_STORAGE_KEY);
    if (!raw) return DEFAULT_PORTFOLIO;
    const parsed = JSON.parse(raw) as PaperPortfolio;
    if (typeof parsed.usdtBalance === 'number' && Array.isArray(parsed.orders)) {
      return parsed;
    }
  } catch {
    // Fallback to default
  }
  return DEFAULT_PORTFOLIO;
}

export default function App() {
  const [isDark, setIsDark] = useState<boolean>(true);
  const [timeframe, setTimeframe] = useState<Timeframe>('15m');
  const [currency, setCurrency] = useState<CurrencyMode>('USD');
  const [feePct, setFeePct] = useState<number>(0.1);
  const [strategyMode, setStrategyMode] = useState<OptimalStrategyMode>('multi');
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const [externalLimitPrice, setExternalLimitPrice] = useState<number | null>(null);

  const [market, setMarket] = useState<MarketPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [portfolio, setPortfolio] = useState<PaperPortfolio>(() => loadPortfolio());

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      document.body.className = 'bg-[#0B0F17] text-slate-100 antialiased selection:bg-amber-500/20 selection:text-amber-200';
    } else {
      root.classList.remove('dark');
      document.body.className = 'bg-[#F8FAFC] text-slate-900 antialiased selection:bg-amber-500/20 selection:text-amber-900';
    }
  }, [isDark]);

  // Persist paper portfolio
  useEffect(() => {
    try {
      localStorage.setItem(PORTFOLIO_STORAGE_KEY, JSON.stringify(portfolio));
    } catch {
      // Ignore storage quota errors
    }
  }, [portfolio]);

  const fetchMarket = useCallback(async (tf: Timeframe, silent = false) => {
    if (!silent) setLoading(true);
    else setIsRefreshing(true);
    setErrorMsg(null);

    const limit = tf === '1d' ? 120 : tf === '4h' ? 200 : 240;
    try {
      const res = await fetch(`/api/btc/market?interval=${tf}&limit=${limit}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as MarketPayload;
      setMarket(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถดึงข้อมูลราคา Bitcoin ได้');
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchMarket(timeframe, false);
    const id = setInterval(() => {
      fetchMarket(timeframe, true);
    }, 15_000);
    return () => clearInterval(id);
  }, [timeframe, fetchMarket]);

  // Auto-trigger OPEN Limit orders when live spot price crosses target
  useEffect(() => {
    if (!market) return;
    const livePrice = market.ticker.price;

    setPortfolio((prev) => {
      const hasTriggerable = prev.orders.some(
        (o) =>
          o.status === 'OPEN' &&
          ((o.side === 'BUY' && livePrice <= o.priceUsd) ||
            (o.side === 'SELL' && livePrice >= o.priceUsd)),
      );
      if (!hasTriggerable) return prev;

      let usdt = prev.usdtBalance;
      let btc = prev.btcBalance;
      let avgEntry = prev.avgEntryUsd;
      let realizedPnl = prev.realizedPnlUsd;
      const feeRate = feePct / 100;

      const updatedOrders: PaperOrder[] = prev.orders.map((ord) => {
        if (ord.status !== 'OPEN') return ord;

        if (ord.side === 'BUY' && livePrice <= ord.priceUsd) {
          const execPrice = livePrice;
          const cost = ord.amountBtc * execPrice;
          const fee = cost * feeRate;
          if (usdt >= cost + fee) {
            const newTotalCost = btc * avgEntry + cost + fee;
            btc += ord.amountBtc;
            usdt -= cost + fee;
            avgEntry = btc > 0 ? newTotalCost / btc : 0;
            return {
              ...ord,
              status: 'FILLED',
              priceUsd: execPrice,
              totalUsd: cost,
              feeUsd: fee,
              filledAt: Date.now(),
              note: 'จับคู่ Limit อัตโนมัติ',
            };
          }
        }

        if (ord.side === 'SELL' && livePrice >= ord.priceUsd) {
          const execPrice = livePrice;
          const sellBtc = Math.min(btc, ord.amountBtc);
          if (sellBtc > 0) {
            const gross = sellBtc * execPrice;
            const fee = gross * feeRate;
            const net = gross - fee;
            const costBasis = sellBtc * avgEntry;
            const pnl = net - costBasis;
            btc -= sellBtc;
            usdt += net;
            realizedPnl += pnl;
            if (btc <= 1e-8) {
              btc = 0;
              avgEntry = 0;
            }
            return {
              ...ord,
              status: 'FILLED',
              amountBtc: sellBtc,
              priceUsd: execPrice,
              totalUsd: gross,
              feeUsd: fee,
              realizedPnlUsd: pnl,
              filledAt: Date.now(),
              note: 'จับคู่ Limit อัตโนมัติ',
            };
          }
        }

        return ord;
      });

      return {
        ...prev,
        usdtBalance: usdt,
        btcBalance: btc,
        avgEntryUsd: avgEntry,
        realizedPnlUsd: realizedPnl,
        orders: updatedOrders,
      };
    });
  }, [market, feePct]);

  const indicators = useMemo(
    () => (market ? calculateIndicators(market.candles) : null),
    [market],
  );

  const signal = useMemo(
    () => (market && indicators ? analyzeMarketSignal(market.candles, indicators) : null),
    [market, indicators],
  );

  const dailySummaries = useMemo(
    () => (market ? computeDailyOptimalBreakdown(market.candles, feePct) : []),
    [market, feePct],
  );

  const todaySummary = dailySummaries[0] ?? null;

  const handleExecuteOrder = useCallback(
    (params: {
      side: 'BUY' | 'SELL';
      type: 'MARKET' | 'LIMIT';
      priceUsd: number;
      amountBtc: number;
      takeProfitUsd?: number;
      stopLossUsd?: number;
    }): { ok: boolean; message: string } => {
      if (!Number.isFinite(params.amountBtc) || params.amountBtc <= 0) {
        return { ok: false, message: 'กรุณาระบุจำนวนเงินหรือ BTC ที่ต้องการเทรด' };
      }

      const feeRate = feePct / 100;
      const totalUsd = params.amountBtc * params.priceUsd;
      const feeUsd = totalUsd * feeRate;

      if (params.type === 'LIMIT') {
        if (params.side === 'BUY' && totalUsd + feeUsd > portfolio.usdtBalance) {
          return { ok: false, message: 'ยอดเงินสด USD ในพอร์ตไม่เพียงพอ' };
        }
        if (params.side === 'SELL' && params.amountBtc > portfolio.btcBalance + 1e-8) {
          return { ok: false, message: 'จำนวน BTC ในพอร์ตไม่เพียงพอสำหรับขาย' };
        }

        const newOrder: PaperOrder = {
          id: `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          side: params.side,
          type: 'LIMIT',
          amountBtc: params.amountBtc,
          priceUsd: params.priceUsd,
          totalUsd,
          feeUsd,
          status: 'OPEN',
          takeProfitUsd: params.takeProfitUsd,
          stopLossUsd: params.stopLossUsd,
          createdAt: Date.now(),
        };

        setPortfolio((prev) => ({
          ...prev,
          orders: [newOrder, ...prev.orders],
        }));

        return {
          ok: true,
          message: `ตั้งคำสั่ง Limit ${params.side === 'BUY' ? 'ซื้อ' : 'ขาย'} ที่ราคา $${params.priceUsd.toLocaleString()} เรียบร้อยแล้ว`,
        };
      }

      // MARKET EXECUTION
      if (params.side === 'BUY') {
        if (totalUsd + feeUsd > portfolio.usdtBalance) {
          return { ok: false, message: 'ยอดเงินสด USD ในพอร์ตไม่เพียงพอ (รวมค่าธรรมเนียมแล้ว)' };
        }
        setPortfolio((prev) => {
          const prevCost = prev.btcBalance * prev.avgEntryUsd;
          const newBtc = prev.btcBalance + params.amountBtc;
          const newAvg = newBtc > 0 ? (prevCost + totalUsd + feeUsd) / newBtc : 0;
          const filled: PaperOrder = {
            id: `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            side: 'BUY',
            type: 'MARKET',
            amountBtc: params.amountBtc,
            priceUsd: params.priceUsd,
            totalUsd,
            feeUsd,
            status: 'FILLED',
            takeProfitUsd: params.takeProfitUsd,
            stopLossUsd: params.stopLossUsd,
            createdAt: Date.now(),
            filledAt: Date.now(),
          };
          return {
            ...prev,
            usdtBalance: prev.usdtBalance - (totalUsd + feeUsd),
            btcBalance: newBtc,
            avgEntryUsd: newAvg,
            orders: [filled, ...prev.orders],
          };
        });
        return { ok: true, message: `ซื้อ ${params.amountBtc.toFixed(6)} BTC สำเร็จ` };
      } else {
        if (params.amountBtc > portfolio.btcBalance + 1e-8) {
          return { ok: false, message: 'จำนวน BTC ในพอร์ตไม่เพียงพอ' };
        }
        setPortfolio((prev) => {
          const sellBtc = Math.min(prev.btcBalance, params.amountBtc);
          const gross = sellBtc * params.priceUsd;
          const actualFee = gross * feeRate;
          const netProceeds = gross - actualFee;
          const costBasis = sellBtc * prev.avgEntryUsd;
          const pnl = netProceeds - costBasis;
          const remainBtc = prev.btcBalance - sellBtc;
          const filled: PaperOrder = {
            id: `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            side: 'SELL',
            type: 'MARKET',
            amountBtc: sellBtc,
            priceUsd: params.priceUsd,
            totalUsd: gross,
            feeUsd: actualFee,
            status: 'FILLED',
            realizedPnlUsd: pnl,
            createdAt: Date.now(),
            filledAt: Date.now(),
          };
          return {
            ...prev,
            usdtBalance: prev.usdtBalance + netProceeds,
            btcBalance: remainBtc <= 1e-8 ? 0 : remainBtc,
            avgEntryUsd: remainBtc <= 1e-8 ? 0 : prev.avgEntryUsd,
            realizedPnlUsd: prev.realizedPnlUsd + pnl,
            orders: [filled, ...prev.orders],
          };
        });
        return { ok: true, message: `ขาย ${params.amountBtc.toFixed(6)} BTC สำเร็จ` };
      }
    },
    [feePct, portfolio.btcBalance, portfolio.usdtBalance],
  );

  const handleCancelOrder = useCallback((orderId: string) => {
    setPortfolio((prev) => ({
      ...prev,
      orders: prev.orders.map((o) => (o.id === orderId ? { ...o, status: 'CANCELLED' } : o)),
    }));
  }, []);

  const handleResetPortfolio = useCallback(() => {
    setPortfolio(DEFAULT_PORTFOLIO);
  }, []);

  const handleExportCsv = () => {
    if (dailySummaries.length === 0) return;
    const headers = [
      'Date',
      'Day_Low_USD',
      'Day_High_USD',
      'Single_Best_Buy_USD',
      'Single_Best_Buy_Time',
      'Single_Best_Sell_USD',
      'Single_Best_Sell_Time',
      'Single_Best_Net_Pct',
      'Multi_Swing_Trades',
      'Multi_Swing_Net_Pct',
      'Multi_Swing_Profit_Per_BTC_USD',
    ];
    const rows = dailySummaries.map((d) => [
      d.dayKey,
      d.dayLow.toFixed(2),
      d.dayHigh.toFixed(2),
      d.singleBest ? d.singleBest.buyPrice.toFixed(2) : '',
      d.singleBest ? formatThaiTime(d.singleBest.buyTime) : '',
      d.singleBest ? d.singleBest.sellPrice.toFixed(2) : '',
      d.singleBest ? formatThaiTime(d.singleBest.sellTime) : '',
      d.singleBest ? d.singleBest.netReturnPct.toFixed(2) : '0.00',
      String(d.multiTrades.length),
      d.multiCompoundNetPct.toFixed(2),
      d.multiTotalProfitPerBtcUsd.toFixed(2),
    ]);

    const csv = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `btc-daily-optimal-profit-${timeframe}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Bar Contract: 3 exact zones (Brand Wordmark — 4 Nav Links — 1 Primary Action) */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800/90 bg-white/95 dark:bg-[#0B0F17]/95 backdrop-blur">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <a
            href="#overview"
            className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            BTC Pulse Desk
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-400">
            <a href="#overview" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              ภาพรวมตลาด
            </a>
            <a href="#chart-analysis" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              วิเคราะห์กราฟ
            </a>
            <a href="#daily-optimal" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              กำไรสูงสุดรายวัน
            </a>
            <a href="#portfolio-ledger" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              พอร์ตจำลอง
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={dailySummaries.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>ส่งออก CSV</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main id="overview" className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5 space-y-5">
        {/* Workspace Toolbar (Controls live outside Top Bar per layout contract) */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-slate-900 dark:text-slate-100">BTC / USDT</span>
            <span aria-hidden="true">·</span>
            <span>{market ? market.source : 'กำลังเชื่อมต่อตลาด...'}</span>
            {market && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  อัปเดตล่าสุด {formatThaiTime(market.fetchedAt)} น.
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  1 USD = {market.usdThb.toFixed(2)} THB
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Currency Switcher */}
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setCurrency('USD')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  currency === 'USD'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                USD ($)
              </button>
              <button
                type="button"
                onClick={() => setCurrency('THB')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  currency === 'THB'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                THB (฿)
              </button>
            </div>

            {/* Fee Selector */}
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg px-2.5 py-1.5">
              <span>ค่าธรรมเนียม:</span>
              <select
                value={feePct}
                onChange={(e) => setFeePct(Number(e.target.value))}
                className="bg-transparent font-mono tabular-nums font-medium focus:outline-none cursor-pointer"
              >
                <option value={0} className="bg-white dark:bg-slate-900">0.00%</option>
                <option value={0.1} className="bg-white dark:bg-slate-900">0.10%</option>
                <option value={0.25} className="bg-white dark:bg-slate-900">0.25%</option>
              </select>
            </label>

            <button
              type="button"
              onClick={() => fetchMarket(timeframe, true)}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>รีเฟรช</span>
            </button>

            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              aria-label="สลับโหมดสี"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Loading / Error State */}
        {loading && !market ? (
          <div className="space-y-4">
            <div className="h-20 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] animate-pulse" />
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-8 h-[560px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] animate-pulse" />
              <div className="lg:col-span-4 h-[560px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] animate-pulse" />
            </div>
          </div>
        ) : errorMsg && !market ? (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-6 text-center">
            <p className="text-sm font-medium text-rose-600 dark:text-rose-400">
              เกิดข้อผิดพลาดในการโหลดข้อมูลตลาด: {errorMsg}
            </p>
            <button
              type="button"
              onClick={() => fetchMarket(timeframe, false)}
              className="mt-3 px-4 py-2 text-xs font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-500 cursor-pointer"
            >
              ลองเชื่อมต่ออีกครั้ง
            </button>
          </div>
        ) : market && indicators && signal ? (
          <>
            {/* Compact 5-Metric Strip */}
            <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800/90 rounded-xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#111827]">
              <div className="p-4">
                <span className="text-xs text-slate-500 dark:text-slate-400 block">ราคา Bitcoin ปัจจุบัน</span>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                  {formatMoney(market.ticker.price, currency, market.usdThb)}
                </div>
                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                  {currency === 'USD'
                    ? `≈ ${formatMoney(market.ticker.price, 'THB', market.usdThb, 0)}`
                    : `≈ ${formatMoney(market.ticker.price, 'USD', market.usdThb)}`}
                </span>
              </div>

              <div className="p-4">
                <span className="text-xs text-slate-500 dark:text-slate-400 block">เปลี่ยนแปลง 24 ชั่วโมง</span>
                <div
                  className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${
                    market.ticker.priceChangePercent >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {formatPct(market.ticker.priceChangePercent)}
                </div>
                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                  {market.ticker.priceChange >= 0 ? 'ขึ้น ' : 'ลง '}
                  {formatMoney(Math.abs(market.ticker.priceChange), currency, market.usdThb, 0)}
                </span>
              </div>

              <div className="p-4">
                <span className="text-xs text-slate-500 dark:text-slate-400 block">กรอบราคา 24 ชม. (ต่ำ - สูง)</span>
                <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
                  {formatMoney(market.ticker.low24h, currency, market.usdThb, 0)}
                </div>
                <div className="text-sm font-semibold font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  {formatMoney(market.ticker.high24h, currency, market.usdThb, 0)}
                </div>
              </div>

              <div className="p-4">
                <span className="text-xs text-slate-500 dark:text-slate-400 block">
                  โอกาสทำกำไรสูงสุดวันนี้ ({strategyMode === 'multi' ? 'ทุกรอบ' : '1 รอบ'})
                </span>
                <div className="text-xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
                  {todaySummary
                    ? formatPct(
                        strategyMode === 'multi'
                          ? todaySummary.multiCompoundNetPct
                          : todaySummary.singleBest?.netReturnPct ?? 0,
                      )
                    : '0.00%'}
                </div>
                <span className="text-[11px] text-slate-400">
                  {todaySummary
                    ? strategyMode === 'multi'
                      ? `${todaySummary.multiTrades.length} รอบจับจังหวะ`
                      : todaySummary.singleBest
                        ? `ซื้อ ${formatThaiTime(todaySummary.singleBest.buyTime)} → ขาย ${formatThaiTime(todaySummary.singleBest.sellTime)}`
                        : 'รอจังหวะขึ้นรอบใหม่'
                    : '—'}
                </span>
              </div>

              <div className="p-4 col-span-2 sm:col-span-1">
                <span className="text-xs text-slate-500 dark:text-slate-400 block">มูลค่าซื้อขาย 24 ชม.</span>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                  ${formatCompactVolume(market.ticker.quoteVolume24h)}
                </div>
                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                  {formatCompactVolume(market.ticker.volume24h)} BTC
                </span>
              </div>
            </section>

            {/* Primary 2-Column Workspace: Chart (8 cols) + Trade Terminal (4 cols) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-8">
                <BitcoinChart
                  candles={market.candles}
                  indicators={indicators}
                  dailySummaries={dailySummaries}
                  supports={signal.supports}
                  resistances={signal.resistances}
                  timeframe={timeframe}
                  onTimeframeChange={setTimeframe}
                  currency={currency}
                  usdThb={market.usdThb}
                  selectedDayKey={selectedDayKey}
                  onClearSelectedDay={() => setSelectedDayKey(null)}
                  strategyMode={strategyMode}
                  onStrategyModeChange={setStrategyMode}
                  isDark={isDark}
                  onQuickPriceClick={(p) => setExternalLimitPrice(p)}
                />
              </div>

              <div className="lg:col-span-4">
                <TradePanel
                  currentPrice={market.ticker.price}
                  signal={signal}
                  portfolio={portfolio}
                  currency={currency}
                  usdThb={market.usdThb}
                  feePct={feePct}
                  externalLimitPrice={externalLimitPrice}
                  onExecuteOrder={handleExecuteOrder}
                  onCancelOrder={handleCancelOrder}
                />
              </div>
            </div>

            {/* Daily Optimal Buy & Sell Profit Matrix */}
            <DailyOptimalTable
              summaries={dailySummaries}
              currency={currency}
              usdThb={market.usdThb}
              feePct={feePct}
              selectedDayKey={selectedDayKey}
              onSelectDay={(dayKey) =>
                setSelectedDayKey((prev) => (prev === dayKey ? null : dayKey))
              }
            />

            {/* Technical Breakdown & Paper Portfolio Ledger */}
            <PortfolioLedger
              signal={signal}
              portfolio={portfolio}
              currentPrice={market.ticker.price}
              currency={currency}
              usdThb={market.usdThb}
              onResetPortfolio={handleResetPortfolio}
            />
          </>
        ) : null}
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800/80 py-4 mt-6">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>BTC Pulse Desk · วิเคราะห์กราฟและจุดทำกำไร Bitcoin รายวัน</span>
          <span>หมายเหตุ: การวิเคราะห์ทางเทคนิคและพอร์ตจำลองมีไว้เพื่อศึกษาข้อมูลเท่านั้น ไม่ใช่คำแนะนำการลงทุน</span>
        </div>
      </footer>
    </div>
  );
}
