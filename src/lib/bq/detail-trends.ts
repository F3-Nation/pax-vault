/**
 * Trend sections of the Region, AO and PAX pages, on DuckDB only.
 *
 * One query covers the filtered period and the one before it. A second, for
 * Region and AO pages, covers health. Page filters are bound as parameters in
 * the single `base` scan; everything else written into the SQL is a validated
 * date or integer.
 */
import {
  addDays,
  filterWindow,
  spanDays,
  utcToday,
  type DateSpan,
  type FilterWindow,
} from "@/lib/dateRange";
import {
  aoSignals,
  AO_RULES,
  canCompareUnit,
  DETAIL_METRICS,
  detailTrendUnit,
  fastestGrowing,
  healthWindow,
  nextMonth,
  UNIT_DAYS,
  windowLabels,
  type AoHealthRow,
  type AoPosts,
  type DetailHealth,
  type DetailScope,
  type DetailTrendPoint,
  type DetailTrends,
  type MetricValues,
  type NamedAo,
  type NewAos,
} from "@/lib/detailTrends";
import { getDuckDbRuntime } from "@/lib/duckdb/factory";
import { DuckDbQueryAdapter, isDuckDbEnabled } from "@/lib/duckdb/query";
import type { StatsFilters } from "@/lib/filters";
import type { TrendUnit } from "@/lib/orgPage";
import { duckAoFilter } from "./aos";
import { COUNTED_PAX_SQL } from "./duckdb-stats";
import { between, loggedThroughout } from "./org-page";
import { duckPaxFilter } from "./pax";
import { duckEventFilter } from "./regions";

export const DETAIL_CAPABILITY = {
  region: "stats_region",
  ao: "stats_ao",
  pax: "stats_pax",
} as const;

const LIST_LIMIT = 5;
/** A one-off or test entry does not make a new AO. */
const MIN_NEW_WORKOUTS = 3;

/** The page's filters, minus dates: these queries choose their own. */
function baseFilter({ level, id }: DetailScope, filters: StatsFilters) {
  const undated = {
    ...filters,
    range: undefined,
    startDate: undefined,
    endDate: undefined,
  };
  if (level === "region") return duckEventFilter(id, undated);
  if (level === "ao") return duckAoFilter(id, undated);
  const { clauses, params } = duckPaxFilter(undated);
  // The flat attendance view already leaves out no-shows.
  return {
    where: [
      `event_id IN (SELECT event_instance_id FROM pv_attendance WHERE user_id = ${id})`,
      ...clauses,
    ].join(" AND "),
    params,
  };
}

/** The region whose logging decides whether two periods can be compared. */
function regionSql({ level, id }: DetailScope): string {
  if (level === "region") return `${id}`;
  return level === "ao"
    ? `(SELECT any_value(region_org_id) FROM pv_events WHERE ao_org_id = ${id})`
    : `(SELECT any_value(home_region_id) FROM pv_pax WHERE user_id = ${id})`;
}

/** Days after a period starts by which someone must have been there already. */
const settledBy = (prior: DateSpan) =>
  addDays(prior.start, Math.min(30, Math.floor(spanDays(prior) / 4)));

/**
 * Whether the two periods can be compared: the region logged throughout the
 * earlier one, and the AO or PAX was already around when it began.
 */
function comparableSql(scope: DetailScope, prior: DateSpan): string {
  const region = regionSql(scope);
  const logged = `(SELECT ${loggedThroughout(prior)} FROM pv_events
      WHERE region_org_id = ${region})`;
  const settled = `<= DATE '${settledBy(prior)}'`;
  if (scope.level === "region") return logged;
  if (scope.level === "ao")
    return `${logged} AND COALESCE((SELECT min(event_date) ${settled}
      FROM pv_events WHERE ao_org_id = ${scope.id}), FALSE)`;
  // A PAX with no home region is judged on their own first post alone.
  return `(${region} IS NULL OR ${logged}) AND COALESCE((
      SELECT min(start_date) ${settled} FROM pv_attendance
       WHERE user_id = ${scope.id}), FALSE)`;
}

/** Each metric as an aggregate over the joined event and attendance rows. */
const EVENT_METRICS: Record<string, string> = {
  posts: "sum(posts)",
  fngs: "sum(fngs)",
  workouts: "count(*)",
  aos: "count(DISTINCT ao_org_id)",
  qs: "count(*) FILTER (WHERE is_q)",
};
const PRESENT_METRICS: Record<string, string> = {
  uniquePax: "count(DISTINCT user_id)",
  uniqueQs: "count(DISTINCT user_id) FILTER (WHERE is_q)",
};

