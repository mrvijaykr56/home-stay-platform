import { Pipe, PipeTransform } from '@angular/core';

const INR_DECIMAL_FORMATTER = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const INR_INTEGER_FORMATTER = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function pad2(n: number): string {
  return String(Math.trunc(n)).padStart(2, '0');
}

const SHORT_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function formatStayDateLabel(
  iso: string | null | undefined,
  placeholder = 'Add date',
): string {
  if (!iso) {
    return placeholder;
  }
  const parsed = parseLocalDate(iso);
  if (!parsed) {
    return placeholder;
  }
  return `${pad2(parsed.getDate())} ${SHORT_MONTH_NAMES[parsed.getMonth()]} ${parsed.getFullYear()}`;
}

export function formatLocalDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function formatLocalMonth(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
}

export function todayLocalIso(): string {
  return formatLocalDate(new Date());
}

export function currentMonthLocalIso(): string {
  return formatLocalMonth(new Date());
}

export function parseLocalDate(iso: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, monthIndex, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== monthIndex ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

export function addDaysLocal(isoOrDate: string | Date, deltaDays: number): string {
  const base =
    typeof isoOrDate === 'string'
      ? (parseLocalDate(isoOrDate) ?? new Date())
      : new Date(isoOrDate.getFullYear(), isoOrDate.getMonth(), isoOrDate.getDate());
  base.setDate(base.getDate() + deltaDays);
  return formatLocalDate(base);
}

export function diffDaysLocal(startIso: string, endIso: string): number {
  const start = parseLocalDate(startIso);
  const end = parseLocalDate(endIso);
  if (!start || !end) {
    return 0;
  }
  const utcStart = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
  const utcEnd = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
  return Math.round((utcEnd - utcStart) / 86_400_000);
}

export function roundInr(value: number | null | undefined): number {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 0;
  }
  const paise = Math.round((value + Math.sign(value) * Number.EPSILON) * 100);
  return paise / 100;
}

export function sumInr(...values: Array<number | null | undefined>): number {
  let totalPaise = 0;
  for (const val of values) {
    if (val !== null && val !== undefined && Number.isFinite(val)) {
      totalPaise += Math.round((val + Math.sign(val) * Number.EPSILON) * 100);
    }
  }
  return totalPaise / 100;
}

export function formatInr(
  value: number | null | undefined,
  fractionDigits: 'auto' | 0 | 2 = 'auto',
): string {
  const rounded = roundInr(value);
  const negative = rounded < 0;
  const absVal = Math.abs(rounded);
  const paise = Math.round(absVal * 100);
  const showDecimals =
    fractionDigits === 2 || (fractionDigits === 'auto' && paise % 100 !== 0);
  const formatted = showDecimals
    ? INR_DECIMAL_FORMATTER.format(absVal)
    : INR_INTEGER_FORMATTER.format(Math.round(absVal));
  return `${negative ? '-' : ''}₹${formatted}`;
}

@Pipe({
  name: 'inr',
  standalone: true,
})
export class InrCurrencyPipe implements PipeTransform {
  transform(
    value: number | null | undefined,
    fractionDigits: 'auto' | 0 | 2 = 'auto',
  ): string {
    return formatInr(value, fractionDigits);
  }
}

const LOCAL_MEDIA_URL_RE = /^https?:\/\/(?:localhost|127\.0\.0\.1):8080(\/media\/.*)$/i;

export function normalizeMediaUrl(url: string | null | undefined): string {
  if (!url) {
    return '';
  }
  const trimmed = url.trim();
  if (!trimmed) {
    return '';
  }
  const localMatch = LOCAL_MEDIA_URL_RE.exec(trimmed);
  if (localMatch) {
    return localMatch[1];
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return '';
}
