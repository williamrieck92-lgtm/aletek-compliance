const env = (): Record<string, string | undefined> => (globalThis as any).process?.env ?? {};
// Date-only helpers. All dates are ISO 'YYYY-MM-DD' strings, interpreted as calendar dates (no time zone).

export type ISODate = string;

export function parse(d: ISODate): Date {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, day));
}

export function fmt(d: Date): ISODate {
  return d.toISOString().slice(0, 10);
}

export function addDays(d: ISODate, n: number): ISODate {
  const x = parse(d);
  x.setUTCDate(x.getUTCDate() + n);
  return fmt(x);
}

/** Adds months, clamping to the last day of the target month (31 Jan + 1M = 28/29 Feb). */
export function addMonths(d: ISODate, n: number): ISODate {
  const [y, m, day] = d.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  const ty = Math.floor(total / 12);
  const tm = total % 12;
  const last = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  return fmt(new Date(Date.UTC(ty, tm, Math.min(day, last))));
}

export function endOfMonth(d: ISODate): ISODate {
  const [y, m] = d.split('-').map(Number);
  return fmt(new Date(Date.UTC(y, m, 0)));
}

export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((parse(a).getTime() - parse(b).getTime()) / 86400000);
}

export function ymd(y: number, m: number, d: number): ISODate {
  return fmt(new Date(Date.UTC(y, m - 1, d)));
}

/** ISO week label, e.g. 2026-W05 */
export function isoWeek(d: ISODate): string {
  const x = parse(d);
  const dayNum = (x.getUTCDay() + 6) % 7;
  x.setUTCDate(x.getUTCDate() - dayNum + 3);
  const weekYear = x.getUTCFullYear();
  const firstThursday = new Date(Date.UTC(weekYear, 0, 4));
  const week = 1 + Math.round(((x.getTime() - firstThursday.getTime()) / 86400000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
  return `${weekYear}-W${String(week).padStart(2, '0')}`;
}

export function todayISO(): ISODate {
  return env().TODAY || new Date().toISOString().slice(0, 10);
}

export function minDate(a: ISODate, b: ISODate) {
  return a < b ? a : b;
}
export function maxDate(a: ISODate, b: ISODate) {
  return a > b ? a : b;
}
