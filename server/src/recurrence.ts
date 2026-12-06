// Pure recurrence engine: due = anchor + n x interval. No database access here.
import { addDays, addMonths, endOfMonth, isoWeek, ymd, type ISODate, diffDays } from './dates.js';

export type FrequencyCode = 'D' | 'W' | 'M' | '2M' | 'Q' | '3M' | '6M' | 'A' | '2Y' | '3Y' | '5Y' | '6Y' | '10Y' | 'EVENT';

export const FREQUENCIES: Record<FrequencyCode, { label: string; months?: number; days?: number }> = {
  D: { label: 'Daily', days: 1 },
  W: { label: 'Weekly', days: 7 },
  M: { label: 'Monthly', months: 1 },
  '2M': { label: 'Every 2 months', months: 2 },
  Q: { label: 'Quarterly', months: 3 },
  '3M': { label: '3-monthly', months: 3 },
  '6M': { label: '6-monthly', months: 6 },
  A: { label: 'Annual', months: 12 },
  '2Y': { label: '2-yearly', months: 24 },
  '3Y': { label: '3-yearly', months: 36 },
  '5Y': { label: '5-yearly', months: 60 },
  '6Y': { label: '6-yearly', months: 72 },
  '10Y': { label: '10-yearly', months: 120 },
  EVENT: { label: 'Event-driven' },
};

/** Default reminder lead time (days) for "Due soon". */
export function leadDays(code: FrequencyCode): number {
  switch (code) {
    case 'D': return 0;
    case 'W': return 2;
    case 'M':
    case '2M': return 7;
    case 'Q':
    case '3M':
    case '6M': return 14;
    case 'EVENT': return 7;
    default: return 30; // A, 2Y, 3Y, 5Y, 6Y, 10Y
  }
}

export function step(anchor: ISODate, n: number, code: FrequencyCode): ISODate {
  const f = FREQUENCIES[code];
  if (f.days) return addDays(anchor, n * f.days);
  if (f.months) return addMonths(anchor, n * f.months);
  throw new Error(`Frequency ${code} has no schedule`);
}

export interface TemplateSchedule {
  frequency_code: FrequencyCode;
  anchor: 'calendar' | 'service' | 'fixed';
  fixed_month?: number | null;
  fixed_day?: number | null;
  fixed_window_days?: number | null;
  /** set when this series is an additional or site-setting cadence; prefixes the period label so series never collide */
  label_prefix?: string | null;
}

export interface Occurrence {
  due_date: ISODate;
  window_open_date: ISODate;
  period_label: string;
}

/** Window opens one interval before due (+1 day), capped at 90 days; daily = same day, weekly = 6 days. */
export function windowOpen(due: ISODate, t: TemplateSchedule): ISODate {
  if (t.anchor === 'fixed') return addDays(due, -(t.fixed_window_days ?? 30));
  const f = FREQUENCIES[t.frequency_code];
  if (f.days) return addDays(due, -(f.days - 1));
  const byInterval = addDays(step(due, -1, t.frequency_code), 1);
  const cap = addDays(due, -90);
  return byInterval > cap ? byInterval : cap;
}

export function periodLabel(due: ISODate, t: TemplateSchedule): string {
  if (t.anchor === 'service') return `${t.frequency_code}@${due}`; // rolling: label by due date
  const y = due.slice(0, 4);
  const m = Number(due.slice(5, 7));
  const p = t.label_prefix ? `${t.label_prefix}:` : '';
  switch (t.frequency_code) {
    case 'D': return p + due;
    case 'W': return p + isoWeek(due);
    case 'M': return p + due.slice(0, 7);
    case '2M': return `${p}${y}-B${Math.ceil(m / 2)}`;
    case 'Q':
    case '3M': return `${p}${y}-Q${Math.ceil(m / 3)}`;
    case '6M': return `${p}${y}-H${m <= 6 ? 1 : 2}`;
    default: return `${p}${y}`; // A and multi-year
  }
}

