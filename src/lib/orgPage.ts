/**
 * Shapes and rules shared by the Nation, Sector, Territory and Area pages.
 *
 * Pure and client-safe. The data is loaded in `lib/bq/org-page.ts`.
 */
import type { OrgPeriod } from "@/lib/dateRange";

export type OrgScope =
  | { level: "nation" }
  | { level: "sector" | "territory" | "area"; id: number };

/** A number for the period, with like-for-like values to compare. */
export interface Metric {
  /** Not named `value`: `normalizeDeep` unwraps objects that have that key. */
  total: number | null;
  /** Both from regions that logged throughout the two periods. */
  likeCurrent: number | null;
  likePrior: number | null;
}

export interface OrgHeadline {
  posts: Metric;
  uniquePax: Metric;
  uniqueQs: Metric;
  fngs: Metric;
  workouts: Metric;
  /** Always the last 30 days, whatever the period. */
  activePax: number;
}

export type ChildLevel = "sector" | "territory" | "area" | "region";

/** Why a row has no percentage: it only started logging recently. */
export type LoggingHistory = "new" | "partial" | "full";

export interface OrgBreakdownRow {
  /** Null groups workouts whose region has no org at this level. */
  id: number | null;
  name: string;
  aos: number;
  workouts: number;
  posts: Metric;
  uniquePax: number;
  uniqueQs: number;
  fngs: number;
  history: LoggingHistory | null;
}

export interface OrgBreakdown {
  level: ChildLevel;
  rows: OrgBreakdownRow[];
}

export const TREND_METRICS = [
  { key: "posts", label: "Posts" },
  { key: "uniquePax", label: "Unique PAX" },
  { key: "uniqueQs", label: "Unique Qs" },
  { key: "fngs", label: "FNGs" },
] as const;

export type TrendMetric = (typeof TREND_METRICS)[number]["key"];
export type TrendValues = Record<TrendMetric, number>;

export interface TrendPoint {
  /** First day of the bucket. */
  date: string;
  /** Covers only the compared regions when there is a prior value. */
  current: TrendValues;
  prior: TrendValues | null;
}

/** `fourWeeks` suits one PAX, whose weekly counts are too small to read. */
export type TrendUnit = "day" | "week" | "fourWeeks" | "month";

export interface OrgTrend {
  unit: TrendUnit;
  points: TrendPoint[];
}

export interface OrgCelebrate {
  /** Empty for all time, which has nothing to compare with. */
  growing: { id: number; name: string; change: number }[];
  newRegionCount: number;
  newRegions: { id: number; name: string; firstDate: string }[];
  newAoCount: number;
  newAos: { id: number; name: string; regionName: string; firstDate: string }[];
}

export interface OrgFootprint {
  activeRegions: number;
  activeAos: number;
  /** Nation only: regions marked active, and how many of them logged here. */
  coverage: { logging: number; total: number } | null;
  /** Workouts by weekday, Sunday first. */
  weekdays: number[];
  types: { name: string; workouts: number }[];
  firstF: number;
  secondF: number;
  thirdF: number;
}

export interface StrugglingRegion {
  id: number;
  name: string;
  /** Percent change in posts, when that is a reason. */
  postsChange: number | null;
  /** Last workout logged, when the region has gone quiet. */
  quietSince: string | null;
  /** Share of workouts led by the three busiest Qs, when that is a reason. */
  topQShare: number | null;
  /** FNGs in the last 12 months, when that is a reason. */
  fewFngs: number | null;
}

export interface OrgHealth {
  struggling: StrugglingRegion[];
  kotter: { status: string; pax: number }[];
  newPax: { total: number; cameBack: number };
}

export interface OrgPageData {
  period: OrgPeriod;
  /**
   * Regions that logged throughout both periods, which every percentage covers.
   * Null when nothing is compared (all time, or the BigQuery fallback).
   */
  comparedRegions: number | null;
  headline: OrgHeadline;
  breakdowns: OrgBreakdown[];
  /** The sections below need DuckDB and are null on the BigQuery fallback. */
  trend: OrgTrend | null;
  celebrate: OrgCelebrate | null;
  footprint: OrgFootprint | null;
  health: OrgHealth | null;
}

/** Percent change, or null when there is nothing fair to compare. */
export function percentChange({
  likeCurrent,
  likePrior,
}: Metric): number | null {
  if (likeCurrent === null || !likePrior) return null;
  return ((likeCurrent - likePrior) / likePrior) * 100;
}

/* ------------------------------------------------------------------ */
/* Struggling regions                                                  */
/* ------------------------------------------------------------------ */

/** Every threshold in one place. Signals always cover the last 12 months. */
export const HEALTH_RULES = {
  /** Posts down this much or more, like-for-like. */
  postsDownPercent: 20,
  /** No workouts logged for at least this many days. */
  quietDays: 30,
  /** Fewer workouts than this in 24 months were a trial, not a region. */
  minQuietWorkouts: 10,
  /** Three PAX led at least this share of workouts. */
  topQShare: 0.5,
  /** Fewer FNGs than this per 100 workouts. */
  fngsPer100Workouts: 2,
  /** Regions below this are too small to judge on Qs or FNGs. */
  minWorkouts: 50,
} as const;

/** One region's last 12 months, as read from DuckDB. */
export interface RegionHealthRow {
  id: number;
  name: string;
  last_date: string;
  days_since_last: number;
  /** Workouts in the last 24 months. */
  logged_workouts: number;
  workouts: number;
  posts: number;
  prior_posts: number;
  /** Logged throughout both periods. */
  eligible: boolean;
  fngs: number;
  top_q_share: number | null;
}

/**
 * Only falling posts or silence put a region on the list. Q load and few FNGs
 * add context to a listed region but never list one by themselves.
 */
export function strugglingRegions(
  rows: readonly RegionHealthRow[],
): StrugglingRegion[] {
  const listed = rows.flatMap((row): StrugglingRegion[] => {
    const quiet =
      row.days_since_last >= HEALTH_RULES.quietDays &&
      row.logged_workouts >= HEALTH_RULES.minQuietWorkouts;
    const change =
      row.eligible && row.prior_posts > 0
        ? ((row.posts - row.prior_posts) / row.prior_posts) * 100
        : null;
    const down = change !== null && change <= -HEALTH_RULES.postsDownPercent;
    if (!quiet && !down) return [];

    const judged = row.workouts >= HEALTH_RULES.minWorkouts;
    return [
      {
        id: row.id,
        name: row.name,
        postsChange: down ? change : null,
        quietSince: quiet ? row.last_date : null,
        topQShare:
          judged &&
          row.top_q_share !== null &&
          row.top_q_share >= HEALTH_RULES.topQShare
            ? row.top_q_share
            : null,
        fewFngs:
          judged &&
          row.fngs * 100 < HEALTH_RULES.fngsPer100Workouts * row.workouts
            ? row.fngs
            : null,
      },
    ];
  });
  // Steepest drop first; quiet regions without a fair comparison last.
  return listed.sort(
    (a, b) =>
      (a.postsChange ?? 0) - (b.postsChange ?? 0) ||
      a.name.localeCompare(b.name),
  );
}
