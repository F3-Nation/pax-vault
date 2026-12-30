/**
 * Shapes and rules for the trend sections of the Region, AO and PAX pages.
 *
 * Pure and client-safe. The data is loaded in `lib/bq/detail-trends.ts`. The
 * sections follow the page's own filters, unlike the Nation, Sector, Territory
 * and Area pages, which have time buttons.
 */
import {
  addDays,
  filterWindow,
  spanDays,
  type DateSpan,
  type FilterWindow,
} from "@/lib/dateRange";
import type { StatsFilters } from "@/lib/filters";
import type { TrendUnit } from "@/lib/orgPage";
import { formatDate, formatNumber } from "@/lib/utils";

export type DetailScope = { level: "region" | "ao" | "pax"; id: number };

const GROUP_METRICS = [
  { key: "posts", label: "Posts" },
  { key: "uniquePax", label: "Unique PAX" },
  { key: "uniqueQs", label: "Unique Qs" },
  { key: "fngs", label: "FNGs" },
  { key: "workouts", label: "Workouts" },
] as const;

export const DETAIL_METRICS = {
  region: GROUP_METRICS,
  ao: GROUP_METRICS,
  pax: [
    { key: "posts", label: "Posts" },
    { key: "qs", label: "Qs" },
    { key: "aos", label: "AOs visited" },
  ],
} as const satisfies Record<
  DetailScope["level"],
  readonly { key: string; label: string }[]
>;

/** One number per metric key. */
export type MetricValues = Record<string, number>;

export interface DetailTrendPoint {
  date: string;
  current: MetricValues;
  prior: MetricValues | null;
}

/** One AO of a region: posts now and in the period before. */
export interface AoPosts {
  /** 0 stands for workouts without an AO, as in the AO breakdown. */
  id: number;
  posts: number;
  workouts: number;
  priorPosts: number;
  priorWorkouts: number;
  /** Null when nothing is compared. "new" opened within the period. */
  history: "full" | "new" | "partial" | null;
}

export interface NamedAo {
  id: number;
  name: string;
}

export interface NewAos {
  count: number;
  /** Newest first, and only the first few. */
  aos: (NamedAo & { firstDate: string })[];
}

export interface AoSignal extends NamedAo {
  /** Percent change in posts, when that is the reason. */
  postsChange: number | null;
  /** Last workout logged, when the AO has gone quiet. */
  quietSince: string | null;
}

export interface DetailHealth {
  period: string;
  priorPeriod: string;
  /** Null on the AO page. */
  aos: AoSignal[] | null;
  /** Share of workouts led by the three busiest Qs; null when too few. */
  topQShare: number | null;
  newPax: { total: number; cameBack: number };
}

export interface DetailTrends {
  /** The dates covered, as used mid-sentence: "the last 90 days". */
  period: string;
  /** Null when there is no earlier period to compare with. */
  priorPeriod: string | null;
  totals: MetricValues;
  /** Null when nothing is compared; `notCompared` says why. */
  prior: MetricValues | null;
  notCompared: "all-time" | "filling-up" | "short-history" | null;
  unit: TrendUnit;
  points: DetailTrendPoint[];
  /** Region only. */
  aoPosts: AoPosts[] | null;
  growing: (NamedAo & { change: number })[];
  /** Region: opened. PAX: posted there for the first time. */
  newAos: NewAos;
  /** What `newAos` covers. All time has no start, so it uses a year. */
  newSince: string;
  health: DetailHealth | null;
}

/* ------------------------------------------------------------------ */
/* Period names                                                        */
/* ------------------------------------------------------------------ */

const NAMED: Record<string, [current: string, prior: string]> = {
  "This Week": ["this week", "the same days last week"],
  "Last Week": ["last week", "the week before"],
  "This Month": ["this month", "the same dates last month"],
  "Last Month": ["last month", "the month before"],
  "Last 30 Days": ["the last 30 days", "the 30 days before"],
  "Last 90 Days": ["the last 90 days", "the 90 days before"],
  "Last 180 Days": ["the last 180 days", "the 180 days before"],
  "Last 12 Months": ["the last 12 months", "the 12 months before"],
  YTD: ["this year", "the same dates last year"],
  "Prior Year": ["last year", "the year before"],
};

const day = (date: string) => formatDate(date, "M D Y");

/** Names for the filtered dates and the ones before, used mid-sentence. */
export function windowLabels(
  filters: Pick<StatsFilters, "range" | "startDate" | "endDate">,
  { start, end, prior }: FilterWindow,
): { period: string; priorPeriod: string | null } {
  if (!start)
    return {
      period: filters.endDate ? `all time up to ${day(end)}` : "all time",
      priorPeriod: null,
    };
  const named =
    filters.startDate || filters.endDate ? undefined : NAMED[filters.range!];
  const days = spanDays({ start, end });
  const [period, before] = named ?? [
    days === 1 ? day(start) : `${day(start)} to ${day(end)}`,
    days === 1 ? "the day before" : `the ${formatNumber(days)} days before`,
  ];
  return { period, priorPeriod: prior && before };
}

/* ------------------------------------------------------------------ */
/* Chart buckets                                                       */
/* ------------------------------------------------------------------ */

