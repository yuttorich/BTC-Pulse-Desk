import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import type {
  Candle,
  CurrencyMode,
  DailyOptimalSummary,
  IndicatorSeries,
  OptimalTradePair,
  SupportResistanceLevel,
  Timeframe,
} from '../types/trading';
import { formatMoney, formatPct, formatThaiDateTime, formatThaiTime } from '../utils/formatters';

export type OptimalStrategyMode = 'multi' | 'single';
export type SubChartMode = 'rsi' | 'macd' | 'volume';

interface BitcoinChartProps {
  candles: Candle[];
  indicators: IndicatorSeries;
  dailySummaries: DailyOptimalSummary[];
  supports: SupportResistanceLevel[];
  resistances: SupportResistanceLevel[];
  timeframe: Timeframe;
  onTimeframeChange: (tf: Timeframe) => void;
  currency: CurrencyMode;
  usdThb: number;
  selectedDayKey: string | null;
  onClearSelectedDay: () => void;
  strategyMode: OptimalStrategyMode;
  onStrategyModeChange: (m: OptimalStrategyMode) => void;
  isDark: boolean;
  onQuickPriceClick?: (priceUsd: number) => void;
}

const TIMEFRAMES: { value: Timeframe; label: string }[] = [
  { value: '5m', label: '5 นาที' },
  { value: '15m', label: '15 นาที' },
  { value: '1h', label: '1 ชม.' },
  { value: '4h', label: '4 ชม.' },
  { value: '1d', label: '1 วัน' },
];

