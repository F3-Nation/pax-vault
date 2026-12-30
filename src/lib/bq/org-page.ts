/**
 * Data for the Nation, Sector, Territory and Area pages.
 *
 * Two DuckDB queries: one for the selected period, one for the health section,
 * which always covers the last 12 months. Attendance comes from the flat
 * `pv_attendance` (no-shows already removed), which is several times faster
 * than unnesting `pv_events.attendance` at Nation scale.
 *
 * Every value written into the SQL is a number or a date built here, never
 * user input.
 */
import {
  addDays,
  orgPeriodSpans,
  spanDays,
  utcToday,
  type DateSpan,
  type OrgPeriod,
  type PeriodSpans,
} from "@/lib/dateRange";
import { getDuckDbRuntime } from "@/lib/duckdb/factory";
import {
  DuckDbQueryAdapter,
  selectDuckDbOrLegacy,
  type DuckDbCapability,
} from "@/lib/duckdb/query";
import { DuckDbDependencyError } from "@/lib/duckdb/errors";
import {
  strugglingRegions,
  type ChildLevel,
  type Metric,
  type OrgBreakdown,
  type OrgBreakdownRow,
  type OrgCelebrate,
  type OrgHealth,
  type OrgPageData,
  type OrgScope,
  type OrgTrend,
  type RegionHealthRow,
  type TrendUnit,
  type TrendValues,
} from "@/lib/orgPage";
import type { SectorAreaBreakdown, SectorSummary } from "@/lib/types";
import { getPageData as getAreaPage } from "./areas";
import { COUNTED_PAX_SQL } from "./duckdb-stats";
import { getPageData as getSectorPage } from "./sectors";
import { getPageData as getTerritoryPage } from "./territories";

const CHILD_LEVELS: Record<OrgScope["level"], ChildLevel[]> = {
  nation: ["sector"],
  sector: ["territory", "area"],
  territory: ["area"],
  area: ["region"],
};

export const ORG_CAPABILITY = {
  nation: "stats_nation",
  sector: "stats_sector",
  territory: "stats_territory",
  area: "stats_area",
} as const satisfies Record<OrgScope["level"], DuckDbCapability>;

const LIST_LIMIT = 5;
/** Ignore growth from a tiny base when naming the fastest growing regions. */
const MIN_PRIOR_POSTS = 100;
/** Workouts multiplying this fast means logging caught up, not growth. */
const MAX_WORKOUT_GROWTH = 3;
/** A one-off or test entry does not make a new region or AO. */
const MIN_NEW_WORKOUTS = 3;
/** Share of the prior period's weeks a region must have logged in. */
const MIN_WEEKS_LOGGED = 0.75;

export async function getOrgPageData(
  scope: OrgScope,
  period: OrgPeriod,
  userIdentifier?: string,
): Promise<OrgPageData> {
  return selectDuckDbOrLegacy({
    capability: ORG_CAPABILITY[scope.level],
    env: process.env,
    duckdb: () => getOrgPageDataDuckDb(scope, period),
    legacy: () => getOrgPageDataLegacy(scope, period, userIdentifier),
  });
}

/* ------------------------------------------------------------------ */
/* DuckDB                                                              */
/* ------------------------------------------------------------------ */

function scopeSql(scope: OrgScope): string {
  return scope.level === "nation"
    ? "TRUE"
    : `${scope.level}_org_id = ${Number(scope.id)}`;
}

export function between(
  { start, end }: DateSpan,
  column = "event_date",
): string {
  return `${column} BETWEEN DATE '${start}' AND DATE '${end}'`;
}

/**
 * Aggregate condition for a region that logged throughout the prior period:
 * around its start, and in at least three quarters of its weeks. Only these
 * are compared, so a region joining PAX Vault never reads as growth.
 */
