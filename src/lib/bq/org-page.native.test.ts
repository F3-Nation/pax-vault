import type { DuckDBConnection, DuckDBInstance } from "@duckdb/node-api";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const { queryBigQuery } = vi.hoisted(() => ({
  queryBigQuery: vi.fn(async (): Promise<unknown[]> => []),
}));
vi.mock("@/lib/db", () => ({ queryBigQuery }));

import { ORG_PERIODS, addDays, utcToday } from "@/lib/dateRange";
import { DuckDbDependencyError } from "@/lib/duckdb/errors";
import { setDuckDbRuntimeForTests } from "@/lib/duckdb/factory";
import type { DuckDbLease } from "@/lib/duckdb/runtime";
import { percentChange, type OrgPageData } from "@/lib/orgPage";
import { buildTrend, getOrgPageData } from "./org-page";

const today = utcToday();
const AREA = { level: "area", id: 10 } as const;
const TERRITORY = { level: "territory", id: 20 } as const;
const SECTOR = { level: "sector", id: 30 } as const;
const NATION = { level: "nation" } as const;

let instance: DuckDBInstance;
let db: DuckDBConnection;
let nextEvent = 1;

/** One workout a week, `from` to `to` weeks ago, led by the region's own Q. */
async function weekly(
  region: { id: number; name: string; area?: number | null },
  from: number,
  to: number,
  pax: number,
  fngs = 1,
) {
  const area = region.area === undefined ? 10 : region.area;
  const first = nextEvent;
  nextEvent += from - to + 1;
  await db.run(`
    INSERT INTO pv_events
    SELECT ${first} + w - ${to}, DATE '${today}' - CAST(w * 7 AS INTEGER),
           ${pax}, ${fngs}, ${region.id * 100}, 'AO ${region.id}',
           ${region.id}, '${region.name}', ${area}, ${area === null ? "NULL" : `'Area ${area}'`},
           20, 'Territory', 30, 'Sector', 1, 0, 0,
           [{'name': 'Bootcamp'}],
           [{'user_id': ${region.id}, 'fartsack': FALSE},
            {'user_id': 900, 'fartsack': FALSE}]
      FROM range(${to}, ${from + 1}) AS r(w)`);
  await db.run(`
    INSERT INTO pv_attendance
    SELECT user_id, event_id, q, event_date FROM pv_events,
           (VALUES (${region.id}, 1), (900, 0)) AS v(user_id, q)
     WHERE event_id BETWEEN ${first} AND ${nextEvent - 1}`);
}