/** Metrics grouped by `keys`, which exist on both `base` and `present`. */
function groupedMetrics(scope: DetailScope, keys: Record<string, string>) {
  const names = DETAIL_METRICS[scope.level].map(({ key }) => key);
  const by = Object.entries(keys).map(([name, sql]) => `${sql} AS ${name}`);
  const pick = (from: Record<string, string>) =>
    names
      .filter((name) => from[name])
      .map((name) => `COALESCE(${from[name]}, 0) AS "${name}"`);
  const select = (metrics: string[], table: string) =>
    `SELECT ${[...by, ...metrics].join(", ")} FROM ${table} GROUP BY ${by.map((_, i) => i + 1).join(", ")}`;
  const events = select(pick(EVENT_METRICS), "base");
  const present = pick(PRESENT_METRICS);
  return present.length
    ? `SELECT * FROM (${events}) LEFT JOIN (${select(present, "present")}) USING (${Object.keys(keys).join(", ")})`
    : events;
}

function bucketSql({ end, prior }: FilterWindow, unit: TrendUnit): string {
  if (unit === "month") return "strftime(event_date, '%Y-%m-01')";
  const back = (date: string) =>
    `datediff('day', event_date, DATE '${date}') // ${UNIT_DAYS[unit]}`;
  return prior
    ? `CASE WHEN cur THEN ${back(end)} ELSE ${back(prior.end)} END`
    : back(end);
}

function newAosSql(scope: DetailScope, since: string, today: string): string {
  if (scope.level === "ao") return "SELECT NULL::INTEGER AS id WHERE FALSE";
  // For a region, AOs that opened; for a PAX, AOs they had not posted at.
  const firsts =
    scope.level === "region"
      ? `SELECT ao_org_id AS id, min(event_date) AS first_date
           FROM pv_events
          WHERE region_org_id = ${scope.id} AND ao_org_id IS NOT NULL
            AND event_date <= DATE '${today}'
          GROUP BY 1 HAVING count(*) >= ${MIN_NEW_WORKOUTS}`
      : `SELECT e.ao_org_id AS id, min(e.event_date) AS first_date
           FROM pv_attendance a JOIN pv_events e ON e.event_id = a.event_instance_id
          WHERE a.user_id = ${scope.id} AND e.ao_org_id IS NOT NULL
            AND e.event_date <= DATE '${today}'
          GROUP BY 1`;
  return `
    SELECT f.id, any_value(b.ao_name) AS name,
           strftime(any_value(f.first_date), '%Y-%m-%d') AS "firstDate"
      FROM (${firsts}) f JOIN base b ON b.ao_org_id = f.id AND b.cur
     WHERE f.first_date >= DATE '${since}'
       -- When logging itself is new, every AO looks new.
       AND (SELECT min(event_date) < DATE '${since}' FROM pv_events
             WHERE region_org_id = b.region_org_id)
     GROUP BY 1`;
}

interface AoRow extends Omit<AoPosts, "history">, NamedAo {
  settled: boolean;
  opened: boolean;
}

/** Metric columns plus `cur`, and `bucket` for the trend. */
type MetricRow = Record<string, unknown>;

interface PeriodRow {
  comparable: boolean;
  totals: MetricRow[] | null;
  trend: MetricRow[] | null;
  aos: AoRow[] | null;
  new_ao_count: number;
  new_aos: NewAos["aos"] | null;
}

