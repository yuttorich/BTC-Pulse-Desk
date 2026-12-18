import React from 'react';
import { RotateCcw } from 'lucide-react';
import type { CurrencyMode, PaperPortfolio, SignalAnalysis } from '../types/trading';
import {
  formatBtc,
  formatMoney,
  formatSignedMoney,
  formatThaiDateTime,
} from '../utils/formatters';

interface PortfolioLedgerProps {
  signal: SignalAnalysis;
  portfolio: PaperPortfolio;
  currentPrice: number;
  currency: CurrencyMode;
  usdThb: number;
  onResetPortfolio: () => void;
}

export const PortfolioLedger: React.FC<PortfolioLedgerProps> = ({
  signal,
  portfolio,
  currentPrice,
  currency,
  usdThb,
  onResetPortfolio,
}) => {
  const filledOrders = portfolio.orders.filter((o) => o.status === 'FILLED');
  const totalEquityUsd = portfolio.usdtBalance + portfolio.btcBalance * currentPrice;
  const totalPnlUsd = totalEquityUsd - portfolio.initialUsd;
  const totalPnlPct = portfolio.initialUsd > 0 ? (totalPnlUsd / portfolio.initialUsd) * 100 : 0;

  return (
    <section
      id="portfolio-ledger"
      className="grid grid-cols-1 lg:grid-cols-12 gap-5"
    >
      {/* Left 5 Cols: Technical Indicator Breakdown */}
      <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#111827] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800/90">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            เจาะลึกอินดิเคเตอร์และแนวรับ-แนวต้าน
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            สรุปปัจจัยขับเคลื่อนการขึ้นลงของ Bitcoin ในไทม์เฟรมที่กำลังวิเคราะห์
          </p>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
          {signal.reasons.map((item) => {
            const biasLabel =
              item.bias === 'bullish'
                ? 'หนุนขาขึ้น'
                : item.bias === 'bearish'
                  ? 'กดดันขาลง'
                  : 'ทรงตัว';
            const biasColor =
              item.bias === 'bullish'
                ? 'text-emerald-600 dark:text-emerald-400'
                : item.bias === 'bearish'
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-500 dark:text-slate-400';
            return (
              <div key={item.indicator} className="px-5 py-3 flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                    <span>{item.indicator}</span>
                    <span aria-hidden="true" className="text-slate-400">·</span>
                    <span className={biasColor}>{biasLabel}</span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {item.summaryTh}
                  </p>
                </div>
                <span className="text-xs font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                  {item.reading}
                </span>
              </div>
            );
          })}
        </div>

        {/* Key Support & Resistance */}
        <div className="grid grid-cols-2 gap-4 px-5 py-3.5 border-t border-slate-200 dark:border-slate-800/90 bg-slate-50/70 dark:bg-[#0D131F] text-xs font-mono tabular-nums">
          <div>
            <span className="font-sans text-slate-500 dark:text-slate-400 block mb-1">
              แนวรับสำคัญ (Support)
            </span>
            {signal.supports.length > 0 ? (
              signal.supports.slice(0, 2).map((s) => (
                <div key={s.price} className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  {formatMoney(s.price, currency, usdThb, 0)}
                </div>
              ))
            ) : (
              <span className="text-slate-400">กำลังประเมิน</span>
            )}
          </div>
          <div>
            <span className="font-sans text-slate-500 dark:text-slate-400 block mb-1">
              แนวต้านสำคัญ (Resistance)
            </span>
            {signal.resistances.length > 0 ? (
              signal.resistances.slice(0, 2).map((r) => (
                <div key={r.price} className="text-rose-600 dark:text-rose-400 font-semibold">
                  {formatMoney(r.price, currency, usdThb, 0)}
                </div>
              ))
            ) : (
              <span className="text-slate-400">กำลังประเมิน</span>
            )}
          </div>
        </div>
      </div>

      {/* Right 7 Cols: Paper Trading Portfolio & History */}
      <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#111827] overflow-hidden flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800/90">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              พอร์ตจำลองและประวัติการซื้อ-ขาย
            </h2>
            <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-1">
              <span>
                เงินสด: <strong className="text-slate-900 dark:text-slate-200">{formatMoney(portfolio.usdtBalance, currency, usdThb)}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                BTC: <strong className="text-slate-900 dark:text-slate-200">{formatBtc(portfolio.btcBalance)}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                กำไรรวม:{' '}
                <strong className={totalPnlUsd >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                  {formatSignedMoney(totalPnlUsd, currency, usdThb)} ({totalPnlPct >= 0 ? '+' : ''}{totalPnlPct.toFixed(2)}%)
                </strong>
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onResetPortfolio}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>รีเซ็ตพอร์ต $10,000</span>
          </button>
        </div>

        {filledOrders.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-10 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              ยังไม่มีรายการซื้อ-ขายในพอร์ตจำลอง
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm">
              ทดลองส่งคำสั่งซื้อหรือขาย BTC จากแผงเทรดด้านบนตามสัญญาณราคาจริง หรือคลิกแท่งเทียนบนกราฟเพื่อตั้งราคาเป้าหมาย
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto flex-1">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#0D131F]">
                  <th className="py-2.5 px-4 whitespace-nowrap">เวลา</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">คำสั่ง</th>
                  <th className="py-2.5 px-4 whitespace-nowrap text-right">ราคาจับคู่</th>
                  <th className="py-2.5 px-4 whitespace-nowrap text-right">จำนวน BTC</th>
                  <th className="py-2.5 px-4 whitespace-nowrap text-right">มูลค่ารวม</th>
                  <th className="py-2.5 px-4 whitespace-nowrap text-right">กำไร/ขาดทุนสุทธิ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs font-mono tabular-nums">
                {filledOrders.map((ord) => (
                  <tr key={ord.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatThaiDateTime(ord.filledAt ?? ord.createdAt)}
                    </td>
                    <td className="py-2.5 px-4 font-sans whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          ord.side === 'BUY'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {ord.side === 'BUY' ? 'ซื้อ' : 'ขาย'} ({ord.type})
                      </span>
                      {ord.note && (
                        <span className="text-[11px] text-slate-400 ml-1.5">· {ord.note}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatMoney(ord.priceUsd, currency, usdThb)}
                    </td>
                    <td className="py-2.5 px-4 text-right text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {formatBtc(ord.amountBtc)}
                    </td>
                    <td className="py-2.5 px-4 text-right text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatMoney(ord.totalUsd, currency, usdThb)}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      {ord.realizedPnlUsd !== undefined ? (
                        <span
                          className={`font-semibold ${
                            ord.realizedPnlUsd >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {formatSignedMoney(ord.realizedPnlUsd, currency, usdThb)}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
};
