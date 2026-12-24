/** Day grouping and field sizing for Twitch pages. Pure functions (viewer's local time zone). */

type DateLike = string | number | Date | null | undefined;

const toDate = (value: DateLike): Date | null => {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const startOfDay = (date: Date): number => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/** Local calendar day as `2026-12-24`; empty for a missing date. */
export function dayKey(value: DateLike): string {
  const date = toDate(value);
  if (!date) return '';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export interface DayHeading {
  /** "Today", "Yesterday" or the full date. */
  label: string;
  /** The full date again, only when `label` is relative. */
  detail: string | null;
}

/** Heading for a day of a log: "Today" + "Thursday, December 24", or just the date. */
export function describeDay(value: DateLike, now: number = Date.now(), locale?: string): DayHeading {
  const date = toDate(value);
  if (!date) return { label: 'Unknown date', detail: null };
  const today = new Date(now);
  const full = date.toLocaleDateString(locale, {
    weekday: 'long', month: 'long', day: 'numeric',
    ...(date.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }),
  });
  // Rounded, so a 23 or 25 hour day (clock changes) still counts as one day.
  const daysAgo = Math.round((startOfDay(today) - startOfDay(date)) / 86_400_000);
  if (daysAgo === 0) return { label: 'Today', detail: full };
  if (daysAgo === 1) return { label: 'Yesterday', detail: full };
  return { label: full, detail: null };
}

export interface DayGroup<T> {
  key: string;
  at: DateLike;
  items: T[];
}

/** Splits an already ordered list into runs of the same local day, keeping the order. */
export function groupByDay<T>(items: readonly T[], at: (item: T) => DateLike): DayGroup<T>[] {
  const groups: DayGroup<T>[] = [];
  for (const item of items) {
    const value = at(item);
    const key = dayKey(value);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(item);
    else groups.push({ key, at: value, items: [item] });
  }
  return groups;
}

/** "4:24 PM" (or 16:24, by locale). */
export function formatTime(value: DateLike, locale?: string): string {
  const date = toDate(value);
  return date ? date.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' }) : '';
}

/** "Dec 24, 2026", for columns where the time of day is noise. */
export function formatDate(value: DateLike, locale?: string): string {
  const date = toDate(value);
  return date ? date.toLocaleDateString(locale, { dateStyle: 'medium' }) : '';
}

/** How many characters a number field must show: the digits of its limits, plus decimals and a sign. */
export function amountChars(min: number | undefined, max: number | undefined, step?: number | string): number {
  const digits = (value: number | undefined) => (value === undefined ? 0 : String(Math.trunc(Math.abs(value))).length);
  const decimals = typeof step === 'number' && !Number.isInteger(step) ? (String(step).split('.')[1]?.length ?? 0) + 1 : 0;
  const sign = min !== undefined && min < 0 ? 1 : 0;
  return Math.max(2, max === undefined ? 6 : Math.max(digits(min), digits(max))) + decimals + sign;
}
