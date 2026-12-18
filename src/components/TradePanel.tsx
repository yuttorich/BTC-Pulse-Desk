import React, { useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Trash2 } from 'lucide-react';
import type {
  CurrencyMode,
  PaperPortfolio,
  SignalAnalysis,
} from '../types/trading';
import { formatBtc, formatMoney, formatSignedMoney, formatThaiTime } from '../utils/formatters';

interface TradePanelProps {
  currentPrice: number;
  signal: SignalAnalysis;
  portfolio: PaperPortfolio;
  currency: CurrencyMode;
  usdThb: number;
  feePct: number;
  externalLimitPrice: number | null;
  onExecuteOrder: (params: {
    side: 'BUY' | 'SELL';
    type: 'MARKET' | 'LIMIT';
    priceUsd: number;
    amountBtc: number;
    takeProfitUsd?: number;
    stopLossUsd?: number;
  }) => { ok: boolean; message: string };
  onCancelOrder: (orderId: string) => void;
}

export const TradePanel: React.FC<TradePanelProps> = ({
  currentPrice,
  signal,
  portfolio,
  currency,
  usdThb,
  feePct,
  externalLimitPrice,
  onExecuteOrder,
  onCancelOrder,
}) => {
  const [side, setSide] = useState<'BUY' | 'SELL'>('BUY');
  const [orderType, setOrderType] = useState<'MARKET' | 'LIMIT'>('MARKET');
  const [limitPriceUsd, setLimitPriceUsd] = useState<string>(currentPrice.toFixed(2));
  const [usdInput, setUsdInput] = useState<string>('1000');
  const [tpInput, setTpInput] = useState<string>('');
  const [slInput, setSlInput] = useState<string>('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (orderType === 'MARKET') {
      setLimitPriceUsd(currentPrice.toFixed(2));
    }
  }, [currentPrice, orderType]);

  useEffect(() => {
    if (externalLimitPrice !== null) {
      setOrderType('LIMIT');
      setLimitPriceUsd(externalLimitPrice.toFixed(2));
    }
  }, [externalLimitPrice]);

  const effectivePrice = orderType === 'MARKET' ? currentPrice : Math.max(1, parseFloat(limitPriceUsd) || currentPrice);
  const parsedUsd = Math.max(0, parseFloat(usdInput) || 0);
  const amountBtc = effectivePrice > 0 ? parsedUsd / effectivePrice : 0;
  const feeUsd = parsedUsd * (feePct / 100);

  const equityUsd = portfolio.usdtBalance + portfolio.btcBalance * currentPrice;
  const unrealizedPnlUsd =
    portfolio.btcBalance > 0 && portfolio.avgEntryUsd > 0
      ? (currentPrice - portfolio.avgEntryUsd) * portfolio.btcBalance
      : 0;

  const openOrders = portfolio.orders.filter((o) => o.status === 'OPEN');

  const handlePercentClick = (pct: number) => {
    if (side === 'BUY') {
      const alloc = portfolio.usdtBalance * pct * (1 - feePct / 100);
      setUsdInput(Math.max(0, alloc).toFixed(2));
    } else {
      const btcSell = portfolio.btcBalance * pct;
      const usdVal = btcSell * effectivePrice;
      setUsdInput(Math.max(0, usdVal).toFixed(2));
    }
    setFeedback(null);
  };

  const handleApplySignal = () => {
    if (signal.direction === 'SELL' && portfolio.btcBalance > 0) {
      setSide('SELL');
      setOrderType('LIMIT');
      setLimitPriceUsd(signal.suggestedEntry.toFixed(2));
      setUsdInput((portfolio.btcBalance * signal.suggestedEntry).toFixed(2));
    } else {
      setSide('BUY');
      setOrderType('LIMIT');
      setLimitPriceUsd(signal.suggestedEntry.toFixed(2));
      const alloc = Math.min(portfolio.usdtBalance * 0.25, portfolio.usdtBalance * (1 - feePct / 100));
      setUsdInput(Math.max(100, alloc).toFixed(2));
    }
    setTpInput(signal.takeProfit.toFixed(2));
    setSlInput(signal.stopLoss.toFixed(2));
    setFeedback({ ok: true, text: 'ดึงแผนจุดเข้าซื้อ-ขายจากสัญญาณปัจจุบันเรียบร้อยแล้ว' });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onExecuteOrder({
      side,
      type: orderType,
      priceUsd: effectivePrice,
      amountBtc,
      takeProfitUsd: tpInput ? parseFloat(tpInput) : undefined,
      stopLossUsd: slInput ? parseFloat(slInput) : undefined,
    });
    setFeedback({ ok: res.ok, text: res.message });
  };

  const signalColor =
    signal.direction === 'BUY'
      ? 'text-emerald-600 dark:text-emerald-400'
      : signal.direction === 'SELL'
        ? 'text-rose-600 dark:text-rose-400'
        : 'text-amber-600 dark:text-amber-400';

  return (
    <aside className="flex flex-col gap-4">
      {/* Live Signal Recommendation Card */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#111827] p-4">
        <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800/70">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">สัญญาณเทคนิค ณ ปัจจุบัน</p>
            <h2 className={`text-base font-semibold mt-0.5 ${signalColor}`}>
              {signal.actionLabelTh}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {signal.trendLabelTh} · {signal.confidenceLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={handleApplySignal}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400 hover:bg-amber-500/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            ใช้แผนนี้เทรด
          </button>
        </div>

        <div className="grid grid-cols-3 gap-3 pt-3 font-mono tabular-nums text-xs">
          <div>
            <span className="font-sans text-slate-500 dark:text-slate-400 block">จุดเข้าแนะนำ</span>
            <span className="text-sm font-semibold text-slate-900 dark:text-white">
              {formatMoney(signal.suggestedEntry, currency, usdThb, 0)}
            </span>
          </div>
          <div>
            <span className="font-sans text-slate-500 dark:text-slate-400 block">เป้าทำกำไร (TP)</span>
            <span className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
              {formatMoney(signal.takeProfit, currency, usdThb, 0)}
            </span>
          </div>
          <div>
            <span className="font-sans text-slate-500 dark:text-slate-400 block">ตัดขาดทุน (SL)</span>
            <span className="text-sm font-semibold text-rose-600 dark:text-rose-400">
              {formatMoney(signal.stopLoss, currency, usdThb, 0)}
            </span>
          </div>
        </div>

        <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/70 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
          <span className="font-sans">อัตราส่วนผลตอบแทนต่อความเสี่ยง</span>
          <span className="font-semibold text-slate-900 dark:text-slate-200">R:R 1 : {signal.riskRewardRatio}</span>
        </div>
      </div>

      {/* Spot Execution Terminal */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#111827] p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            ส่งคำสั่งซื้อ-ขาย BTC (พอร์ตจำลอง)
          </h3>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            มูลค่ารวม {formatMoney(equityUsd, currency, usdThb, 0)}
          </span>
        </div>

        {/* Buy / Sell Tabs */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 mb-3">
          <button
            type="button"
            onClick={() => {
              setSide('BUY');
              setFeedback(null);
            }}
            className={`py-2 text-xs font-semibold rounded-md transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
              side === 'BUY'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ArrowDownLeft className="w-3.5 h-3.5" />
            <span>ซื้อ BTC</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSide('SELL');
              setFeedback(null);
            }}
            className={`py-2 text-xs font-semibold rounded-md transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
              side === 'SELL'
                ? 'bg-rose-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
            <span>ขาย BTC</span>
          </button>
        </div>

        {/* Order Type */}
        <div className="flex items-center gap-4 mb-3 text-xs border-b border-slate-100 dark:border-slate-800/80 pb-2">
          <button
            type="button"
            onClick={() => setOrderType('MARKET')}
            className={`font-medium pb-1 cursor-pointer transition-colors ${
              orderType === 'MARKET'
                ? 'text-amber-600 dark:text-amber-400 border-b-2 border-amber-500'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            ราคาตลาด (Market)
          </button>
          <button
            type="button"
            onClick={() => setOrderType('LIMIT')}
            className={`font-medium pb-1 cursor-pointer transition-colors ${
              orderType === 'LIMIT'
                ? 'text-amber-600 dark:text-amber-400 border-b-2 border-amber-500'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            ตั้งราคาเป้าหมาย (Limit)
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {/* Price Input */}
          <div>
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1">
              <label htmlFor="order-price">ราคาเข้าเทรด (USD)</label>
              <span className="font-mono tabular-nums">
                ≈ {formatMoney(effectivePrice, 'THB', usdThb, 0)}
              </span>
            </div>
            <input
              id="order-price"
              type="number"
              step="0.01"
              min="1"
              disabled={orderType === 'MARKET'}
              value={orderType === 'MARKET' ? currentPrice.toFixed(2) : limitPriceUsd}
              onChange={(e) => setLimitPriceUsd(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-900/90 text-slate-900 dark:text-white disabled:opacity-70 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
            />
          </div>

          {/* Amount USD */}
          <div>
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1">
              <label htmlFor="order-usd">จำนวนเงิน (USD)</label>
              <span className="font-mono tabular-nums">
                {side === 'BUY'
                  ? `เงินสด: $${portfolio.usdtBalance.toLocaleString('en-US', { maximumFractionDigits: 2 })}`
                  : `ถือครอง: ${formatBtc(portfolio.btcBalance)} BTC`}
              </span>
            </div>
            <input
              id="order-usd"
              type="number"
              step="0.01"
              min="0"
              value={usdInput}
              onChange={(e) => setUsdInput(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/50"
            />
            <div className="grid grid-cols-4 gap-1.5 mt-1.5">
              {[0.25, 0.5, 0.75, 1].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => handlePercentClick(pct)}
                  className="py-1 text-xs font-mono tabular-nums rounded border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  {pct * 100}%
                </button>
              ))}
            </div>
          </div>

          {/* Optional TP / SL */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="order-tp" className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                เป้าขายทำกำไร (TP)
              </label>
              <input
                id="order-tp"
                type="number"
                step="0.01"
                placeholder="ไม่บังคับ"
                value={tpInput}
                onChange={(e) => setTpInput(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </div>
            <div>
              <label htmlFor="order-sl" className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                จุดตัดขาดทุน (SL)
              </label>
              <input
                id="order-sl"
                type="number"
                step="0.01"
                placeholder="ไม่บังคับ"
                value={slInput}
                onChange={(e) => setSlInput(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/40"
              />
            </div>
          </div>

          {/* Calculation Readout */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-1 text-xs font-mono tabular-nums">
            <div className="flex justify-between text-slate-500 dark:text-slate-400">
              <span className="font-sans">ปริมาณ BTC ที่ได้</span>
              <span className="text-slate-900 dark:text-slate-200">{formatBtc(amountBtc)} BTC</span>
            </div>
            <div className="flex justify-between text-slate-500 dark:text-slate-400">
              <span className="font-sans">ค่าธรรมเนียม ({feePct.toFixed(2)}%)</span>
              <span>{formatMoney(feeUsd, currency, usdThb)}</span>
            </div>
            <div className="flex justify-between text-slate-500 dark:text-slate-400">
              <span className="font-sans">กำไร/ขาดทุนที่ยังไม่ปิด</span>
              <span className={unrealizedPnlUsd >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                {formatSignedMoney(unrealizedPnlUsd, currency, usdThb)}
              </span>
            </div>
          </div>

          <button
            type="submit"
            className={`w-full py-2.5 px-4 text-sm font-semibold text-white rounded-lg transition-colors cursor-pointer ${
              side === 'BUY'
                ? 'bg-emerald-600 hover:bg-emerald-500'
                : 'bg-rose-600 hover:bg-rose-500'
            }`}
          >
            {side === 'BUY'
              ? orderType === 'MARKET'
                ? 'ยืนยันซื้อ BTC ทันที'
                : 'ตั้งออเดอร์รอซื้อ (Limit)'
              : orderType === 'MARKET'
                ? 'ยืนยันขาย BTC ทันที'
                : 'ตั้งออเดอร์รอขาย (Limit)'}
          </button>

          {feedback && (
            <p
              className={`text-xs pt-1 ${
                feedback.ok
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {feedback.text}
            </p>
          )}
        </form>

        {/* Open Limit Orders */}
        {openOrders.length > 0 && (
          <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
              คำสั่งรอดำเนินการ ({openOrders.length})
            </p>
            <div className="space-y-1.5 max-h-36 overflow-y-auto custom-scrollbar">
              {openOrders.map((ord) => (
                <div
                  key={ord.id}
                  className="flex items-center justify-between gap-2 text-xs py-1.5 px-2 rounded bg-slate-50 dark:bg-slate-900/80 border border-slate-200/70 dark:border-slate-800"
                >
                  <div className="font-mono tabular-nums">
                    <span className={ord.side === 'BUY' ? 'text-emerald-500 font-semibold' : 'text-rose-500 font-semibold'}>
                      {ord.side === 'BUY' ? 'รอซื้อ' : 'รอขาย'}
                    </span>{' '}
                    <span className="text-slate-800 dark:text-slate-200">
                      {formatMoney(ord.priceUsd, currency, usdThb, 0)}
                    </span>{' '}
                    <span className="text-slate-400">
                      ({formatBtc(ord.amountBtc)} BTC · {formatThaiTime(ord.createdAt)})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onCancelOrder(ord.id)}
                    aria-label="ยกเลิกคำสั่ง"
                    className="p-1 text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
