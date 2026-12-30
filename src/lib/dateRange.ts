/**
 * Named date ranges for the stats pages, in UTC `YYYY-MM-DD` strings.
 *
 * Dependency-free so server pages, queries and client components can share it.
 */

const DAY_MS = 86_400_000;

export interface DateRange {
  startDate?: string;
  endDate?: string;
}

/** A range with both ends known, inclusive. */
export interface DateSpan {
  start: string;
  end: string;
}

export function utcToday(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Days from `start` to `end`, counting both ends. */
export function spanDays({ start, end }: DateSpan): number {
  return Math.round((Date.parse(end) - Date.parse(start)) / DAY_MS) + 1;
}

/** The same calendar date in another year; Feb 29 becomes Feb 28. */
function addYears(date: string, years: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year + years, month, 0)).getUTCDate();
  return new Date(Date.UTC(year + years, month - 1, Math.min(day, lastDay)))
    .toISOString()
    .slice(0, 10);
}

/** The same day in another month, or that month's last day if it is shorter. */
function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return utcToday(
    new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay))),
  );
}

/** Convert a named range into start/end dates. Unknown names are unbounded. */
export function buildRangeDates(
  range: string | undefined,
  today: string = utcToday(),
): DateRange {
  const [year, month] = today.split("-").map(Number);
  const firstOfMonth = (offset: number) =>
    utcToday(new Date(Date.UTC(year, month - 1 + offset, 1)));
  // Weeks start on Monday.
  const monday = addDays(
    today,
    -((new Date(Date.parse(today)).getUTCDay() + 6) % 7),
  );

  switch (range) {
    case "This Week":
      return { startDate: monday };
    case "Last Week":
      return { startDate: addDays(monday, -7), endDate: addDays(monday, -1) };
    case "This Month":
      return { startDate: firstOfMonth(0) };
    case "Last Month":
      return {
        startDate: firstOfMonth(-1),
        endDate: addDays(firstOfMonth(0), -1),
      };
    case "Last 30 Days":
      return { startDate: addDays(today, -30) };
    case "Last 90 Days":
      return { startDate: addDays(today, -90) };
    case "Last 180 Days":
      return { startDate: addDays(today, -180) };
    case "Last 12 Months":
      return { startDate: addDays(addYears(today, -1), 1) };
    case "YTD":
      return { startDate: `${year}-01-01` };
    case "Prior Year":
      return { startDate: `${year - 1}-01-01`, endDate: `${year - 1}-12-31` };
    default:
      return {};
  }
}

/* ------------------------------------------------------------------ */
/* Periods offered on the Nation, Sector, Territory and Area pages     */
/* ------------------------------------------------------------------ */

export const ORG_PERIODS = [
  { range: "Last 30 Days", label: "30 days" },
  { range: "Last 90 Days", label: "90 days" },
  { range: "Last 180 Days", label: "6 months" },
  { range: "YTD", label: "Year to date" },
  { range: "Last 12 Months", label: "12 months" },
  { range: "All History", label: "All time" },
] as const;

export type OrgPeriod = (typeof ORG_PERIODS)[number]["range"];

export const DEFAULT_ORG_PERIOD: OrgPeriod = "Last 12 Months";

/** Read the period from the URL; anything unrecognized gets the default. */
export function parseOrgPeriod(value: string | string[] | undefined) {
  const range = Array.isArray(value) ? value[0] : value;
  return (
    ORG_PERIODS.find((period) => period.range === range)?.range ??
    DEFAULT_ORG_PERIOD
  );
}

export interface PeriodSpans {
  /** Null for all time. */
  current: DateSpan | null;
  /** The period to compare with. Null for all time. */
  prior: DateSpan | null;
}

/**
 * The selected period and the one before it. Year to date compares with the
 * same dates last year; everything else with the period immediately before.
 */
export function orgPeriodSpans(
  period: OrgPeriod,
  today: string = utcToday(),
): PeriodSpans {
  const { startDate: start } = buildRangeDates(period, today);
  if (!start) return { current: null, prior: null };
  const current = { start, end: today };
  if (period === "YTD")
    return {
      current,
      prior: { start: addYears(start, -1), end: addYears(today, -1) },
    };
  const end = addDays(start, -1);
  return {
    current,
    prior: {
      start:
        period === "Last 12 Months"
          ? addYears(start, -1)
          : addDays(start, -spanDays(current)),
      end,
    },
  };
}

/**
 * Query string (with `?`, or empty) that carries a period to another stats
 * page. Region, AO and PAX pages default to all time and the org pages to 12
 * months, so each omits a different value.
 */
export function periodQuery(period: OrgPeriod, target: "org" | "detail") {
  const omit: OrgPeriod = target === "org" ? DEFAULT_ORG_PERIOD : "All History";
  return period === omit ? "" : `?${new URLSearchParams({ range: period })}`;
}

/* ------------------------------------------------------------------ */
/* Date filters on the Region, AO and PAX pages                        */
/* ------------------------------------------------------------------ */

/** The dates a page's filters cover, and the dates to compare them with. */
export interface FilterWindow {
  /** Null when the filters have no start: everything up to `end`. */
  start: string | null;
  end: string;
  /** Null without a start, or while a short range is still filling up. */
  prior: DateSpan | null;
}

/**
 * Workouts are often logged a day or more late, so a range that runs up to
 * today and is shorter than this always looks like a drop.
 */
const MIN_OPEN_RANGE_DAYS = 14;

function isDate(value: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    addDays(value, 0) === value
  );
}

/** The period to compare with a named range. */
function priorSpan(range: string | undefined, { start, end }: DateSpan) {
  switch (range) {
    case "This Week":
    case "Last Week":
      return { start: addDays(start, -7), end: addDays(end, -7) };
    case "This Month":
      return { start: addMonths(start, -1), end: addMonths(end, -1) };
    case "Last Month":
      return { start: addMonths(start, -1), end: addDays(start, -1) };
    case "YTD":
    case "Prior Year":
      return { start: addYears(start, -1), end: addYears(end, -1) };
    case "Last 12 Months":
      return { start: addYears(start, -1), end: addDays(start, -1) };
    default:
      return {
        start: addDays(start, -spanDays({ start, end })),
        end: addDays(start, -1),
      };
  }
}

/**
 * Resolve date filters the way the page queries do: an explicit date wins over
 * the named range. Returns null when the dates are malformed or cover nothing,
 * so the result is always safe to write into SQL.
 */
export function filterWindow(
  { range, startDate, endDate }: DateRange & { range?: string },
  today: string = utcToday(),
): FilterWindow | null {
  const named = buildRangeDates(range, today);
  const start = startDate || named.startDate || null;
  const until = endDate || named.endDate || today;
  if ((start && !isDate(start)) || !isDate(until)) return null;
  const end = until < today ? until : today;
  if (!start) return { start, end, prior: null };
  if (start > end) return null;
  if (end === today && spanDays({ start, end }) < MIN_OPEN_RANGE_DAYS)
    return { start, end, prior: null };
  const custom = Boolean(startDate || endDate);
  return {
    start,
    end,
    prior: priorSpan(custom ? undefined : range, { start, end }),
  };
}