export function loggedThroughout(prior: DateSpan): string {
  const after = Math.min(30, Math.floor(spanDays(prior) / 4));
  const start = between({
    start: addDays(prior.start, -30),
    end: addDays(prior.start, after),
  });
  // A period shorter than a week has no whole weeks to count.
  const weeks = Math.floor(spanDays(prior) / 7);
  const week = `datediff('day', event_date, DATE '${prior.end}') // 7`;
  return `COALESCE(bool_or(${start}), FALSE)
      AND count(DISTINCT ${week}) FILTER (
        WHERE ${between(prior)} AND ${week} < ${weeks}
      ) >= ${Math.ceil(weeks * MIN_WEEKS_LOGGED)}`;
}

/**
 * Shared CTEs: `ev` holds both periods' workouts with `cur` marking the
 * selected one, `regions` when each region started logging, and `present` one
 * row per PAX per workout.
 */
function periodCtes(
  scope: OrgScope,
  { current, prior }: PeriodSpans,
  today: string,
): string {
  const where = scopeSql(scope);
  const inCurrent = current ? between(current) : "TRUE";
  const dates = prior ? `(${inCurrent} OR ${between(prior)})` : inCurrent;
  return `
    regions AS MATERIALIZED (
      SELECT region_org_id, min(event_date) AS first_date,
             count(*) AS workouts,
             ${prior ? loggedThroughout(prior) : "FALSE"} AS eligible
        FROM pv_events
       WHERE ${where} AND event_date <= DATE '${today}'
         AND region_org_id IS NOT NULL
       GROUP BY 1
    ),
    ev AS MATERIALIZED (
      SELECT event_id, event_date, ${inCurrent} AS cur,
             COALESCE(r.eligible, FALSE) AS eligible,
             ${current ? `COALESCE(r.first_date >= DATE '${current.start}', FALSE)` : "FALSE"} AS is_new,
             COALESCE(${COUNTED_PAX_SQL}, 0) AS posts,
             COALESCE(fng_count, 0) AS fngs,
             ao_org_id, e.region_org_id, area_org_id, territory_org_id,
             sector_org_id, ao_name, region_name, area_name, territory_name,
             sector_name, first_f_ind, second_f_ind, third_f_ind
        FROM pv_events e LEFT JOIN regions r USING (region_org_id)
       WHERE ${where} AND event_date <= DATE '${today}' AND ${dates}
    ),
    present AS MATERIALIZED (
      SELECT e.event_id, a.user_id, any_value(e.event_date) AS event_date,
             any_value(e.cur) AS cur, any_value(e.eligible) AS eligible,
             any_value(e.region_org_id) AS region_org_id,
             any_value(e.area_org_id) AS area_org_id,
             any_value(e.territory_org_id) AS territory_org_id,
             any_value(e.sector_org_id) AS sector_org_id,
             COALESCE(bool_or(a.q_ind = 1), FALSE) AS is_q
        FROM pv_attendance a JOIN ev e ON e.event_id = a.event_instance_id
       WHERE a.user_id IS NOT NULL
       GROUP BY 1, 2
    )`;
}

/** `{total, likeCurrent, likePrior}` for an aggregate over `ev`/`present`. */
function metricSql(aggregate: string, extra = ""): string {
  const filtered = (condition: string) =>
    `COALESCE(${aggregate} FILTER (WHERE ${condition}${extra}), 0)`;
  return `{'total': ${filtered("cur")},
           'likeCurrent': ${filtered("cur AND eligible")},
           'likePrior': ${filtered("NOT cur AND eligible")}}`;
}

function breakdownCte(level: ChildLevel): string {
  const id = `${level}_org_id`;
  return `
    ${level}_rows AS (
      SELECT e.id, e.name, e.aos, e.workouts, e.posts, e.fngs,
             COALESCE(p.unique_pax, 0) AS "uniquePax",
             COALESCE(p.unique_qs, 0) AS "uniqueQs",
             CASE WHEN e.any_full THEN 'full'
                  WHEN e.all_new THEN 'new' ELSE 'partial' END AS history
        FROM (
          SELECT ${id} AS id,
                 COALESCE(any_value(${level}_name), '') AS name,
                 count(DISTINCT ao_org_id) FILTER (WHERE cur) AS aos,
                 count(*) FILTER (WHERE cur) AS workouts,
                 ${metricSql("sum(posts)")} AS posts,
                 COALESCE(sum(fngs) FILTER (WHERE cur), 0) AS fngs,
                 bool_or(eligible) AS any_full,
                 bool_and(is_new) AS all_new
            FROM ev GROUP BY 1
        ) e
        LEFT JOIN (
          SELECT ${id} AS id,
                 count(DISTINCT user_id) FILTER (WHERE cur) AS unique_pax,
                 count(DISTINCT user_id) FILTER (WHERE cur AND is_q) AS unique_qs
            FROM present GROUP BY 1
        ) p ON p.id IS NOT DISTINCT FROM e.id
    )`;
}