export const UNIT_DAYS = { day: 1, week: 7, fourWeeks: 28 } as const;

/** Beyond this, weekly points crowd the chart and calendar months read better. */
const MAX_WEEKLY_DAYS = 549;

export function detailTrendUnit(
  level: DetailScope["level"],
  { start, end }: FilterWindow,
): TrendUnit {
  const days = start ? spanDays({ start, end }) : Infinity;
  if (days > MAX_WEEKLY_DAYS) return "month";
  if (level === "pax" && days >= 180) return "fourWeeks";
  // Only a region has workouts on most days; elsewhere days are mostly zeros.
  return level === "region" && days <= 45 ? "day" : "week";
}

/** Day by day, this month's weekdays do not line up with last month's. */
export const canCompareUnit = (unit: TrendUnit) =>
  unit === "week" || unit === "fourWeeks";

/* ------------------------------------------------------------------ */
/* Health                                                              */
/* ------------------------------------------------------------------ */

/** Every AO threshold in one place. */
export const AO_RULES = {
  /** Posts down this much or more. */
  postsDownPercent: 20,
  /** Ignore changes from fewer posts than this. */
  minPriorPosts: 50,
  /** Workouts multiplying this fast means logging caught up, not growth. */
  maxWorkoutGrowth: 3,
  /** No workouts for this many days, but not so many that it is old news. */
  quietDays: 30,
  forgottenDays: 180,
  /** Met in at least this many of the 12 weeks up to its last workout. */
  regularWeeks: 8,
  /** Fewer workouts than this say little about who leads. */
  minWorkoutsForQs: 20,
  /** Health needs at least this long a period to tell a trend from a blip. */
  minHealthDays: 90,
} as const;

/**
 * Health follows the filtered dates when they are long enough. All time and
 * short ranges use the 12 months up to the same end date instead.
 */
export function healthWindow(
  filters: Pick<StatsFilters, "range" | "startDate" | "endDate">,
  window: FilterWindow,
  today: string,
): { current: DateSpan; prior: DateSpan; period: string; priorPeriod: string } {
  const { start, end, prior } = window;
  if (
    start &&
    prior &&
    spanDays({ start, end }) >= AO_RULES.minHealthDays &&
    spanDays({ start, end }) <= MAX_WEEKLY_DAYS
  ) {
    const labels = windowLabels(filters, window);
    return {
      current: { start, end },
      prior,
      period: labels.period,
      priorPeriod: labels.priorPeriod!,
    };
  }
  const year = filterWindow({ range: "Last 12 Months" }, end)!;
  return {
    current: { start: year.start!, end },
    prior: year.prior!,
    period:
      end === today ? "the last 12 months" : `the 12 months up to ${day(end)}`,
    priorPeriod: "the 12 months before",
  };
}

/** One AO's workouts, as read from DuckDB. */
export interface AoHealthRow extends AoPosts, NamedAo {
  lastDate: string;
  daysSinceLast: number;
  /** Weeks with a workout, of the 12 up to the last one. */
  recentWeeks: number;
}

export function percent(current: number, prior: number): number | null {
  return prior > 0 ? ((current - prior) / prior) * 100 : null;
}

export function fastestGrowing<T extends AoPosts & NamedAo>(
  rows: readonly T[],
  limit: number,
): (NamedAo & { change: number })[] {
  return rows
    .filter(
      (row) =>
        row.id !== 0 &&
        row.history === "full" &&
        row.priorPosts >= AO_RULES.minPriorPosts &&
        row.posts > row.priorPosts &&
        row.workouts <= row.priorWorkouts * AO_RULES.maxWorkoutGrowth,
    )
    .map(({ id, name, posts, priorPosts }) => ({
      id,
      name,
      change: percent(posts, priorPosts)!,
    }))
    .sort((a, b) => b.change - a.change || a.id - b.id)
    .slice(0, limit);
}

/** AOs with a steep drop in posts, or that met regularly and then stopped. */
export function aoSignals(rows: readonly AoHealthRow[]): AoSignal[] {
  return rows
    .flatMap((row): AoSignal[] => {
      const quiet =
        row.daysSinceLast >= AO_RULES.quietDays &&
        row.daysSinceLast <= AO_RULES.forgottenDays &&
        row.recentWeeks >= AO_RULES.regularWeeks;
      const change =
        row.history === "full" && row.priorPosts >= AO_RULES.minPriorPosts
          ? percent(row.posts, row.priorPosts)
          : null;
      // An AO that closed long ago has "fallen" too, but nobody can act on it.
      const down =
        change !== null &&
        change <= -AO_RULES.postsDownPercent &&
        row.daysSinceLast <= AO_RULES.forgottenDays;
      if (!quiet && !down) return [];
      return [
        {
          id: row.id,
          name: row.name,
          postsChange: down ? change : null,
          quietSince: quiet ? row.lastDate : null,
        },
      ];
    })
    .sort(
      (a, b) =>
        (a.postsChange ?? 0) - (b.postsChange ?? 0) ||
        a.name.localeCompare(b.name),
    );
}

/** First day of the month after `month`, both as `YYYY-MM-01`. */
export const nextMonth = (month: string) =>
  `${addDays(month, 31).slice(0, 7)}-01`;
