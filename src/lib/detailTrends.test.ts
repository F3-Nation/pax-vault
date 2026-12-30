import { describe, expect, it } from "vitest";
import { filterWindow } from "./dateRange";
import {
  aoSignals,
  detailTrendUnit,
  fastestGrowing,
  healthWindow,
  windowLabels,
  type AoHealthRow,
} from "./detailTrends";
import type { StatsFilters } from "./filters";

const today = "2026-12-30";
const window = (filters: StatsFilters) => filterWindow(filters, today)!;

const ao = (over: Partial<AoHealthRow>): AoHealthRow => ({
  id: 1,
  name: "AO",
  posts: 100,
  workouts: 50,
  priorPosts: 100,
  priorWorkouts: 50,
  history: "full",
  lastDate: "2026-12-28",
  daysSinceLast: 2,
  recentWeeks: 12,
  ...over,
});

describe("windowLabels", () => {
  it.each([
    [{}, "all time", null],
    [{ endDate: "2025-06-30" }, "all time up to Jun 30 2025", null],
    [{ range: "YTD" }, "this year", "the same dates last year"],
    [{ range: "This Week" }, "this week", null],
    [
      { startDate: "2026-03-01", endDate: "2026-04-15" },
      "Mar 1 2026 to Apr 15 2026",
      "the 46 days before",
    ],
    // An explicit date wins, so the range's name would be wrong.
    [
      { range: "YTD", startDate: "2026-12-01" },
      "Dec 1 2026 to Dec 30 2026",
      "the 30 days before",
    ],
  ])("%j", (filters, period, priorPeriod) => {
    expect(windowLabels(filters, window(filters))).toEqual({
      period,
      priorPeriod,
    });
  });
});

describe("detailTrendUnit", () => {
  it("keeps charts readable for each page", () => {
    const month = window({ range: "Last 30 Days" });
    const year = window({ range: "Last 12 Months" });
    expect(detailTrendUnit("region", month)).toBe("day");
    expect(detailTrendUnit("ao", month)).toBe("week");
    expect(detailTrendUnit("region", year)).toBe("week");
    expect(detailTrendUnit("pax", year)).toBe("fourWeeks");
    expect(detailTrendUnit("pax", window({}))).toBe("month");
    expect(detailTrendUnit("ao", window({ startDate: "2020-01-01" }))).toBe(
      "month",
    );
  });
});

describe("healthWindow", () => {
  it("follows long ranges and widens short ones to 12 months", () => {
    const health = (filters: StatsFilters) =>
      healthWindow(filters, window(filters), today);
    expect(health({ range: "Last 90 Days" }).period).toBe("the last 90 days");
    expect(health({ range: "Last 30 Days" }).period).toBe("the last 12 months");
    expect(health({}).current).toEqual({ start: "2025-12-31", end: today });
    expect(
      health({ startDate: "2026-03-01", endDate: "2026-04-15" }),
    ).toMatchObject({
      period: "the 12 months up to Apr 15 2026",
      current: { start: "2025-04-16", end: "2026-04-15" },
    });
  });
});

describe("fastestGrowing", () => {
  it("skips small, new, unnamed and catching-up AOs", () => {
    const rows = [
      ao({ id: 1, posts: 120 }),
      ao({ id: 2, posts: 150 }),
      ao({ id: 3, posts: 90, priorPosts: 20 }),
      ao({ id: 4, posts: 500, history: "partial" }),
      ao({ id: 0, posts: 500 }),
      ao({ id: 5, posts: 900, workouts: 400 }),
      ao({ id: 6, posts: 80 }),
    ];
    expect(fastestGrowing(rows, 5).map(({ id }) => id)).toEqual([2, 1]);
    expect(fastestGrowing(rows, 1)).toHaveLength(1);
  });
});

describe("aoSignals", () => {
  it("lists steep drops first, then AOs that met regularly and stopped", () => {
    const quiet = { posts: 95, daysSinceLast: 40, lastDate: "2026-11-20" };
    expect(
      aoSignals([
        ao({ id: 1, ...quiet }),
        ao({ id: 2, posts: 70 }),
        ao({ id: 3, posts: 50 }),
        // Now and then is normal for this one.
        ao({ id: 4, ...quiet, recentWeeks: 3 }),
        // Closed long ago.
        ao({ id: 5, posts: 0, daysSinceLast: 300 }),
        // Too small, or not around long enough, to judge.
        ao({ id: 6, posts: 5, priorPosts: 20 }),
        ao({ id: 7, posts: 5, history: "partial" }),
      ]),
    ).toEqual([
      { id: 3, name: "AO", postsChange: -50, quietSince: null },
      { id: 2, name: "AO", postsChange: -30, quietSince: null },
      { id: 1, name: "AO", postsChange: null, quietSince: "2026-11-20" },
    ]);
  });
});
