import type { DuckDBConnection, DuckDBInstance } from "@duckdb/node-api";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ queryBigQuery: vi.fn(async () => []) }));

import { addDays, utcToday } from "@/lib/dateRange";
import type { DetailScope } from "@/lib/detailTrends";
import { setDuckDbRuntimeForTests } from "@/lib/duckdb/factory";
import type { DuckDbLease } from "@/lib/duckdb/runtime";
import { percentChange } from "@/lib/orgPage";
import { buildDetailTrend, getDetailTrends } from "./detail-trends";
import { getOrgPageData } from "./org-page";

const today = utcToday();
const REGION = { level: "region", id: 1 } as const;
const YEAR = { range: "Last 12 Months" };

let instance: DuckDBInstance;
let db: DuckDBConnection;
let nextEvent = 1;

/** One workout a week at an AO, `from` to `to` weeks ago, led by PAX `ao`. */
async function weekly(
  ao: number,
  from: number,
  to: number,
  pax: number,
  { region = 1, type = 1, others = [900] } = {},
) {
  const first = nextEvent;
  nextEvent += from - to + 1;
  await db.run(`
    INSERT INTO pv_events
    SELECT ${first} + w - ${to}, DATE '${today}' - CAST(w * 7 AS INTEGER),
           'Workout', ${pax}, 1, ${ao}, 'AO ${ao}', ${region}, 'Region ${region}',
           10, 'Area', 20, 'Territory', 30, 'Sector', 1, 0, 0,
           [{'id': ${type}, 'name': 'Type ${type}'}],
           [{'id': 5, 'name': 'Tag'}],
           [{'user_id': ${ao}, 'fartsack': FALSE}]
      FROM range(${to}, ${from + 1}) AS r(w)`);
  await db.run(`
    INSERT INTO pv_attendance
    SELECT v.user_id, e.event_id, v.q, e.event_date FROM pv_events e,
           (VALUES (${ao}, 1)${others.map((id) => `, (${id}, 0)`).join("")}) AS v(user_id, q)
     WHERE e.event_id BETWEEN ${first} AND ${nextEvent - 1}`);
}

beforeAll(async () => {
  process.env.DUCKDB_ENABLED = "true";
  const api = await import("@duckdb/node-api");
  instance = await api.DuckDBInstance.create(":memory:");
  db = await instance.connect();
  await db.run(`
    CREATE TABLE pv_events(
      event_id INTEGER, event_date DATE, event_name VARCHAR, pax_count INTEGER,
      fng_count INTEGER, ao_org_id INTEGER, ao_name VARCHAR,
      region_org_id INTEGER, region_name VARCHAR, area_org_id INTEGER,
      area_name VARCHAR, territory_org_id INTEGER, territory_name VARCHAR,
      sector_org_id INTEGER, sector_name VARCHAR, first_f_ind INTEGER,
      second_f_ind INTEGER, third_f_ind INTEGER,
      types STRUCT(id INTEGER, "name" VARCHAR)[],
      tags STRUCT(id INTEGER, "name" VARCHAR)[],
      attendance STRUCT(user_id INTEGER, fartsack BOOLEAN)[]);
    CREATE TABLE pv_attendance(
      user_id INTEGER, event_instance_id INTEGER, q_ind INTEGER, start_date DATE);
    CREATE TABLE pv_pax(user_id INTEGER, home_region_id INTEGER);
    CREATE TABLE pv_aos(ao_id INTEGER, is_active BOOLEAN);
    CREATE TABLE pv_regions(region_id INTEGER, is_active BOOLEAN);
    CREATE TABLE pv_kotter(user_id INTEGER, home_region_id INTEGER, kotter_status VARCHAR);
    INSERT INTO pv_pax VALUES (900, 1), (101, 1), (201, 2), (950, NULL);
    INSERT INTO pv_aos VALUES (101,TRUE),(102,TRUE),(103,TRUE),(104,TRUE),(105,FALSE);
  `);
  // Region 1 has logged throughout. 101 grows, 102 falls, 103 is new, 104 met
  // every week and then stopped, 105 stopped too but has formally closed.
  await weekly(101, 115, 53, 10);
  await weekly(101, 52, 0, 15);
  await weekly(102, 115, 53, 10, { type: 2 });
  await weekly(102, 52, 0, 5, { type: 2 });
  await weekly(103, 20, 0, 8);
  await weekly(104, 115, 8, 10);
  await weekly(105, 115, 8, 10);
  // Region 2 only started logging 20 weeks ago.
  await weekly(201, 20, 0, 10, { region: 2, others: [950] });
  await db.run(`
    -- Two PAX new to AO 101: one came back within 30 days, one did not.
    INSERT INTO pv_attendance
      SELECT v.user_id, e.event_id, 0, e.event_date
        FROM pv_events e JOIN (VALUES (60, 20), (60, 18), (61, 20), (61, 10))
             AS v(user_id, w) ON e.event_date = DATE '${today}' - v.w * 7
       WHERE e.ao_org_id = 101;
    -- A mistyped year, and a workout dated in the future.
    INSERT INTO pv_events SELECT * REPLACE (90001 AS event_id, DATE '1999-01-05' AS event_date)
      FROM pv_events WHERE event_id = 1;
    INSERT INTO pv_events SELECT * REPLACE (90002 AS event_id, DATE '3034-03-08' AS event_date)
      FROM pv_events WHERE event_id = 1;
  `);

  const lease = {
    releaseId: "fixture",
    releaseSequence: 1,
    release: () => undefined,
    withConnection: async (fn: (connection: unknown) => unknown) =>
      fn({
        query: async (sql: string, params?: never) =>
          (await db.runAndReadAll(sql, params)).getRowObjectsJS(),
        close: () => undefined,
      }),
  } as unknown as DuckDbLease;
  setDuckDbRuntimeForTests({
    acquire: async () => lease,
    refresh: async () => undefined,
    close: async () => undefined,
    status: () => ({ refreshFailureCount: 0 }) as never,
  });
});

