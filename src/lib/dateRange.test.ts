import { describe, expect, it } from "vitest";
import {
  buildRangeDates,
  filterWindow,
  orgPeriodSpans,
  parseOrgPeriod,
  periodQuery,
  spanDays,
} from "./dateRange";

describe("buildRangeDates", () => {
  // 2026-12-28 is a Monday; 2026-01-04 is a Sunday.
  it.each([
    ["This Week", "2026-12-28", "2026-12-28", undefined],
    ["This Week", "2026-01-04", "2025-12-29", undefined],
    ["Last Week", "2026-01-04", "2025-12-22", "2025-12-28"],
    ["This Month", "2026-12-28", "2026-12-01", undefined],
    ["Last Month", "2026-01-04", "2025-12-01", "2025-12-31"],
    ["Last Month", "2028-03-10", "2028-02-01", "2028-02-29"],
    ["Last 30 Days", "2026-12-28", "2026-11-28", undefined],
    ["Last 90 Days", "2026-12-28", "2026-09-29", undefined],
    ["Last 180 Days", "2026-12-28", "2026-07-01", undefined],
    ["Last 12 Months", "2026-12-28", "2025-12-29", undefined],
    ["Last 12 Months", "2028-02-29", "2027-03-01", undefined],
    ["YTD", "2026-01-01", "2026-01-01", undefined],
    ["Prior Year", "2026-12-28", "2025-01-01", "2025-12-31"],
    ["All History", "2026-12-28", undefined, undefined],
    [undefined, "2026-12-28", undefined, undefined],
  ])("%s on %s", (range, today, startDate, endDate) => {
    const dates = buildRangeDates(range, today);
    expect(dates.startDate).toBe(startDate);
    expect(dates.endDate).toBe(endDate);
  });
});

describe("orgPeriodSpans", () => {
  it.each(["Last 30 Days", "Last 90 Days", "Last 180 Days"] as const)(
    "%s compares with an equally long period ending the day before",
    (period) => {
      const { current, prior } = orgPeriodSpans(period, "2026-03-05");
      expect(spanDays(prior!)).toBe(spanDays(current!));
      expect(Date.parse(current!.start) - Date.parse(prior!.end)).toBe(
        86_400_000,
      );
    },
  );

  it("compares 12 months with the 12 months before", () => {
    expect(orgPeriodSpans("Last 12 Months", "2026-12-28")).toEqual({
      current: { start: "2025-12-29", end: "2026-12-28" },
      prior: { start: "2024-12-29", end: "2025-12-28" },
    });
  });

  it("compares year to date with the same dates last year", () => {
    expect(orgPeriodSpans("YTD", "2026-01-01")).toEqual({
      current: { start: "2026-01-01", end: "2026-01-01" },
      prior: { start: "2025-01-01", end: "2025-01-01" },
    });
    expect(orgPeriodSpans("YTD", "2028-02-29").prior).toEqual({
      start: "2027-01-01",
      end: "2027-02-28",
    });
  });

  it("has nothing to compare for all time", () => {
    expect(orgPeriodSpans("All History", "2026-12-28")).toEqual({
      current: null,
      prior: null,
    });
  });
});

describe("period in the URL", () => {
  it("falls back to 12 months for missing or unknown values", () => {
    expect(parseOrgPeriod(undefined)).toBe("Last 12 Months");
    expect(parseOrgPeriod("This Week")).toBe("Last 12 Months");
    expect(parseOrgPeriod(["YTD", "Last 30 Days"])).toBe("YTD");
  });

  it("omits each target page's own default", () => {
    expect(periodQuery("Last 12 Months", "org")).toBe("");
    expect(periodQuery("Last 12 Months", "detail")).toBe(
      "?range=Last+12+Months",
    );
    expect(periodQuery("All History", "detail")).toBe("");
    expect(periodQuery("All History", "org")).toBe("?range=All+History");
  });
});

describe("filterWindow", () => {
  const today = "2026-12-30"; // a Wednesday

  it.each([
    ["Last Week", "2026-12-21", "2026-12-27", "2026-12-14", "2026-12-20"],
    ["This Month", "2026-12-01", "2026-12-30", "2026-11-01", "2026-11-30"],
    ["Last Month", "2026-11-01", "2026-11-30", "2026-10-01", "2026-10-31"],
    ["Last 30 Days", "2026-11-30", "2026-12-30", "2026-10-30", "2026-11-29"],
    ["Last 12 Months", "2025-12-31", "2026-12-30", "2024-12-31", "2025-12-30"],
    ["YTD", "2026-01-01", "2026-12-30", "2025-01-01", "2025-12-30"],
    ["Prior Year", "2025-01-01", "2025-12-31", "2024-01-01", "2024-12-31"],
  ])("compares %s with the period before", (range, start, end, from, to) => {
    expect(filterWindow({ range }, today)).toEqual({
      start,
      end,
      prior: { start: from, end: to },
    });
  });

  it("compares this month with the end of a shorter month", () => {
    expect(filterWindow({ range: "This Month" }, "2026-03-31")!.prior).toEqual({
      start: "2026-02-01",
      end: "2026-02-28",
    });
  });

  it("agrees with the org pages for the periods they share", () => {
    for (const range of [
      "Last 30 Days",
      "Last 90 Days",
      "Last 180 Days",
      "YTD",
      "Last 12 Months",
    ] as const)
      expect(filterWindow({ range }, today)!.prior).toEqual(
        orgPeriodSpans(range, today).prior,
      );
  });

  it("lets explicit dates win and never runs past today", () => {
    expect(
      filterWindow(
        { range: "YTD", startDate: "2026-12-01", endDate: "2030-01-01" },
        today,
      ),
    ).toEqual({
      start: "2026-12-01",
      end: today,
      prior: { start: "2026-11-01", end: "2026-11-30" },
    });
  });

  it("does not compare all time or a short range still filling up", () => {
    expect(filterWindow({}, today)).toEqual({
      start: null,
      end: today,
      prior: null,
    });
    expect(filterWindow({ range: "This Week" }, today)!.prior).toBeNull();
    expect(
      filterWindow({ range: "This Month" }, "2026-12-14")!.prior,
    ).not.toBeNull();
  });

  it("refuses dates that are malformed, impossible or backwards", () => {
    for (const dates of [
      { startDate: "2026-1-1" },
      { startDate: "2026-02-30" },
      { endDate: "'; DROP TABLE pv_events; --" },
      { startDate: "2026-05-01", endDate: "2026-04-01" },
      { startDate: "2027-05-01" },
    ])
      expect(filterWindow(dates, today)).toBeNull();
  });
});
