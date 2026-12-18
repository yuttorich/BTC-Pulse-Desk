import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Crosshair } from 'lucide-react';
import type { CurrencyMode, DailyOptimalSummary } from '../types/trading';
import { formatMoney, formatPct, formatThaiTime } from '../utils/formatters';

interface DailyOptimalTableProps {
  summaries: DailyOptimalSummary[];
  currency: CurrencyMode;
  usdThb: number;
  feePct: number;
  selectedDayKey: string | null;
  onSelectDay: (dayKey: string) => void;
}

export const DailyOptimalTable: React.FC<DailyOptimalTableProps> = ({
  summaries,
  currency,
  usdThb,
  feePct,
  selectedDayKey,
  onSelectDay,
}) => {
  const [expandedDay, setExpandedDay] = useState<string | null>(null);

  const avgDailyMaxPct =
    summaries.length > 0
      ? summaries.reduce((acc, d) => acc + d.multiCompoundNetPct, 0) / summaries.length
      : 0;

  const bestDay = summaries.reduce<DailyOptimalSummary | null>(
    (best, cur) => (!best || cur.multiCompoundNetPct > best.multiCompoundNetPct ? cur : best),
    null,
  );

  return (
    <section
      id="daily-optimal"
      className="rounded-xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#111827] overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-slate-800/90">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            วิเคราะห์จุดเข้าซื้อและจุดขายทำกำไรสูงสุดในแต่ละวัน
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            คำนวณจากจุดต่ำสุดก่อนขึ้นและจุดสูงสุดก่อนย่อตัวในแต่ละวัน (หักค่าธรรมเนียม {feePct.toFixed(2)}%/ฝั่งแล้ว) · คลิกแถวเพื่อดูตำแหน่งบนกราฟ
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-xs font-mono tabular-nums">
          <div>
            <span className="font-sans text-slate-500 dark:text-slate-400 block">ค่าเฉลี่ยกำไรสูงสุด/วัน</span>
            <span className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
              {formatPct(avgDailyMaxPct)}
            </span>
          </div>
          {bestDay && (
            <div>
              <span className="font-sans text-slate-500 dark:text-slate-400 block">
                วันที่ทำกำไรได้สูงสุด ({bestDay.displayDate})
              </span>
              <span className="text-sm font-semibold text-amber-600 dark:text-amber-400">
                {formatPct(bestDay.multiCompoundNetPct)}
              </span>
            </div>
          )}
        </div>
      </div>

      {summaries.length === 0 ? (
        <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          ไม่พบข้อมูลรายวันสำหรับช่วงเวลาที่เลือก
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#0D131F]">
                <th className="py-2.5 px-4 whitespace-nowrap">วันที่ (ไทย)</th>
                <th className="py-2.5 px-4 whitespace-nowrap text-right">ต่ำสุด - สูงสุดของวัน</th>
                <th className="py-2.5 px-4 whitespace-nowrap text-right">จุดซื้อที่ดีที่สุด (1 รอบ)</th>
                <th className="py-2.5 px-4 whitespace-nowrap text-right">จุดขายที่ดีที่สุด (1 รอบ)</th>
                <th className="py-2.5 px-4 whitespace-nowrap text-right">กำไรสุทธิ 1 รอบ</th>
                <th className="py-2.5 px-4 whitespace-nowrap text-right">จับทุกรอบ (สุทธิ/วัน)</th>
                <th className="py-2.5 px-4 whitespace-nowrap text-right">กำไร/1 BTC</th>
                <th className="py-2.5 px-4 whitespace-nowrap text-right">รายละเอียด</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs font-mono tabular-nums">
              {summaries.map((day) => {
                const isSelected = selectedDayKey === day.dayKey;
                const isExpanded = expandedDay === day.dayKey;
                return (
                  <React.Fragment key={day.dayKey}>
                    <tr
                      onClick={() => onSelectDay(day.dayKey)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-amber-500/10 dark:bg-amber-500/10'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-3 px-4 font-sans font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <Crosshair
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isSelected ? 'text-amber-500' : 'text-slate-400'
                            }`}
                          />
                          <span>{day.displayDate}</span>
                          <span className="text-[11px] font-mono text-slate-400">
                            ({day.candleCount} แท่ง)
                          </span>
                        </div>
                      </td>

                      <td className="py-3 px-4 text-right text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatMoney(day.dayLow, currency, usdThb, 0)} – {formatMoney(day.dayHigh, currency, usdThb, 0)}
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {day.singleBest ? (
                          <div>
                            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                              {formatMoney(day.singleBest.buyPrice, currency, usdThb, 0)}
                            </span>
                            <span className="block text-[11px] text-slate-400">
                              เวลา {formatThaiTime(day.singleBest.buyTime)} น.
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {day.singleBest ? (
                          <div>
                            <span className="text-rose-600 dark:text-rose-400 font-semibold">
                              {formatMoney(day.singleBest.sellPrice, currency, usdThb, 0)}
                            </span>
                            <span className="block text-[11px] text-slate-400">
                              เวลา {formatThaiTime(day.singleBest.sellTime)} น.
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {day.singleBest ? (
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                            {formatPct(day.singleBest.netReturnPct)}
                          </span>
                        ) : (
                          <span className="text-slate-400">0.00%</span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <span className="font-semibold text-amber-600 dark:text-amber-400">
                          {formatPct(day.multiCompoundNetPct)}
                        </span>
                        <span className="block text-[11px] font-sans text-slate-400">
                          {day.multiTrades.length} รอบเทรด
                        </span>
                      </td>

                      <td className="py-3 px-4 text-right font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        +{formatMoney(day.multiTotalProfitPerBtcUsd, currency, usdThb, 0)}
                      </td>

                      <td
                        className="py-3 px-4 text-right whitespace-nowrap"
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandedDay(isExpanded ? null : day.dayKey);
                        }}
                      >
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-sans font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <span>{isExpanded ? 'ซ่อนรอบ' : 'ดูทุกรอบ'}</span>
                          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </button>
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr className="bg-slate-50/90 dark:bg-[#0D131F]">
                        <td colSpan={8} className="px-6 py-3">
                          {day.multiTrades.length === 0 ? (
                            <p className="text-xs font-sans text-slate-500">
                              ไม่มีรอบการแกว่งตัวที่ทำกำไรเกินค่าธรรมเนียมในวันนี้
                            </p>
                          ) : (
                            <div className="space-y-1.5">
                              <p className="text-xs font-sans font-medium text-slate-700 dark:text-slate-300 mb-2">
                                ลำดับจุดเข้าซื้อและจุดขายทำกำไรสูงสุดประจำวันที่ {day.displayDate}
                              </p>
                              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
                                {day.multiTrades.map((t, idx) => (
                                  <div
                                    key={t.id}
                                    className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs"
                                  >
                                    <div>
                                      <span className="font-sans text-slate-400 mr-1.5">รอบ {idx + 1}</span>
                                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                                        ซื้อ {formatMoney(t.buyPrice, currency, usdThb, 0)}
                                      </span>
                                      <span className="text-slate-400 mx-1">→</span>
                                      <span className="text-rose-600 dark:text-rose-400 font-semibold">
                                        ขาย {formatMoney(t.sellPrice, currency, usdThb, 0)}
                                      </span>
                                      <div className="text-[11px] text-slate-400 mt-0.5">
                                        {formatThaiTime(t.buyTime)} น. → {formatThaiTime(t.sellTime)} น.
                                      </div>
                                    </div>
                                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                                      {formatPct(t.netReturnPct)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