function trendUnit({ current }: PeriodSpans): TrendUnit {
  if (!current) return "month";
  return spanDays(current) <= 45 ? "day" : "week";
}

/** Day by day, last month's weekdays do not line up with this month's. */
const canCompareTrend = (spans: PeriodSpans) =>
  spans.prior !== null && trendUnit(spans) === "week";

/**
 * Trend buckets. Days and weeks count back from the end of each period, so
 * bucket 0 is the newest and every bucket is complete. All time uses calendar
 * months. A trend drawn against the prior period covers the same regions as
 * the headline percentages, so the two never disagree.
 */
function trendCte(spans: PeriodSpans, unit: TrendUnit): string {
  const { current, prior } = spans;
  const regions = canCompareTrend(spans)
    ? "WHERE eligible OR NOT EXISTS (FROM regions WHERE eligible)"
    : "";
  const back = (span: DateSpan) =>
    `datediff('day', event_date, DATE '${span.end}')${unit === "week" ? " // 7" : ""}`;
  const bucket =
    unit === "month"
      ? "strftime(event_date, '%Y-%m-01')"
      : `CASE WHEN cur THEN ${back(current!)} ELSE ${prior ? back(prior) : "NULL"} END`;
  return `
    trend AS (
      SELECT bucket, cur, e.posts, e.fngs,
             COALESCE(p.pax, 0) AS "uniquePax", COALESCE(p.qs, 0) AS "uniqueQs"
        FROM (SELECT ${bucket} AS bucket, cur, sum(posts) AS posts,
                     sum(fngs) AS fngs
                FROM ev ${regions} GROUP BY 1, 2) e
        LEFT JOIN (SELECT ${bucket} AS bucket, cur,
                          count(DISTINCT user_id) AS pax,
                          count(DISTINCT user_id) FILTER (WHERE is_q) AS qs
                     FROM present ${regions} GROUP BY 1, 2) p USING (bucket, cur)
    )`;
}

interface TrendRow extends TrendValues {
  bucket: string | number;
  cur: boolean;
}

type BreakdownColumns = {
  [level in ChildLevel as `${level}_rows`]?: OrgBreakdownRow[] | null;
};

interface PeriodRow extends BreakdownColumns {
  posts: Metric;
  workouts: Metric;
  fngs: Metric;
  unique_pax: Metric;
  unique_qs: Metric;
  active_pax: number;
  compared_regions: number;
  trend: TrendRow[] | null;
  growing: OrgCelebrate["growing"] | null;
  new_region_count: number;
  new_regions: OrgCelebrate["newRegions"] | null;
  new_ao_count: number;
  new_aos: OrgCelebrate["newAos"] | null;
  active_regions: number;
  active_aos: number;
  coverage: { logging: number; total: number } | null;
  weekdays: { day: number; workouts: number }[] | null;
  types: { name: string; workouts: number }[] | null;
  first_f: number;
  second_f: number;
  third_f: number;
}