function periodSql(
  scope: DetailScope,
  where: string,
  window: FilterWindow,
  unit: TrendUnit,
  newSince: string,
  today: string,
): string {
  const { start, end, prior } = window;
  const current = start
    ? between({ start, end })
    : `event_date <= DATE '${end}'`;
  const pax = scope.level === "pax";
  return `
    WITH base AS MATERIALIZED (
      SELECT event_id, event_date, ${current} AS cur,
             ao_org_id, ao_name, region_org_id,
             ${
               pax
                 ? `1 AS posts, 0 AS fngs, event_id IN (
                      SELECT event_instance_id FROM pv_attendance
                       WHERE user_id = ${scope.id} AND q_ind = 1) AS is_q`
                 : `COALESCE(${COUNTED_PAX_SQL}, 0) AS posts,
                    COALESCE(fng_count, 0) AS fngs, FALSE AS is_q`
             }
        FROM pv_events
       WHERE ${where} AND (${current}${prior ? ` OR ${between(prior)}` : ""})
    ),
    present AS MATERIALIZED (
      ${
        pax
          ? "SELECT NULL::INTEGER AS user_id WHERE FALSE"
          : `SELECT b.event_id, a.user_id, any_value(b.event_date) AS event_date,
                    any_value(b.cur) AS cur,
                    COALESCE(bool_or(a.q_ind = 1), FALSE) AS is_q
               FROM pv_attendance a JOIN base b ON b.event_id = a.event_instance_id
              WHERE a.user_id IS NOT NULL GROUP BY 1, 2`
      }
    ),
    totals AS (${groupedMetrics(scope, { cur: "cur" })}),
    trend AS (${groupedMetrics(scope, { bucket: bucketSql(window, unit), cur: "cur" })}),
    ao_first AS (
      ${
        scope.level === "region"
          ? `SELECT ao_org_id, min(event_date) AS first_date FROM pv_events
              WHERE region_org_id = ${scope.id} GROUP BY 1`
          : "SELECT NULL::INTEGER AS ao_org_id, NULL::DATE AS first_date WHERE FALSE"
      }
    ),
    ao_rows AS (
      SELECT COALESCE(b.ao_org_id, 0) AS id,
             COALESCE(any_value(b.ao_name), '') AS name,
             COALESCE(sum(posts) FILTER (WHERE cur), 0) AS posts,
             count(*) FILTER (WHERE cur) AS workouts,
             COALESCE(sum(posts) FILTER (WHERE NOT cur), 0) AS "priorPosts",
             count(*) FILTER (WHERE NOT cur) AS "priorWorkouts",
             ${prior ? `COALESCE(any_value(f.first_date) <= DATE '${settledBy(prior)}', FALSE)` : "FALSE"} AS settled,
             ${start ? `COALESCE(any_value(f.first_date) >= DATE '${start}', FALSE)` : "FALSE"} AS opened
        FROM base b JOIN ao_first f ON f.ao_org_id IS NOT DISTINCT FROM b.ao_org_id
       GROUP BY 1
    ),
    new_aos AS (${newAosSql(scope, newSince, today)})
    SELECT ${prior ? comparableSql(scope, prior) : "FALSE"} AS comparable,
      (SELECT list(totals) FROM totals) AS totals,
      (SELECT list(trend) FROM trend) AS trend,
      (SELECT list(ao_rows ORDER BY id) FROM ao_rows) AS aos,
      (SELECT count(*) FROM new_aos) AS new_ao_count,
      ${
        scope.level === "ao"
          ? "NULL"
          : `(SELECT list(n ORDER BY n."firstDate" DESC, n.id)
         FROM (FROM new_aos ORDER BY "firstDate" DESC, id LIMIT ${LIST_LIMIT}) n)`
      } AS new_aos`;
}

const metricValues = (
  row: MetricRow | undefined,
  keys: readonly string[],
): MetricValues =>
  Object.fromEntries(keys.map((key) => [key, Number(row?.[key] ?? 0)]));

/**
 * First month to chart. A lone month followed by more than a year of nothing is
 * a mistyped date rather than the start of a region or AO.
 */
function firstMonth(months: string[]): string | undefined {
  const index = months.findIndex((month, i) => {
    const next = months[i + 1];
    return !next || addDays(month, 396) >= next;
  });
  return months[index];
}