afterAll(() => {
  setDuckDbRuntimeForTests();
  db.closeSync();
  instance.closeSync();
});

describe("getDetailTrends", () => {
  it("runs every range with every filter on each page", async () => {
    const filters = {
      tagIds: [5],
      typeIds: [1, 2],
      categoryIds: [1],
      aoIds: [101],
      regionIds: [1],
    };
    const scopes: DetailScope[] = [
      REGION,
      { level: "ao", id: 101 },
      { level: "pax", id: 900 },
    ];
    for (const scope of scopes)
      for (const range of [
        undefined,
        "This Week",
        "Last Week",
        "This Month",
        "Last Month",
        "Last 30 Days",
        "Last 90 Days",
        "Last 180 Days",
        "Last 12 Months",
        "YTD",
        "Prior Year",
      ]) {
        const trends = (await getDetailTrends(scope, { range, ...filters }))!;
        expect(trends.totals.posts).toBeGreaterThanOrEqual(0);
        if (!range) expect(trends.points.length).toBeGreaterThan(12);
      }
  });

  it("matches the Area page for the same region and period", async () => {
    const [region, area] = await Promise.all([
      getDetailTrends(REGION, YEAR),
      getOrgPageData({ level: "area", id: 10 }, "Last 12 Months"),
    ]);
    const row = area.breakdowns[0].rows.find(({ id }) => id === 1)!;
    expect(region!.totals.posts).toBe(row.posts.total);
    expect(region!.prior!.posts).toBe(row.posts.likePrior);
    expect(region!.totals.uniquePax).toBe(row.uniquePax);
    expect(region!.totals.uniqueQs).toBe(row.uniqueQs);
    expect(percentChange(row.posts)).not.toBeNull();
  });

  it("splits a region's posts across its AOs", async () => {
    const { totals, prior, aoPosts } = (await getDetailTrends(REGION, YEAR))!;
    const sum = (key: "posts" | "priorPosts" | "workouts") =>
      aoPosts!.reduce((total, ao) => total + ao[key], 0);
    expect(sum("posts")).toBe(totals.posts);
    expect(sum("priorPosts")).toBe(prior!.posts);
    expect(sum("workouts")).toBe(totals.workouts);
    expect(aoPosts!.find(({ id }) => id === 103)!.history).toBe("new");
  });

  it("names growing, new, falling and quiet AOs", async () => {
    const { growing, newAos, health } = (await getDetailTrends(REGION, YEAR))!;
    expect(growing.map(({ id }) => id)).toEqual([101]);
    expect(growing[0].change).toBeCloseTo(50, -1);
    expect(newAos).toMatchObject({ count: 1, aos: [{ id: 103 }] });
    const signals = Object.fromEntries(health!.aos!.map((ao) => [ao.id, ao]));
    expect(Object.keys(signals)).toEqual(["102", "104"]);
    expect(signals[102].postsChange).toBeCloseTo(-50, -1);
    expect(signals[104].quietSince).toBe(addDays(today, -56));
    expect(health!.newPax).toEqual({ total: 3, cameBack: 2 });
  });

  it("applies the page's filters to totals, chart, AOs and health", async () => {
    const trends = (await getDetailTrends(REGION, { ...YEAR, typeIds: [2] }))!;
    expect(trends.aoPosts!.map(({ id }) => id)).toEqual([102]);
    expect(trends.totals.workouts).toBe(trends.aoPosts![0].workouts);
    expect(trends.points.every(({ current }) => current.posts === 5)).toBe(
      true,
    );
    expect(trends.health!.aos!.map(({ id }) => id)).toEqual([102]);
    expect(trends.newAos.count).toBe(0);
    const without = (await getDetailTrends(REGION, {
      ...YEAR,
      aoIds: [102],
      aoMode: "exclude",
    }))!;
    expect(without.aoPosts!.map(({ id }) => id)).not.toContain(102);
  });

  it("compares nothing where logging or the AO started partway", async () => {
    for (const scope of [
      { level: "region", id: 2 },
      { level: "ao", id: 103 },
      { level: "ao", id: 201 },
      { level: "pax", id: 201 },
      { level: "pax", id: 950 },
    ] as const) {
      const trends = (await getDetailTrends(scope, YEAR))!;
      expect(trends.prior).toBeNull();
      expect(trends.notCompared).toBe("short-history");
      expect(trends.points.every(({ prior }) => prior === null)).toBe(true);
      expect(trends.totals.posts).toBeGreaterThan(0);
      expect(trends.newAos.count).toBe(0);
    }
    const region = (await getDetailTrends({ level: "region", id: 2 }, YEAR))!;
    expect(region.health!.newPax.total).toBe(0);
  });

  it("says why all time and this week are not compared", async () => {
    const allTime = (await getDetailTrends(REGION, {}))!;
    expect(allTime.notCompared).toBe("all-time");
    expect(allTime.growing).toEqual([]);
    expect(allTime.newAos.aos.map(({ id }) => id)).toEqual([103]);
    expect(allTime.newSince).toBe("the last 12 months");
    // The mistyped 1999 workout does not stretch the chart.
    expect(allTime.points[0].date > addDays(today, -900)).toBe(true);
    expect(
      (await getDetailTrends(REGION, { range: "This Week" }))!.notCompared,
    ).toBe("filling-up");
  });

  it("counts one PAX's own posts, Qs and AOs", async () => {
    const pax = (await getDetailTrends({ level: "pax", id: 900 }, YEAR))!;
    const leader = (await getDetailTrends({ level: "pax", id: 101 }, YEAR))!;
    expect(pax.totals).toMatchObject({ qs: 0, aos: 5 });
    expect(pax.newAos.aos.map(({ id }) => id)).toEqual([103]);
    expect(leader.totals.qs).toBe(leader.totals.posts);
    expect(leader.prior).not.toBeNull();
    expect(leader.unit).toBe("fourWeeks");
    expect(leader.points).toHaveLength(13);
    expect(leader.points.every(({ current }) => current.posts === 4)).toBe(
      true,
    );
    expect(leader.health).toBeNull();
  });

  it("returns nothing for bad dates, bad ids or with DuckDB off", async () => {
    expect(await getDetailTrends(REGION, { startDate: "x'" })).toBeNull();
    expect(await getDetailTrends({ level: "ao", id: NaN }, {})).toBeNull();
    process.env.DUCKDB_STATS_REGION_ENABLED = "false";
    try {
      expect(await getDetailTrends(REGION, {})).toBeNull();
    } finally {
      delete process.env.DUCKDB_STATS_REGION_ENABLED;
    }
  });
});

describe("buildDetailTrend by month", () => {
  const months = (level: DetailScope["level"], start: string | null) =>
    buildDetailTrend(
      level,
      ["2020-01-01", "2023-05-01", "2023-06-01"].map((bucket) => ({
        bucket,
        cur: true,
        posts: 1,
      })),
      { start, end: "2023-07-15", prior: null },
      "month",
      false,
    ).map(({ date }) => date);

  it("leaves out months the dates only partly cover", () => {
    expect(months("region", "2023-04-10")).toEqual([
      "2023-05-01",
      "2023-06-01",
    ]);
    expect(months("region", "2023-05-01")).toEqual([
      "2023-05-01",
      "2023-06-01",
    ]);
  });

  it("drops a lone early month, but not for one PAX", () => {
    expect(months("ao", null)[0]).toBe("2023-05-01");
    expect(months("pax", null)[0]).toBe("2020-01-01");
  });
});