function periodSql(scope: OrgScope, spans: PeriodSpans, today: string): string {
  const where = scopeSql(scope);
  // All time has no "before", so new there means the last 12 months.
  const newSince = (
    spans.current ?? orgPeriodSpans("Last 12 Months", today).current!
  ).start;
  const unit = trendUnit(spans);
  const levels = CHILD_LEVELS[scope.level];
  const lastDays = between({ start: addDays(today, -30), end: today });
  return `
    WITH ${periodCtes(scope, spans, today)},
    ${levels.map(breakdownCte).join(",")},
    ${trendCte(spans, unit)},
    region_change AS (
      SELECT region_org_id AS id, any_value(region_name) AS name,
             sum(posts) FILTER (WHERE cur) AS posts,
             sum(posts) FILTER (WHERE NOT cur) AS prior_posts,
             count(*) FILTER (WHERE cur) AS workouts,
             count(*) FILTER (WHERE NOT cur) AS prior_workouts
        FROM ev WHERE eligible GROUP BY 1
    ),
    growing AS (
      SELECT id, name, (posts - prior_posts) * 100.0 / prior_posts AS change
        FROM region_change
       WHERE prior_posts >= ${MIN_PRIOR_POSTS} AND posts > prior_posts
         AND workouts <= prior_workouts * ${MAX_WORKOUT_GROWTH}
       ORDER BY change DESC, id LIMIT ${LIST_LIMIT}
    ),
    new_regions AS (
      SELECT region_org_id AS id, any_value(e.region_name) AS name,
             strftime(any_value(r.first_date), '%Y-%m-%d') AS "firstDate"
        FROM regions r JOIN ev e USING (region_org_id)
       WHERE r.first_date >= DATE '${newSince}'
         AND r.workouts >= ${MIN_NEW_WORKOUTS}
       GROUP BY 1
    ),
    ao_first AS (
      SELECT ao_org_id, min(event_date) AS first_date, count(*) AS workouts
        FROM pv_events
       WHERE ${where} AND ao_org_id IS NOT NULL
         AND event_date <= DATE '${today}'
       GROUP BY 1
    ),
    new_aos AS (
      SELECT ao_org_id AS id, any_value(e.ao_name) AS name,
             any_value(e.region_name) AS "regionName",
             strftime(any_value(f.first_date), '%Y-%m-%d') AS "firstDate"
        FROM ao_first f JOIN ev e USING (ao_org_id)
        JOIN regions r USING (region_org_id)
       WHERE f.first_date >= DATE '${newSince}'
         AND f.workouts >= ${MIN_NEW_WORKOUTS}
         AND r.first_date < DATE '${newSince}'
       GROUP BY 1
    ),
    type_counts AS (
      SELECT t.name AS name, count(DISTINCT e.event_id) AS workouts
        FROM pv_events e, UNNEST(e.types) AS u(t)
       WHERE ${where} AND ${spans.current ? between(spans.current) : `event_date <= DATE '${today}'`}
         AND t.name IS NOT NULL
       GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT ${LIST_LIMIT}
    )
    SELECT t.*, p.*,
      (SELECT count(DISTINCT a.user_id)
         FROM pv_attendance a JOIN pv_events e ON e.event_id = a.event_instance_id
        WHERE ${where} AND ${lastDays}) AS active_pax,
      (SELECT count(*) FROM regions WHERE eligible) AS compared_regions,
      ${levels
        .map(
          (level) =>
            `(SELECT list(r ORDER BY r.workouts DESC, r.id) FROM ${level}_rows r WHERE r.workouts > 0 OR r.posts.likePrior > 0) AS ${level}_rows,`,
        )
        .join("\n      ")}
      (SELECT list(trend) FROM trend) AS trend,
      (SELECT list(growing ORDER BY change DESC, id) FROM growing) AS growing,
      (SELECT count(*) FROM new_regions) AS new_region_count,
      (SELECT list(n ORDER BY n."firstDate" DESC, n.id)
         FROM (FROM new_regions ORDER BY "firstDate" DESC, id LIMIT ${LIST_LIMIT}) n
      ) AS new_regions,
      (SELECT count(*) FROM new_aos) AS new_ao_count,
      (SELECT list(n ORDER BY n."firstDate" DESC, n.id)
         FROM (FROM new_aos ORDER BY "firstDate" DESC, id LIMIT ${LIST_LIMIT}) n
      ) AS new_aos,
      ${
        scope.level === "nation"
          ? `(SELECT {'total': count(*), 'logging': count(*) FILTER (
               WHERE region_id IN (SELECT region_org_id FROM ev WHERE cur))}
             FROM pv_regions WHERE is_active)`
          : "NULL"
      } AS coverage,
      (SELECT list({'day': day, 'workouts': workouts}) FROM (
         SELECT dayofweek(event_date) AS day, count(*) AS workouts
           FROM ev WHERE cur GROUP BY 1)) AS weekdays,
      (SELECT list(type_counts ORDER BY workouts DESC, name)
         FROM type_counts) AS types
    FROM (
      SELECT ${metricSql("sum(posts)")} AS posts,
             ${metricSql("count(*)")} AS workouts,
             ${metricSql("sum(fngs)")} AS fngs,
             count(DISTINCT region_org_id) FILTER (WHERE cur) AS active_regions,
             count(DISTINCT ao_org_id) FILTER (WHERE cur) AS active_aos,
             count(*) FILTER (WHERE cur AND first_f_ind = 1) AS first_f,
             count(*) FILTER (WHERE cur AND second_f_ind = 1) AS second_f,
             count(*) FILTER (WHERE cur AND third_f_ind = 1) AS third_f
        FROM ev
    ) t CROSS JOIN (
      SELECT ${metricSql("count(DISTINCT user_id)")} AS unique_pax,
             ${metricSql("count(DISTINCT user_id)", " AND is_q")} AS unique_qs
        FROM present
    ) p`;
}

