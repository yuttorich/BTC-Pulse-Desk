import type { CurrencyMode } from '../types/trading';

export function formatMoney(
  usdAmount: number,
  currency: CurrencyMode,
  usdThb: number,
  decimals = 2,
): string {
  const val = currency === 'THB' ? usdAmount * usdThb : usdAmount;
  const symbol = currency === 'THB' ? '฿' : '$';
  if (!Number.isFinite(val)) return `${symbol}0.00`;

  const abs = Math.abs(val);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return val < 0 ? `-${symbol}${formatted}` : `${symbol}${formatted}`;
}

export function formatSignedMoney(
  usdAmount: number,
  currency: CurrencyMode,
  usdThb: number,
  decimals = 2,
): string {
  const val = currency === 'THB' ? usdAmount * usdThb : usdAmount;
  const symbol = currency === 'THB' ? '฿' : '$';
  if (!Number.isFinite(val)) return `+${symbol}0.00`;
  const sign = val >= 0 ? '+' : '-';
  const formatted = Math.abs(val).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${sign}${symbol}${formatted}`;
}

export function formatPct(pct: number, withSign = true): string {
  if (!Number.isFinite(pct)) return '0.00%';
  const sign = withSign ? (pct >= 0 ? '+' : '') : '';
  return `${sign}${pct.toFixed(2)}%`;
}

export function formatBtc(btc: number): string {
  if (!Number.isFinite(btc)) return '0.000000';
  return btc.toFixed(6);
}

export function formatCompactVolume(vol: number): string {
  if (!Number.isFinite(vol)) return '0';
  if (vol >= 1_000_000_000) return `${(vol / 1_000_000_000).toFixed(2)}B`;
  if (vol >= 1_000_000) return `${(vol / 1_000_000).toFixed(2)}M`;
  if (vol >= 1_000) return `${(vol / 1_000).toFixed(1)}K`;
  return vol.toFixed(2);
}

export function getBangkokDayKey(tsMs: number): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(tsMs));
  return parts; // YYYY-MM-DD
}

export function formatThaiDate(tsMs: number): string {
  return new Intl.DateTimeFormat('th-TH', {
    timeZone: 'Asia/Bangkok',
    day: '2-digit',
    month: 'short',
    year: '2-digit',
  }).format(new Date(tsMs));
}

export function formatThaiTime(tsMs: number): string {
  return new Intl.DateTimeFormat('th-TH', {
    timeZone: 'Asia/Bangkok',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(tsMs));
}

export function formatThaiDateTime(tsMs: number): string {
  return new Intl.DateTimeFormat('th-TH', {
    timeZone: 'Asia/Bangkok',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(tsMs));
}