beforeAll(async () => {
  process.env.DUCKDB_ENABLED = "true";
  const api = await import("@duckdb/node-api");
  instance = await api.DuckDBInstance.create(":memory:");
  db = await instance.connect();
  await db.run(`
    CREATE TABLE pv_events(
      event_id INTEGER, event_date DATE, pax_count INTEGER, fng_count INTEGER,
      ao_org_id INTEGER, ao_name VARCHAR, region_org_id INTEGER, region_name VARCHAR,
      area_org_id INTEGER, area_name VARCHAR, territory_org_id INTEGER,
      territory_name VARCHAR, sector_org_id INTEGER, sector_name VARCHAR,
      first_f_ind INTEGER, second_f_ind INTEGER, third_f_ind INTEGER,
      types STRUCT("name" VARCHAR)[],
      attendance STRUCT(user_id INTEGER, fartsack BOOLEAN)[]);
    CREATE TABLE pv_attendance(
      user_id INTEGER, event_instance_id INTEGER, q_ind INTEGER, start_date DATE);
    CREATE TABLE pv_regions(region_id INTEGER, is_active BOOLEAN);
    CREATE TABLE pv_kotter(user_id INTEGER, home_region_id INTEGER, kotter_status VARCHAR);
    INSERT INTO pv_regions VALUES
      (1,TRUE),(2,TRUE),(3,TRUE),(4,TRUE),(5,TRUE),(6,TRUE),(7,TRUE),(8,FALSE),(99,TRUE);
    INSERT INTO pv_kotter VALUES
      (50,1,'Soft Drift'),(51,1,'Soft Drift'),(52,2,'Seasonal'),(53,77,'Seasonal');
  `);
  await weekly({ id: 1, name: "Steady" }, 110, 0, 10);
  await weekly({ id: 2, name: "New" }, 20, 0, 10);
  await weekly({ id: 3, name: "Partial" }, 70, 0, 10);
  await weekly({ id: 4, name: "Quiet" }, 110, 8, 10);
  await weekly({ id: 5, name: "Falling" }, 110, 53, 10);
  await weekly({ id: 5, name: "Falling" }, 52, 0, 5, 0);
  await weekly({ id: 6, name: "Direct", area: null }, 110, 0, 10);
  await weekly({ id: 7, name: "Trial" }, 9, 9, 10);
  await weekly({ id: 8, name: "Closed" }, 110, 20, 10);
  // A typo of six million PAX with two on the list, and a workout in 3034.
  await db.run(`
    UPDATE pv_events SET pax_count = 6865883
     WHERE region_org_id = 1 AND event_date = DATE '${addDays(today, -7)}';
    INSERT INTO pv_events
      SELECT * REPLACE (90001 AS event_id, DATE '3034-03-08' AS event_date)
        FROM pv_events WHERE event_id = 1;
    -- Two PAX new to Steady: one came back within 30 days, one did not.
    INSERT INTO pv_attendance
      SELECT v.user_id, e.event_id, 0, e.event_date
        FROM pv_events e JOIN (VALUES (60, 20), (60, 18), (61, 20), (61, 10))
             AS v(user_id, w) ON e.event_date = DATE '${today}' - v.w * 7
       WHERE e.region_org_id = 1;
  `);

  const lease = {
    releaseId: "fixture",
    releaseSequence: 1,
    release: () => undefined,
    withConnection: async (fn: (connection: unknown) => unknown) =>
      fn({
        query: async (sql: string) =>
          (await db.runAndReadAll(sql)).getRowObjectsJS(),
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

const rowNamed = (page: OrgPageData, name: string) =>
  page.breakdowns.flatMap((b) => b.rows).find((row) => row.name === name)!;

describe("getOrgPageData on DuckDB", () => {
  it.each([NATION, SECTOR, TERRITORY, AREA])(
    "runs every period for the $level page",
    async (scope) => {
      for (const { range } of ORG_PERIODS) {
        const page = await getOrgPageData(scope, range);
        expect(page.headline.workouts.value).toBeGreaterThan(0);
        expect(page.trend!.points.length).toBeGreaterThan(0);
      }
    },
  );

  it("adds up: a parent's workouts, posts and FNGs equal its children's", async () => {
    for (const scope of [NATION, SECTOR, TERRITORY, AREA])
      for (const { range } of ORG_PERIODS) {
        const { headline, breakdowns } = await getOrgPageData(scope, range);
        for (const { rows } of breakdowns) {
          const sum = (pick: (row: (typeof rows)[number]) => number) =>
            rows.reduce((total, row) => total + pick(row), 0);
          expect(sum((r) => r.workouts)).toBe(headline.workouts.value);
          expect(sum((r) => r.posts.value!)).toBe(headline.posts.value);
          expect(sum((r) => r.fngs)).toBe(headline.fngs.value);
        }
      }
  });

  it("labels newer regions instead of giving them a percentage", async () => {
    const page = await getOrgPageData(AREA, "Last 12 Months");
    const describeRow = (name: string) => {
      const row = rowNamed(page, name);
      return [row.history, percentChange(row.posts)];
    };
    expect(describeRow("New")).toEqual(["new", null]);
    expect(describeRow("Partial")).toEqual(["partial", null]);
    expect(rowNamed(page, "Falling").history).toBe("full");
    expect(percentChange(rowNamed(page, "Falling").posts)).toBeLessThan(-40);
    // The headline compares Steady, Quiet, Falling and Closed only.
    expect(page.comparedRegions).toBe(4);
    expect(page.headline.posts.likeCurrent).toBeLessThan(
      page.headline.posts.value!,
    );
  });

  it("ignores impossible counts and future dates", async () => {
    const page = await getOrgPageData(AREA, "All History");
    // 110 workouts of 10, plus the typo counted from its two attendees.
    expect(rowNamed(page, "Steady").workouts).toBe(111);
    expect(rowNamed(page, "Steady").posts.value).toBe(1102);
    expect(page.trend!.points.at(-1)!.date < today).toBe(true);
    expect(rowNamed(page, "Steady").history).toBeNull();
  });

  it("keeps regions that have no Area in their own row", async () => {
    const page = await getOrgPageData(TERRITORY, "Last 12 Months");
    expect(page.breakdowns).toHaveLength(1);
    expect(page.breakdowns[0].rows.map((row) => row.id).sort()).toEqual([
      10,
      null,
    ]);
    const sector = await getOrgPageData(SECTOR, "Last 12 Months");
    expect(sector.breakdowns.map((b) => b.level)).toEqual([
      "territory",
      "area",
    ]);
  });

  it("celebrates new regions and AOs but not trials", async () => {
    const { celebrate } = await getOrgPageData(NATION, "Last 12 Months");
    expect(celebrate!.newRegions.map((r) => r.name)).toEqual(["New"]);
    expect(celebrate!.newRegionCount).toBe(1);
    // A new region's first AO is not also announced as a new AO.
    expect(celebrate!.newAoCount).toBe(0);
  });

  it("names struggling regions for the last 12 months whatever the period", async () => {
    const [year, month] = await Promise.all([
      getOrgPageData(NATION, "Last 12 Months"),
      getOrgPageData(NATION, "Last 30 Days"),
    ]);
    expect(month.health).toEqual(year.health);
    const listed = year.health!.struggling;
    // Not listed: a trial, a closed region, or one that is merely new.
    expect(listed.map((region) => region.name).sort()).toEqual([
      "Falling",
      "Quiet",
    ]);
    expect(listed.find((r) => r.name === "Quiet")!.quietSince).toBe(
      addDays(today, -56),
    );
    expect(listed.find((r) => r.name === "Falling")).toMatchObject({
      quietSince: null,
      topQShare: 1,
      fewFngs: 0,
    });
  });

  it("counts Kotter statuses for the scope's regions and returning PAX", async () => {
    const { health } = await getOrgPageData(NATION, "Last 12 Months");
    expect(health!.kotter).toEqual([
      { status: "Soft Drift", pax: 2 },
      { status: "Seasonal", pax: 1 },
    ]);
    expect(health!.newPax).toEqual({ total: 2, cameBack: 1 });
  });

  it("reports how many active regions log here, on the Nation page only", async () => {
    const nation = await getOrgPageData(NATION, "Last 12 Months");
    // Eight active regions; all but 99 logged. Closed region 8 is not counted.
    expect(nation.footprint!.coverage).toEqual({ logging: 7, total: 8 });
    expect(nation.footprint!.types).toEqual([
      { name: "Bootcamp", workouts: nation.headline.workouts.value },
    ]);
    const area = await getOrgPageData(AREA, "Last 12 Months");
    expect(area.footprint!.coverage).toBeNull();
  });

  it("returns an empty page for an org with no workouts", async () => {
    const page = await getOrgPageData({ level: "area", id: 555 }, "YTD");
    expect(page.headline.workouts.value).toBe(0);
    expect(page.breakdowns[0].rows).toEqual([]);
    expect(page.health!.struggling).toEqual([]);
  });

  it("does not touch BigQuery", () => {
    expect(queryBigQuery).not.toHaveBeenCalled();
  });
});

describe("getOrgPageData on the BigQuery fallback", () => {
  it("keeps totals and tables, hides the rest, and has no Nation page", async () => {
    vi.stubEnv("DUCKDB_ENABLED", "false");
    queryBigQuery.mockResolvedValue([
      {
        info: null,
        summary: { event_count: 9, unique_pax: 8, unique_qs: 3, fng_count: 1 },
        areaBreakdown: [{ area_id: 10, area_name: "Area 10", event_count: 9 }],
      },
    ]);
    const page = await getOrgPageData(TERRITORY, "Last 12 Months");
    expect(page.headline.workouts.value).toBe(9);
    expect(page.headline.posts.value).toBeNull();
    expect(page.breakdowns[0].rows[0]).toMatchObject({ id: 10, workouts: 9 });
    expect(page.trend ?? page.celebrate ?? page.footprint).toBeNull();
    expect(page.health).toBeNull();
    await expect(getOrgPageData(NATION, "YTD")).rejects.toBeInstanceOf(
      DuckDbDependencyError,
    );
    vi.unstubAllEnvs();
  });
});

describe("buildTrend", () => {
  const values = { posts: 1, uniquePax: 1, uniqueQs: 1, fngs: 0 };

  it("fills gaps, drops the incomplete oldest week, and pairs the prior period", () => {
    const spans = {
      current: { start: "2026-03-01", end: "2026-05-31" }, // 92 days
      prior: { start: "2025-11-29", end: "2026-02-28" },
    };
    const trend = buildTrend(
      [
        { bucket: 0, cur: true, ...values },
        { bucket: 0, cur: false, ...values, posts: 7 },
        { bucket: 13, cur: true, ...values },
      ],
      spans,
      "2026-05-31",
      3,
    );
    expect(trend.unit).toBe("week");
    expect(trend.points).toHaveLength(13);
    expect(trend.points[0]).toMatchObject({
      date: "2026-03-02",
      current: { posts: 0 },
    });
    expect(trend.points.at(-1)).toMatchObject({
      date: "2026-05-25",
      current: { posts: 1 },
      prior: { posts: 7 },
    });
  });

  it("uses whole calendar months for all time, without the current one", () => {
    const trend = buildTrend(
      [
        { bucket: "2026-01-01", cur: true, ...values },
        { bucket: "2026-04-01", cur: true, ...values },
      ],
      { current: null, prior: null },
      "2026-04-10",
      0,
    );
    expect(trend.points.map((point) => point.date)).toEqual([
      "2026-01-01",
      "2026-02-01",
      "2026-03-01",
    ]);
  });
});