const NO_ACTIVITY: TrendValues = {
  posts: 0,
  uniquePax: 0,
  uniqueQs: 0,
  fngs: 0,
};

/** Turn bucket rows into a gap-free series of complete buckets. */
export function buildTrend(
  rows: readonly TrendRow[],
  spans: PeriodSpans,
  today: string,
  comparedRegions: number,
): OrgTrend {
  const unit = trendUnit(spans);
  const values = new Map(
    rows.map(({ bucket, cur, posts, uniquePax, uniqueQs, fngs }) => [
      `${cur}:${bucket}`,
      { posts, uniquePax, uniqueQs, fngs },
    ]),
  );
  const at = (cur: boolean, bucket: string | number) =>
    values.get(`${cur}:${bucket}`) ?? NO_ACTIVITY;

  if (!spans.current) {
    const first = rows.map((row) => String(row.bucket)).sort()[0];
    const points: OrgTrend["points"] = [];
    // The month in progress is left out: it would always look like a drop.
    const thisMonth = `${today.slice(0, 7)}-01`;
    for (let month = first; month && month < thisMonth; ) {
      points.push({ date: month, current: at(true, month), prior: null });
      month = `${addDays(month, 31).slice(0, 7)}-01`;
    }
    return { unit, points };
  }

  const size = unit === "week" ? 7 : 1;
  const count = Math.floor(spanDays(spans.current) / size);
  const comparable = canCompareTrend(spans) && comparedRegions > 0;
  return {
    unit,
    points: Array.from({ length: count }, (_, index) => {
      const bucket = count - 1 - index;
      return {
        date: addDays(spans.current!.end, -(bucket * size + size - 1)),
        current: at(true, bucket),
        prior: comparable ? at(false, bucket) : null,
      };
    }),
  };
}