/** End of the calendar period that contains `d` (first due date when there is no history). */
export function endOfPeriod(d: ISODate, code: FrequencyCode, complianceYearStartMonth: number): ISODate {
  const y = Number(d.slice(0, 4));
  const m = Number(d.slice(5, 7));
  switch (code) {
    case 'D': return d;
    case 'W': {
      const dow = (new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7; // Mon=0
      return addDays(d, 6 - dow); // Sunday
    }
    case 'M': return endOfMonth(d);
    case '2M': return endOfMonth(ymd(y, Math.ceil(m / 2) * 2, 1));
    case 'Q':
    case '3M': return endOfMonth(ymd(y, Math.ceil(m / 3) * 3, 1));
    case '6M': return m <= 6 ? ymd(y, 6, 30) : ymd(y, 12, 31);
    default: {
      // Annual and multi-year: end of the site's compliance year (AU 1 Jul-30 Jun, US calendar year)
      const s = complianceYearStartMonth;
      const endYear = s === 1 ? y : m >= s ? y + 1 : y;
      return endOfMonth(ymd(endYear, s === 1 ? 12 : s - 1, 1));
    }
  }
}

function isMonthEnd(d: ISODate) {
  return endOfMonth(d) === d;
}

export interface PlanInput {
  template: TemplateSchedule;
  from: ISODate; // usually today
  to: ISODate; // horizon, usually from + 12 months
  lastCompletedOn?: ISODate | null; // service anchor
  complianceYearStartMonth: number;
}

/**
 * Occurrences due in [from, to] (service tasks may also return one overdue occurrence before `from`).
 * - calendar: periods ending at month ends (or day/week); first due = end of current period.
 * - service: last completion + n x interval; without history behaves like calendar for the first due.
 * - fixed: statutory month/day each year.
 */
export function plan(input: PlanInput): Occurrence[] {
  const { template: t, from, to } = input;
  if (t.frequency_code === 'EVENT') return [];
  const out: Occurrence[] = [];
  const push = (due: ISODate) => out.push({ due_date: due, window_open_date: windowOpen(due, t), period_label: periodLabel(due, t) });

  if (t.anchor === 'fixed') {
    if (!t.fixed_month || !t.fixed_day) throw new Error('fixed anchor needs month/day');
    let y = Number(from.slice(0, 4));
    let due = ymd(y, t.fixed_month, t.fixed_day);
    if (due < from) due = ymd(++y, t.fixed_month, t.fixed_day);
    for (let n = 0; ; n++) {
      const d = step(due, n, t.frequency_code);
      if (d > to) break;
      push(d);
    }
    return out;
  }

  let anchor: ISODate;
  let startN: number;
  if (t.anchor === 'service' && input.lastCompletedOn) {
    anchor = input.lastCompletedOn;
    startN = 1;
  } else {
    anchor = endOfPeriod(from, t.frequency_code, input.complianceYearStartMonth);
    startN = 0;
  }
  const keepMonthEnd = t.anchor !== 'service' && isMonthEnd(anchor) && !FREQUENCIES[t.frequency_code].days;
  for (let n = startN; n < 5000; n++) {
    let d = step(anchor, n, t.frequency_code);
    if (keepMonthEnd) d = endOfMonth(d);
    if (d > to) break;
    // service tasks: keep at most one overdue occurrence before `from`
    if (d < from) {
      const next = step(anchor, n + 1, t.frequency_code);
      if (next < from) continue;
    }
    push(d);
  }
  return out;
}

export function horizon(from: ISODate, months = 12): ISODate {
  return addDays(addMonths(from, months), -1);
}

export type DisplayStatus =
  | 'Pending configuration' | 'Not started' | 'Open' | 'Due soon' | 'In progress' | 'Awaiting evidence' | 'Awaiting approval'
  | 'Overdue' | 'Done' | 'Not applicable' | 'Superseded';

export interface StatusInput {
  state: string;
  due_date: ISODate;
  window_open_date: ISODate;
  frequency_code: FrequencyCode;
  evidence_count?: number;
  evidence_min?: number;
}

/** Display status from stored workflow state + today. Overdue = the day after the due date. */
export function displayStatus(i: StatusInput, today: ISODate): DisplayStatus {
  if (['Done', 'Not applicable', 'Superseded', 'Awaiting approval', 'Pending configuration'].includes(i.state)) {
    return i.state as DisplayStatus;
  }
  if (today > i.due_date) return 'Overdue';
  if (i.state === 'In progress') {
    return (i.evidence_count ?? 0) < (i.evidence_min ?? 0) ? 'Awaiting evidence' : 'In progress';
  }
  if (today < i.window_open_date) return 'Not started';
  if (diffDays(i.due_date, today) <= leadDays(i.frequency_code)) return 'Due soon';
  return 'Open';
}

export const ESCALATION_DAYS = 7;
export function isEscalated(status: DisplayStatus, statutory: boolean, due: ISODate, today: ISODate) {
  return status === 'Overdue' && statutory && diffDays(today, due) > ESCALATION_DAYS;
}

// ---- asset condition expressions: flag names, !, &&, ||, parentheses ----
export function evalCondition(expr: string | null | undefined, flags: Record<string, boolean>): boolean {
  if (!expr || !expr.trim()) return true;
  const tokens = expr.match(/\(|\)|&&|\|\||!|[A-Za-z_][A-Za-z0-9_]*/g) ?? [];
  let i = 0;
  const peek = () => tokens[i];
  const next = () => tokens[i++];
  const parseOr = (): boolean => {
    let v = parseAnd();
    while (peek() === '||') { next(); const r = parseAnd(); v = v || r; }
    return v;
  };
  const parseAnd = (): boolean => {
    let v = parseNot();
    while (peek() === '&&') { next(); const r = parseNot(); v = v && r; }
    return v;
  };
  const parseNot = (): boolean => {
    if (peek() === '!') { next(); return !parseNot(); }
    if (peek() === '(') { next(); const v = parseOr(); if (next() !== ')') throw new Error(`Bad condition: ${expr}`); return v; }
    const tok = next();
    if (!tok || !/^[A-Za-z_]/.test(tok)) throw new Error(`Bad condition: ${expr}`);
    return !!flags[tok];
  };
  const v = parseOr();
  if (i !== tokens.length) throw new Error(`Bad condition: ${expr}`);
  return v;
}