/** Turn bucket rows into a gap-free series of complete buckets. */
export function buildDetailTrend(
  level: DetailScope["level"],
  rows: readonly MetricRow[],
  { start, end }: FilterWindow,
  unit: TrendUnit,
  comparable: boolean,
): DetailTrendPoint[] {
  const keys = DETAIL_METRICS[level].map(({ key }) => key);
  const byBucket = new Map(
    rows.map((row) => [`${row.cur}:${row.bucket}`, row]),
  );
  const at = (cur: boolean, bucket: string | number) =>
    metricValues(byBucket.get(`${cur}:${bucket}`), keys);

  if (unit === "month") {
    const months = rows
      .filter((row) => row.cur)
      .map((row) => String(row.bucket))
      .sort();
    // One PAX can well post once and come back years later.
    const first = level === "pax" ? months[0] : firstMonth(months);
    // Months only partly covered would always look like a drop.
    let month = start?.endsWith("-01")
      ? start
      : start
        ? nextMonth(`${start.slice(0, 7)}-01`)
        : first;
    const points: DetailTrendPoint[] = [];
    while (month && addDays(nextMonth(month), -1) <= end) {
      points.push({ date: month, current: at(true, month), prior: null });
      month = nextMonth(month);
    }
    return points;
  }

  const size = UNIT_DAYS[unit];
  const count = start ? Math.floor(spanDays({ start, end }) / size) : 0;
  const compare = comparable && canCompareUnit(unit);
  return Array.from({ length: count }, (_, index) => {
    const bucket = count - 1 - index;
    return {
      date: addDays(end, -(bucket * size + size - 1)),
      current: at(true, bucket),
      prior: compare ? at(false, bucket) : null,
    };
  });
}

interface HealthRow {
  comparable: boolean;
  aos:
    | (AoRow &
        Pick<AoHealthRow, "lastDate" | "daysSinceLast" | "recentWeeks">)[]
    | null;
  led_workouts: number;
  top_led: number;
  new_pax: DetailHealth["newPax"];
}

function healthSql(
  scope: DetailScope,
  where: string,
  current: DateSpan,
  prior: DateSpan,
  today: string,
): string {
  // Someone who started in the last 30 days still has time to come back.
  const newUntil = addDays(today, -30);
  return `
    WITH base AS MATERIALIZED (
      SELECT event_id, event_date, ${between(current)} AS cur,
             ${between(prior)} AS before, ao_org_id, ao_name,
             COALESCE(${COUNTED_PAX_SQL}, 0) AS posts
        FROM pv_events
       WHERE ${where} AND event_date <= DATE '${today}'
    ),
    ao_dates AS (
      SELECT ao_org_id, min(event_date) AS first_date, max(event_date) AS last_date
        FROM pv_events
       WHERE ${scope.level === "region" ? "region" : "ao"}_org_id = ${scope.id}
         AND ao_org_id IS NOT NULL AND event_date <= DATE '${today}'
       GROUP BY 1
    ),
    ao_rows AS (
      SELECT b.ao_org_id AS id, any_value(b.ao_name) AS name,
             COALESCE(sum(posts) FILTER (WHERE cur), 0) AS posts,
             count(*) FILTER (WHERE cur) AS workouts,
             COALESCE(sum(posts) FILTER (WHERE before), 0) AS "priorPosts",
             count(*) FILTER (WHERE before) AS "priorWorkouts",
             any_value(d.first_date) <= DATE '${settledBy(prior)}' AS settled,
             FALSE AS opened,
             strftime(any_value(d.last_date), '%Y-%m-%d') AS "lastDate",
             datediff('day', any_value(d.last_date), DATE '${today}') AS "daysSinceLast",
             count(DISTINCT datediff('day', event_date, d.last_date) // 7) FILTER (
               WHERE datediff('day', event_date, d.last_date) < 84) AS "recentWeeks"
        FROM base b JOIN ao_dates d USING (ao_org_id)
       -- An AO that has formally closed needs no help.
       WHERE b.ao_org_id NOT IN (
         SELECT ao_id FROM pv_aos WHERE is_active = FALSE AND ao_id IS NOT NULL)
       GROUP BY 1
    ),
    led AS MATERIALIZED (
      SELECT DISTINCT b.event_id, a.user_id
        FROM base b JOIN pv_attendance a ON a.event_instance_id = b.event_id
       WHERE b.cur AND a.q_ind = 1 AND a.user_id IS NOT NULL
    ),
    top_qs AS (
      SELECT user_id FROM led GROUP BY 1 ORDER BY count(*) DESC, user_id LIMIT 3
    ),
    -- A PAX's first post anywhere, so visiting from elsewhere is not "new".
    first_posts AS (
      SELECT user_id, min(start_date) AS first_date,
             arg_min(event_instance_id, (start_date, event_instance_id)) AS event_id
        FROM pv_attendance
       WHERE user_id IN (
         SELECT a.user_id FROM pv_attendance a
           JOIN base b ON b.event_id = a.event_instance_id WHERE b.cur)
       GROUP BY 1
    ),
    new_pax AS (
      SELECT f.user_id, f.first_date FROM first_posts f JOIN base b USING (event_id)
       WHERE b.cur AND f.first_date <= DATE '${newUntil}'
    )
    SELECT (SELECT ${loggedThroughout(prior)} FROM pv_events
             WHERE region_org_id = ${regionSql(scope)}) AS comparable,
      ${scope.level === "region" ? "(SELECT list(ao_rows ORDER BY id) FROM ao_rows)" : "NULL"} AS aos,
      (SELECT count(DISTINCT event_id) FROM led) AS led_workouts,
      (SELECT count(DISTINCT event_id) FROM led
        WHERE user_id IN (SELECT user_id FROM top_qs)) AS top_led,
      {'total': (SELECT count(*) FROM new_pax),
       'cameBack': (SELECT count(DISTINCT n.user_id)
          FROM new_pax n JOIN pv_attendance a ON a.user_id = n.user_id
         WHERE a.start_date > n.first_date
           AND a.start_date <= n.first_date + 30)} AS new_pax`;
}