function healthSql(scope: OrgScope, today: string): string {
  const { current, prior } = orgPeriodSpans("Last 12 Months", today);
  const where = scopeSql(scope);
  return `
    WITH ev AS MATERIALIZED (
      SELECT event_id, event_date, region_org_id, region_name,
             ${between(current!)} AS cur,
             COALESCE(${COUNTED_PAX_SQL}, 0) AS posts,
             COALESCE(fng_count, 0) AS fngs
        FROM pv_events
       WHERE ${where} AND region_org_id IS NOT NULL
         AND ${between({ start: prior!.start, end: today })}
    ),
    eligible AS (
      SELECT region_org_id FROM pv_events
       WHERE ${where} AND region_org_id IS NOT NULL
         AND event_date <= DATE '${prior!.end}'
       GROUP BY 1 HAVING ${loggedThroughout(prior!)}
    ),
    totals AS (
      SELECT region_org_id AS id, any_value(region_name) AS name,
             max(event_date) AS last_date, count(*) AS logged_workouts,
             count(*) FILTER (WHERE cur) AS workouts,
             COALESCE(sum(posts) FILTER (WHERE cur), 0) AS posts,
             COALESCE(sum(posts) FILTER (WHERE NOT cur), 0) AS prior_posts,
             COALESCE(sum(fngs) FILTER (WHERE cur), 0) AS fngs
        FROM ev GROUP BY 1
    ),
    led AS MATERIALIZED (
      SELECT DISTINCT e.region_org_id AS id, e.event_id, a.user_id
        FROM ev e JOIN pv_attendance a ON a.event_instance_id = e.event_id
       WHERE e.cur AND a.q_ind = 1 AND a.user_id IS NOT NULL
    ),
    top_qs AS (
      SELECT id, user_id FROM led GROUP BY 1, 2
      QUALIFY row_number() OVER (
        PARTITION BY id ORDER BY count(*) DESC, user_id) <= 3
    ),
    q_load AS (
      SELECT led.id, count(DISTINCT led.event_id) FILTER (
               WHERE t.user_id IS NOT NULL
             )::DOUBLE / count(DISTINCT led.event_id) AS top_q_share
        FROM led LEFT JOIN top_qs t
          ON t.id = led.id AND t.user_id = led.user_id
       GROUP BY 1
    ),
    health_rows AS (
      SELECT t.id, t.name, strftime(t.last_date, '%Y-%m-%d') AS last_date,
             datediff('day', t.last_date, DATE '${today}') AS days_since_last,
             t.logged_workouts, t.workouts, t.posts, t.prior_posts, t.fngs, q.top_q_share,
             t.id IN (SELECT region_org_id FROM eligible) AS eligible
        FROM totals t LEFT JOIN q_load q USING (id)
       -- A region that has formally closed is not struggling.
       WHERE t.id NOT IN (
         SELECT region_id FROM pv_regions
          WHERE is_active = FALSE AND region_id IS NOT NULL)
    ),
    -- A PAX's first post anywhere, so moving between regions is not "new".
    first_posts AS (
      SELECT user_id, min(start_date) AS first_date,
             arg_min(event_instance_id, start_date) AS event_id
        FROM pv_attendance
       WHERE user_id IS NOT NULL AND start_date <= DATE '${today}'
       GROUP BY 1
    ),
    new_pax AS (
      SELECT f.user_id, f.first_date
        FROM first_posts f JOIN ev e USING (event_id)
       WHERE e.cur AND e.region_org_id IN (SELECT region_org_id FROM eligible)
         AND f.first_date <= DATE '${addDays(today, -30)}'
    )
    SELECT
      (SELECT list(health_rows) FROM health_rows) AS regions,
      (SELECT list({'status': kotter_status, 'pax': pax} ORDER BY pax DESC)
         FROM (SELECT kotter_status, count(DISTINCT user_id) AS pax
                 FROM pv_kotter
                WHERE kotter_status IS NOT NULL
                  AND home_region_id IN (
                    SELECT region_org_id FROM pv_events WHERE ${where})
                GROUP BY 1)) AS kotter,
      {'total': (SELECT count(*) FROM new_pax),
       'cameBack': (SELECT count(DISTINCT n.user_id)
          FROM new_pax n JOIN pv_attendance a ON a.user_id = n.user_id
         WHERE a.start_date > n.first_date
           AND a.start_date <= n.first_date + 30)} AS "newPax"`;
}