export const BitcoinChart: React.FC<BitcoinChartProps> = ({
  candles,
  indicators,
  dailySummaries,
  supports,
  resistances,
  timeframe,
  onTimeframeChange,
  currency,
  usdThb,
  selectedDayKey,
  onClearSelectedDay,
  strategyMode,
  onStrategyModeChange,
  isDark,
  onQuickPriceClick,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [size, setSize] = useState({ width: 900, height: 500 });
  const [visibleCount, setVisibleCount] = useState<number>(110);
  const [viewOffset, setViewOffset] = useState<number>(0); // 0 = latest candles at right edge
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const [showEma, setShowEma] = useState(true);
  const [showBb, setShowBb] = useState(false);
  const [showSr, setShowSr] = useState(true);
  const [showOptimal, setShowOptimal] = useState(true);
  const [subChart, setSubChart] = useState<SubChartMode>('rsi');

  // Reset pan when timeframe or total candles resets
  useEffect(() => {
    setViewOffset(0);
  }, [timeframe]);

  // Center on selectedDayKey when clicked from the Daily Profit Table
  useEffect(() => {
    if (!selectedDayKey || candles.length === 0) return;
    const summary = dailySummaries.find((d) => d.dayKey === selectedDayKey);
    if (!summary) return;
    const targetIdx =
      summary.singleBest?.sellIndex ??
      summary.multiTrades[summary.multiTrades.length - 1]?.sellIndex ??
      candles.length - 1;
    const count = Math.min(visibleCount, candles.length);
    const desiredEnd = Math.min(candles.length, targetIdx + Math.floor(count * 0.28));
    const offset = Math.max(0, candles.length - desiredEnd);
    setViewOffset(offset);
  }, [selectedDayKey, candles.length, dailySummaries, visibleCount]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(320, Math.floor(entry.contentRect.width));
        const h = w < 640 ? 410 : 500;
        setSize({ width: w, height: h });
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const optimalPairs = useMemo<OptimalTradePair[]>(() => {
    const pairs: OptimalTradePair[] = [];
    for (const day of dailySummaries) {
      if (strategyMode === 'single') {
        if (day.singleBest) pairs.push(day.singleBest);
      } else {
        pairs.push(...day.multiTrades);
      }
    }
    return pairs;
  }, [dailySummaries, strategyMode]);

  const optimalByCandle = useMemo(() => {
    const map = new Map<number, { kind: 'BUY' | 'SELL'; pair: OptimalTradePair }>();
    for (const pair of optimalPairs) {
      map.set(pair.buyIndex, { kind: 'BUY', pair });
      map.set(pair.sellIndex, { kind: 'SELL', pair });
    }
    return map;
  }, [optimalPairs]);

  const total = candles.length;
  const clampedCount = Math.min(total, Math.max(30, visibleCount));
  const maxOffset = Math.max(0, total - clampedCount);
  const clampedOffset = Math.min(viewOffset, maxOffset);
  const endIdx = total - clampedOffset;
  const startIdx = Math.max(0, endIdx - clampedCount);

  const activeCandleIdx = hoverIdx !== null && hoverIdx >= startIdx && hoverIdx < endIdx ? hoverIdx : total - 1;
  const activeCandle = candles[activeCandleIdx];
  const activeRsi = indicators.rsi14[activeCandleIdx];
  const activeOptimal = optimalByCandle.get(activeCandleIdx);

  // Canvas drawing
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || total === 0) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = size.width * dpr;
    canvas.height = size.height * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, size.width, size.height);

    const padLeft = 12;
    const padRight = currency === 'THB' ? 92 : 82;
    const padTop = 18;
    const padBottom = 26;
    const subHeight = 96;
    const paneGap = 18;

    const chartW = size.width - padLeft - padRight;
    const mainH = size.height - padTop - padBottom - subHeight - paneGap;
    const subTop = padTop + mainH + paneGap;

    const slice = candles.slice(startIdx, endIdx);
    if (slice.length === 0) return;

    // Theme tokens
    const gridColor = isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(15, 23, 42, 0.07)';
    const axisTextColor = isDark ? '#94A3B8' : '#64748B';
    const bullColor = isDark ? '#10B981' : '#16A34A';
    const bearColor = isDark ? '#EF4444' : '#DC2626';
    const crosshairColor = isDark ? 'rgba(226, 232, 240, 0.35)' : 'rgba(15, 23, 42, 0.35)';

    // Price range in visible window
    let minP = Infinity;
    let maxP = -Infinity;
    for (let i = startIdx; i < endIdx; i++) {
      const c = candles[i];
      if (c.low < minP) minP = c.low;
      if (c.high > maxP) maxP = c.high;
      if (showBb) {
        const up = indicators.bbUpper[i];
        const lo = indicators.bbLower[i];
        if (up !== null && up > maxP) maxP = up;
        if (lo !== null && lo < minP) minP = lo;
      }
    }
    const padPrice = (maxP - minP) * 0.09 || maxP * 0.01;
    minP -= padPrice;
    maxP += padPrice;

    const priceToY = (p: number) => padTop + ((maxP - p) / (maxP - minP)) * mainH;
    const stepX = chartW / slice.length;
    const candleW = Math.max(2.5, Math.min(13, stepX * 0.66));
    const idxToX = (globalIdx: number) => padLeft + (globalIdx - startIdx + 0.5) * stepX;

    // Highlight selected day range if active
    if (selectedDayKey) {
      const dayIndices: number[] = [];
      for (let i = startIdx; i < endIdx; i++) {
        const dKey = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Bangkok',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(new Date(candles[i].time));
        if (dKey === selectedDayKey) dayIndices.push(i);
      }
      if (dayIndices.length > 0) {
        const x1 = idxToX(dayIndices[0]) - stepX * 0.5;
        const x2 = idxToX(dayIndices[dayIndices.length - 1]) + stepX * 0.5;
        ctx.fillStyle = isDark ? 'rgba(245, 158, 11, 0.06)' : 'rgba(217, 119, 6, 0.07)';
        ctx.fillRect(x1, padTop, x2 - x1, mainH);
      }
    }

    // Main horizontal grid lines + Y-axis labels
    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const gridSteps = 5;
    for (let s = 0; s <= gridSteps; s++) {
      const y = padTop + (mainH / gridSteps) * s;
      const p = maxP - ((maxP - minP) / gridSteps) * s;
      ctx.strokeStyle = gridColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(padLeft + chartW, y);
      ctx.stroke();

      ctx.fillStyle = axisTextColor;
      const label = formatMoney(p, currency, usdThb, currency === 'THB' ? 0 : 0);
      ctx.fillText(label, padLeft + chartW + 8, y);
    }

    // Vertical time grid lines
    const timeTickEvery = Math.max(6, Math.floor(slice.length / 6));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let i = startIdx; i < endIdx; i += timeTickEvery) {
      const x = idxToX(i);
      ctx.strokeStyle = gridColor;
      ctx.beginPath();
      ctx.moveTo(x, padTop);
      ctx.lineTo(x, padTop + mainH + paneGap + subHeight);
      ctx.stroke();

      ctx.fillStyle = axisTextColor;
      const label = timeframe === '1d' || timeframe === '4h' ? formatThaiDateTime(candles[i].time) : formatThaiTime(candles[i].time);
      ctx.fillText(label, x, subTop + subHeight + 7);
    }

    // Support & Resistance horizontal lines
    if (showSr) {
      const levels = [...resistances.slice(0, 2), ...supports.slice(0, 2)];
      for (const lvl of levels) {
        if (lvl.price < minP || lvl.price > maxP) continue;
        const y = priceToY(lvl.price);
        const col = lvl.type === 'resistance' ? 'rgba(239, 68, 68, 0.45)' : 'rgba(16, 185, 129, 0.45)';
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = col;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padLeft, y);
        ctx.lineTo(padLeft + chartW, y);
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = lvl.type === 'resistance' ? '#F87171' : '#34D399';
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          `${lvl.type === 'resistance' ? 'R' : 'S'} ${formatMoney(lvl.price, currency, usdThb, 0)}`,
          padLeft + 6,
          y - 8,
        );
      }
    }

    // Bollinger Bands
    if (showBb) {
      ctx.save();
      ctx.beginPath();
      let started = false;
      for (let i = startIdx; i < endIdx; i++) {
        const up = indicators.bbUpper[i];
        if (up === null) continue;
        const x = idxToX(i);
        const y = priceToY(up);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      for (let i = endIdx - 1; i >= startIdx; i--) {
        const lo = indicators.bbLower[i];
        if (lo === null) continue;
        ctx.lineTo(idxToX(i), priceToY(lo));
      }
      ctx.closePath();
      ctx.fillStyle = isDark ? 'rgba(56, 189, 248, 0.06)' : 'rgba(14, 165, 233, 0.08)';
      ctx.fill();

      const drawBandLine = (arr: (number | null)[], color: string) => {
        ctx.beginPath();
        let st = false;
        for (let i = startIdx; i < endIdx; i++) {
          const val = arr[i];
          if (val === null) continue;
          const x = idxToX(i);
          const y = priceToY(val);
          if (!st) {
            ctx.moveTo(x, y);
            st = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.stroke();
      };
      drawBandLine(indicators.bbUpper, 'rgba(56, 189, 248, 0.45)');
      drawBandLine(indicators.bbMiddle, 'rgba(148, 163, 184, 0.4)');
      drawBandLine(indicators.bbLower, 'rgba(56, 189, 248, 0.45)');
      ctx.restore();
    }

    // Candlesticks
    for (let i = startIdx; i < endIdx; i++) {
      const c = candles[i];
      const x = idxToX(i);
      const isBull = c.close >= c.open;
      const color = isBull ? bullColor : bearColor;

      const yHigh = priceToY(c.high);
      const yLow = priceToY(c.low);
      const yOpen = priceToY(c.open);
      const yClose = priceToY(c.close);

      // Wick
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(x, yHigh);
      ctx.lineTo(x, yLow);
      ctx.stroke();

      // Body
      const bodyTop = Math.min(yOpen, yClose);
      const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));
      ctx.fillStyle = color;
      ctx.fillRect(x - candleW / 2, bodyTop, candleW, bodyH);
    }

    // EMA 9 and EMA 21
    if (showEma) {
      const drawLine = (arr: (number | null)[], color: string) => {
        ctx.beginPath();
        let started = false;
        for (let i = startIdx; i < endIdx; i++) {
          const val = arr[i];
          if (val === null) continue;
          const x = idxToX(i);
          const y = priceToY(val);
          if (!started) {
            ctx.moveTo(x, y);
            started = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      };
      drawLine(indicators.ema9, '#F59E0B');
      drawLine(indicators.ema21, '#38BDF8');
    }

    // Optimal Buy/Sell markers & profit connector lines
    if (showOptimal) {
      for (const pair of optimalPairs) {
        const buyVisible = pair.buyIndex >= startIdx && pair.buyIndex < endIdx;
        const sellVisible = pair.sellIndex >= startIdx && pair.sellIndex < endIdx;
        if (!buyVisible && !sellVisible) continue;

        const bx = idxToX(pair.buyIndex);
        const by = priceToY(candles[pair.buyIndex].low) + 14;
        const sx = idxToX(pair.sellIndex);
        const sy = priceToY(candles[pair.sellIndex].high) - 14;

        // Dashed profit arc connecting Buy -> Sell when both visible
        if (buyVisible && sellVisible) {
          ctx.save();
          ctx.setLineDash([3, 3]);
          ctx.strokeStyle = selectedDayKey && pair.dayKey === selectedDayKey
            ? 'rgba(245, 158, 11, 0.85)'
            : 'rgba(16, 185, 129, 0.48)';
          ctx.lineWidth = selectedDayKey && pair.dayKey === selectedDayKey ? 1.8 : 1.1;
          ctx.beginPath();
          ctx.moveTo(bx, priceToY(pair.buyPrice));
          ctx.lineTo(sx, priceToY(pair.sellPrice));
          ctx.stroke();
          ctx.restore();

          // Return badge at midpoint if enough space
          if (sx - bx > 36) {
            const mx = (bx + sx) / 2;
            const my = (priceToY(pair.buyPrice) + priceToY(pair.sellPrice)) / 2 - 8;
            ctx.font = '600 10px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = isDark ? '#34D399' : '#059669';
            ctx.fillText(`+${pair.netReturnPct.toFixed(2)}%`, mx, my);
          }
        }

        if (buyVisible) {
          const clampedY = Math.min(padTop + mainH - 10, by);
          ctx.fillStyle = '#10B981';
          ctx.beginPath();
          ctx.arc(bx, clampedY, 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '700 9px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('B', bx, clampedY + 0.5);
        }

        if (sellVisible) {
          const clampedY = Math.max(padTop + 10, sy);
          ctx.fillStyle = '#EF4444';
          ctx.beginPath();
          ctx.arc(sx, clampedY, 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '700 9px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('S', sx, clampedY + 0.5);
        }
      }
    }

    // Current Price Line
    const latestPrice = candles[total - 1].close;
    if (latestPrice >= minP && latestPrice <= maxP) {
      const ly = priceToY(latestPrice);
      ctx.save();
      ctx.setLineDash([2, 3]);
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padLeft, ly);
      ctx.lineTo(padLeft + chartW, ly);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = '#F59E0B';
      ctx.fillRect(padLeft + chartW + 2, ly - 9, padRight - 6, 18);
      ctx.fillStyle = '#0B0F17';
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(formatMoney(latestPrice, currency, usdThb, 0), padLeft + chartW + 7, ly);
    }

    // Sub-chart separator line
    ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(15, 23, 42, 0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padLeft, subTop - 6);
    ctx.lineTo(padLeft + chartW, subTop - 6);
    ctx.stroke();

    // Sub-chart rendering: RSI / MACD / Volume
    if (subChart === 'rsi') {
      const rsiToY = (v: number) => subTop + ((100 - v) / 100) * subHeight;
      // 70 / 30 lines
      [70, 50, 30].forEach((lvl) => {
        const y = rsiToY(lvl);
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = lvl === 70 ? 'rgba(239,68,68,0.35)' : lvl === 30 ? 'rgba(16,185,129,0.35)' : gridColor;
        ctx.beginPath();
        ctx.moveTo(padLeft, y);
        ctx.lineTo(padLeft + chartW, y);
        ctx.stroke();
        ctx.restore();
      });
      ctx.fillStyle = axisTextColor;
      ctx.font = '500 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('70', padLeft + chartW + 8, rsiToY(70));
      ctx.fillText('30', padLeft + chartW + 8, rsiToY(30));

      ctx.beginPath();
      let st = false;
      for (let i = startIdx; i < endIdx; i++) {
        const val = indicators.rsi14[i];
        if (val === null) continue;
        const x = idxToX(i);
        const y = rsiToY(val);
        if (!st) {
          ctx.moveTo(x, y);
          st = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.strokeStyle = '#A78BFA';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else if (subChart === 'macd') {
      let maxAbs = 10;
      for (let i = startIdx; i < endIdx; i++) {
        const h = indicators.macdHist[i];
        const l = indicators.macdLine[i];
        const s = indicators.macdSignal[i];
        if (h !== null) maxAbs = Math.max(maxAbs, Math.abs(h));
        if (l !== null) maxAbs = Math.max(maxAbs, Math.abs(l));
        if (s !== null) maxAbs = Math.max(maxAbs, Math.abs(s));
      }
      const zeroY = subTop + subHeight / 2;
      const valToY = (v: number) => zeroY - (v / maxAbs) * (subHeight * 0.44);

      ctx.strokeStyle = gridColor;
      ctx.beginPath();
      ctx.moveTo(padLeft, zeroY);
      ctx.lineTo(padLeft + chartW, zeroY);
      ctx.stroke();

      for (let i = startIdx; i < endIdx; i++) {
        const h = indicators.macdHist[i];
        if (h === null) continue;
        const x = idxToX(i);
        const y = valToY(h);
        ctx.fillStyle = h >= 0 ? 'rgba(16, 185, 129, 0.55)' : 'rgba(239, 68, 68, 0.55)';
        ctx.fillRect(x - candleW / 2, Math.min(zeroY, y), candleW, Math.max(1, Math.abs(y - zeroY)));
      }

      const drawMacdLine = (arr: (number | null)[], color: string) => {
        ctx.beginPath();
        let st = false;
        for (let i = startIdx; i < endIdx; i++) {
          const val = arr[i];
          if (val === null) continue;
          const x = idxToX(i);
          const y = valToY(val);
          if (!st) {
            ctx.moveTo(x, y);
            st = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.3;
        ctx.stroke();
      };
      drawMacdLine(indicators.macdLine, '#38BDF8');
      drawMacdLine(indicators.macdSignal, '#F59E0B');
    } else {
      // Volume
      let maxVol = 1;
      for (let i = startIdx; i < endIdx; i++) {
        if (candles[i].volume > maxVol) maxVol = candles[i].volume;
      }
      for (let i = startIdx; i < endIdx; i++) {
        const c = candles[i];
        const x = idxToX(i);
        const barH = (c.volume / maxVol) * (subHeight - 8);
        ctx.fillStyle = c.close >= c.open ? 'rgba(16, 185, 129, 0.45)' : 'rgba(239, 68, 68, 0.45)';
        ctx.fillRect(x - candleW / 2, subTop + subHeight - barH, candleW, barH);
      }
    }

    // Hover crosshair
    if (hoverIdx !== null && hoverIdx >= startIdx && hoverIdx < endIdx) {
      const hx = idxToX(hoverIdx);
      const hy = priceToY(candles[hoverIdx].close);
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = crosshairColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx, padTop);
      ctx.lineTo(hx, subTop + subHeight);
      ctx.moveTo(padLeft, hy);
      ctx.lineTo(padLeft + chartW, hy);
      ctx.stroke();
      ctx.restore();
    }
  }, [
    candles,
    indicators,
    size,
    startIdx,
    endIdx,
    currency,
    usdThb,
    showEma,
    showBb,
    showSr,
    showOptimal,
    subChart,
    optimalPairs,
    selectedDayKey,
    hoverIdx,
    supports,
    resistances,
    timeframe,
    isDark,
    total,
  ]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || total === 0) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const padLeft = 12;
    const padRight = currency === 'THB' ? 92 : 82;
    const chartW = size.width - padLeft - padRight;
    if (x < padLeft || x > padLeft + chartW) {
      setHoverIdx(null);
      return;
    }
    const rel = (x - padLeft) / chartW;
    const sliceLen = endIdx - startIdx;
    const idx = Math.min(endIdx - 1, Math.max(startIdx, startIdx + Math.floor(rel * sliceLen)));
    setHoverIdx(idx);
  };

  return (
    <section
      id="chart-analysis"
      className="rounded-xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#111827] overflow-hidden"
    >
      {/* Chart Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800/90">
        <div className="flex flex-wrap items-center gap-2">
          {/* Timeframe Selector */}
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf.value}
                type="button"
                onClick={() => onTimeframeChange(tf.value)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  timeframe === tf.value
                    ? 'bg-white dark:bg-slate-800 text-amber-600 dark:text-amber-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>

          {/* Optimal Strategy Toggle */}
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800">
            <button
              type="button"
              onClick={() => onStrategyModeChange('multi')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                strategyMode === 'multi'
                  ? 'bg-white dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              จับทุกรอบทำกำไร
            </button>
            <button
              type="button"
              onClick={() => onStrategyModeChange('single')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                strategyMode === 'single'
                  ? 'bg-white dark:bg-slate-800 text-amber-600 dark:text-amber-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              1 รอบสูงสุด/วัน
            </button>
          </div>
        </div>

        {/* Overlay & Zoom Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowOptimal((v) => !v)}
            className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showOptimal
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
            }`}
          >
            จุดซื้อ-ขาย
          </button>
          <button
            type="button"
            onClick={() => setShowEma((v) => !v)}
            className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showEma
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
            }`}
          >
            EMA 9/21
          </button>
          <button
            type="button"
            onClick={() => setShowBb((v) => !v)}
            className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showBb
                ? 'border-sky-500/40 bg-sky-500/10 text-sky-600 dark:text-sky-400'
                : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
            }`}
          >
            Bollinger
          </button>
          <button
            type="button"
            onClick={() => setShowSr((v) => !v)}
            className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showSr
                ? 'border-slate-400/50 bg-slate-200/60 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
            }`}
          >
            แนวรับ-ต้าน
          </button>

          <div className="flex items-center gap-1 ml-1 pl-2 border-l border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setVisibleCount((c) => Math.max(35, c - 25))}
              aria-label="ซูมเข้า"
              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setVisibleCount((c) => Math.min(total || 220, c + 25))}
              aria-label="ซูมออก"
              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            {(viewOffset > 0 || selectedDayKey) && (
              <button
                type="button"
                onClick={() => {
                  setViewOffset(0);
                  onClearSelectedDay();
                }}
                aria-label="กลับสู่ราคาปัจจุบัน"
                className="p-1.5 rounded-md text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Live OHLCV Inspection Bar (Clean Unboxed Metadata) */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs border-b border-slate-100 dark:border-slate-800/60 bg-slate-50/70 dark:bg-[#0D131F]">
        {activeCandle ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums text-slate-600 dark:text-slate-300">
            <span className="font-sans font-medium text-slate-900 dark:text-slate-100">
              {formatThaiDateTime(activeCandle.time)}
            </span>
            <span>
              เปิด <strong className="font-medium text-slate-900 dark:text-white">{formatMoney(activeCandle.open, currency, usdThb)}</strong>
            </span>
            <span>
              สูงสุด <strong className="font-medium text-emerald-600 dark:text-emerald-400">{formatMoney(activeCandle.high, currency, usdThb)}</strong>
            </span>
            <span>
              ต่ำสุด <strong className="font-medium text-rose-600 dark:text-rose-400">{formatMoney(activeCandle.low, currency, usdThb)}</strong>
            </span>
            <span>
              ปิด <strong className="font-medium text-slate-900 dark:text-white">{formatMoney(activeCandle.close, currency, usdThb)}</strong>
            </span>
            {activeRsi !== null && (
              <span>
                RSI(14) <strong className="font-medium text-violet-500">{activeRsi.toFixed(1)}</strong>
              </span>
            )}
            {activeOptimal && (
              <span
                className={
                  activeOptimal.kind === 'BUY'
                    ? 'font-sans font-semibold text-emerald-600 dark:text-emerald-400'
                    : 'font-sans font-semibold text-rose-600 dark:text-rose-400'
                }
              >
                · {activeOptimal.kind === 'BUY' ? 'จุดเข้าซื้อที่ดีที่สุด' : 'จุดขายทำกำไรที่ดีที่สุด'} (
                {formatPct(activeOptimal.pair.netReturnPct)})
              </span>
            )}
          </div>
        ) : (
          <span className="text-slate-400">กำลังโหลดแท่งเทียน...</span>
        )}

        {/* Sub-chart Switcher */}
        <div className="flex items-center gap-3 text-xs">
          <span className="text-slate-400 dark:text-slate-500">กราฟย่อย:</span>
          {(['rsi', 'macd', 'volume'] as SubChartMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setSubChart(mode)}
              className={`font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                subChart === mode
                  ? 'text-amber-600 dark:text-amber-400 underline underline-offset-4'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {mode === 'rsi' ? 'RSI (14)' : mode === 'macd' ? 'MACD' : 'ปริมาณซื้อขาย'}
            </button>
          ))}
        </div>
      </div>

      {/* Canvas Container */}
      <div ref={containerRef} className="relative w-full select-none">
        <canvas
          ref={canvasRef}
          style={{ width: size.width, height: size.height }}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverIdx(null)}
          onClick={() => {
            if (activeCandle && onQuickPriceClick) {
              onQuickPriceClick(activeCandle.close);
            }
          }}
          className="block cursor-crosshair"
        />
      </div>

      {/* Clean Legend Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs text-slate-500 dark:text-slate-400 border-t border-slate-200 dark:border-slate-800/80">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
            <span>จุดเข้าซื้อ (B)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" />
            <span>จุดขายทำกำไร (S)</span>
          </span>
          {showEma && (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-amber-500 inline-block" />
                <span>EMA 9</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-sky-400 inline-block" />
                <span>EMA 21</span>
              </span>
            </>
          )}
        </div>
        <span className="text-slate-400 dark:text-slate-500">
          คลิกแท่งเทียนเพื่อนำราคาไปตั้งออเดอร์เทรดอัตโนมัติ · เขตเวลา เอเชีย/กรุงเทพฯ
        </span>
      </div>
    </section>
  );
};