function history(
  { settled, opened }: AoRow,
  comparable: boolean,
): NonNullable<AoPosts["history"]> {
  if (comparable && settled) return "full";
  return opened ? "new" : "partial";
}

/** Null when DuckDB is off for this page or the filters cover no dates. */
export async function getDetailTrends(
  scope: DetailScope,
  filters: StatsFilters = {},
  today: string = utcToday(),
): Promise<DetailTrends | null> {
  const window = filterWindow(filters, today);
  if (
    !window ||
    !Number.isSafeInteger(scope.id) ||
    !isDuckDbEnabled(process.env, DETAIL_CAPABILITY[scope.level])
  )
    return null;

  const { where, params } = baseFilter(scope, filters);
  const unit = detailTrendUnit(scope.level, window);
  const span = healthWindow(filters, window, today);
  // All time has no start, so "new" there means the last 12 months.
  const newSince = window.start ?? span.current.start;
  const db = new DuckDbQueryAdapter(getDuckDbRuntime());
  const [[row], [health]] = await Promise.all([
    db.execute<PeriodRow>(
      periodSql(scope, where, window, unit, newSince, today),
      params,
      { operation: "detail_trends" },
    ),
    scope.level === "pax"
      ? []
      : db.execute<HealthRow>(
          healthSql(scope, where, span.current, span.prior, today),
          params,
          { operation: "detail_health" },
        ),
  ]);

  const keys = DETAIL_METRICS[scope.level].map(({ key }) => key);
  const totals = (current: boolean) =>
    metricValues(
      row.totals?.find(({ cur }) => cur === current),
      keys,
    );
  const labels = windowLabels(filters, window);
  const compared = Boolean(window.prior);
  const aoRows = (row.aos ?? []).map((ao) => ({
    ...ao,
    history: compared ? history(ao, row.comparable) : null,
  }));

  return {
    ...labels,
    totals: totals(true),
    prior: row.comparable ? totals(false) : null,
    notCompared: row.comparable
      ? null
      : window.prior
        ? "short-history"
        : window.start
          ? "filling-up"
          : "all-time",
    unit,
    points: buildDetailTrend(
      scope.level,
      row.trend ?? [],
      window,
      unit,
      row.comparable,
    ),
    aoPosts:
      scope.level === "region"
        ? aoRows.map(
            ({ id, posts, workouts, priorPosts, priorWorkouts, history }) => ({
              id,
              posts,
              workouts,
              priorPosts,
              priorWorkouts,
              history,
            }),
          )
        : null,
    growing: fastestGrowing(aoRows, LIST_LIMIT),
    newAos: { count: row.new_ao_count, aos: row.new_aos ?? [] },
    newSince: window.start ? labels.period : span.period,
    health: health
      ? {
          period: span.period,
          priorPeriod: span.priorPeriod,
          aos:
            scope.level === "region"
              ? aoSignals(
                  (health.aos ?? []).map((ao) => ({
                    ...ao,
                    history: history(ao, health.comparable),
                  })),
                )
              : null,
          topQShare:
            health.led_workouts >= AO_RULES.minWorkoutsForQs
              ? health.top_led / health.led_workouts
              : null,
          // Where logging is new, everyone's first recorded post is too.
          newPax: health.comparable
            ? health.new_pax
            : { total: 0, cameBack: 0 },
        }
      : null,
  };
}