async function getOrgPageDataDuckDb(
  scope: OrgScope,
  period: OrgPeriod,
): Promise<OrgPageData> {
  const today = utcToday();
  const spans = orgPeriodSpans(period, today);
  const db = new DuckDbQueryAdapter(getDuckDbRuntime());
  const [[row], [health]] = await Promise.all([
    db.execute<PeriodRow>(periodSql(scope, spans, today), undefined, {
      operation: "org_period",
    }),
    db.execute<{
      regions: RegionHealthRow[] | null;
      kotter: OrgHealth["kotter"] | null;
      newPax: OrgHealth["newPax"];
    }>(healthSql(scope, today), undefined, { operation: "org_health" }),
  ]);

  const weekdays = Array<number>(7).fill(0);
  for (const { day, workouts } of row.weekdays ?? []) weekdays[day] = workouts;

  return {
    period,
    comparedRegions: spans.prior ? row.compared_regions : null,
    headline: {
      posts: row.posts,
      uniquePax: row.unique_pax,
      uniqueQs: row.unique_qs,
      fngs: row.fngs,
      workouts: row.workouts,
      activePax: row.active_pax,
    },
    breakdowns: CHILD_LEVELS[scope.level].map(
      (level): OrgBreakdown => ({
        level,
        rows: (row[`${level}_rows`] ?? []).map((child) => ({
          ...child,
          // "New" and "partial" explain a missing percentage, which all time
          // never has.
          history: spans.prior ? child.history : null,
        })),
      }),
    ),
    trend: buildTrend(row.trend ?? [], spans, today, row.compared_regions),
    celebrate: {
      growing: row.growing ?? [],
      newRegionCount: row.new_region_count,
      newRegions: row.new_regions ?? [],
      newAoCount: row.new_ao_count,
      newAos: row.new_aos ?? [],
    },
    footprint: {
      activeRegions: row.active_regions,
      activeAos: row.active_aos,
      coverage: row.coverage,
      weekdays,
      types: row.types ?? [],
      firstF: row.first_f,
      secondF: row.second_f,
      thirdF: row.third_f,
    },
    health: {
      struggling: strugglingRegions(health.regions ?? []),
      kotter: health.kotter ?? [],
      newPax: health.newPax,
    },
  };
}

/* ------------------------------------------------------------------ */
/* BigQuery fallback: totals and tables only                           */
/* ------------------------------------------------------------------ */

const plain = (total: number | null): Metric => ({
  total,
  likeCurrent: null,
  likePrior: null,
});

type LegacyTotals = Omit<SectorAreaBreakdown, "area_id" | "area_name">;

function legacyRow(
  id: number | null,
  name: string,
  totals: LegacyTotals,
): OrgBreakdownRow {
  return {
    id,
    name,
    aos: totals.ao_count,
    workouts: totals.event_count,
    // BigQuery does not correct impossible counts, so posts are left out.
    posts: plain(null),
    uniquePax: totals.unique_pax,
    uniqueQs: totals.unique_qs,
    fngs: totals.fng_count,
    history: null,
  };
}

async function getOrgPageDataLegacy(
  scope: OrgScope,
  period: OrgPeriod,
  userIdentifier?: string,
): Promise<OrgPageData> {
  // There is no BigQuery version of the Nation page.
  if (scope.level === "nation") throw new DuckDbDependencyError();

  const today = utcToday();
  const { current } = orgPeriodSpans(period, today);
  const filters = { startDate: current?.start, endDate: today };
  let summary: Omit<SectorSummary, "area_count"> | null;
  let breakdown: OrgBreakdown;
  if (scope.level === "area") {
    const page = await getAreaPage(scope.id, userIdentifier, filters);
    summary = page.summary;
    breakdown = {
      level: "region",
      rows: (page.regionBreakdown ?? []).map((row) =>
        legacyRow(row.region_id, row.region_name, row),
      ),
    };
  } else {
    const load = scope.level === "sector" ? getSectorPage : getTerritoryPage;
    const page = await load(scope.id, userIdentifier, filters);
    summary = page.summary;
    breakdown = {
      level: "area",
      rows: (page.areaBreakdown ?? []).map((row) =>
        legacyRow(row.area_id, row.area_name, row),
      ),
    };
  }

  return {
    period,
    comparedRegions: null,
    headline: {
      posts: plain(null),
      uniquePax: plain(summary?.unique_pax ?? 0),
      uniqueQs: plain(summary?.unique_qs ?? 0),
      fngs: plain(summary?.fng_count ?? 0),
      workouts: plain(summary?.event_count ?? 0),
      activePax: summary?.active_pax ?? 0,
    },
    breakdowns: [breakdown],
    trend: null,
    celebrate: null,
    footprint: null,
    health: null,
  };
}
