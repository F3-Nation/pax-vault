import { describe, expect, it } from "vitest";
import {
  percentChange,
  strugglingRegions,
  type RegionHealthRow,
} from "./orgPage";

const healthy: RegionHealthRow = {
  id: 1,
  name: "Healthy",
  last_date: "2026-12-27",
  days_since_last: 1,
  logged_workouts: 200,
  workouts: 100,
  posts: 1000,
  prior_posts: 1000,
  eligible: true,
  fngs: 10,
  top_q_share: 0.2,
};
const check = (overrides: Partial<RegionHealthRow>) =>
  strugglingRegions([{ ...healthy, ...overrides }])[0];

describe("percentChange", () => {
  it("compares only like-for-like values", () => {
    expect(
      percentChange({ value: 500, likeCurrent: 110, likePrior: 100 }),
    ).toBeCloseTo(10);
    expect(
      percentChange({ value: 500, likeCurrent: 0, likePrior: 0 }),
    ).toBeNull();
    expect(
      percentChange({ value: 500, likeCurrent: null, likePrior: null }),
    ).toBeNull();
  });
});

describe("strugglingRegions", () => {
  it("does not list a healthy region", () => {
    expect(check({})).toBeUndefined();
  });

  it("lists a region once posts are down 20%", () => {
    expect(check({ posts: 801 })).toBeUndefined();
    expect(check({ posts: 800 })?.postsChange).toBeCloseTo(-20);
  });

  it("never compares a region without full history", () => {
    expect(check({ posts: 100, eligible: false })).toBeUndefined();
  });

  it("lists a region after 30 quiet days, but not a short trial", () => {
    const quiet = { days_since_last: 30, last_date: "2026-11-28" };
    expect(check({ days_since_last: 29 })).toBeUndefined();
    expect(check(quiet)?.quietSince).toBe("2026-11-28");
    expect(check({ ...quiet, logged_workouts: 9 })).toBeUndefined();
    expect(check({ ...quiet, logged_workouts: 10 })).toBeDefined();
  });

  it("uses Q load and FNGs as extra reasons only", () => {
    expect(check({ top_q_share: 0.9, fngs: 0 })).toBeUndefined();
    expect(check({ posts: 500, top_q_share: 0.5, fngs: 1 })).toMatchObject({
      topQShare: 0.5,
      fewFngs: 1,
    });
    expect(check({ posts: 500, top_q_share: 0.49, fngs: 2 })).toMatchObject({
      topQShare: null,
      fewFngs: null,
    });
  });

  it("does not judge Qs or FNGs on fewer than 50 workouts", () => {
    const weak = { posts: 500, top_q_share: 1, fngs: 0 };
    expect(check({ ...weak, workouts: 49 })).toMatchObject({
      topQShare: null,
      fewFngs: null,
    });
    expect(check({ ...weak, workouts: 50 })).toMatchObject({
      topQShare: 1,
      fewFngs: 0,
    });
  });

  it("puts the steepest drop first and quiet regions last", () => {
    const rows = [
      { ...healthy, name: "Quiet", eligible: false, days_since_last: 90 },
      { ...healthy, name: "Down 30", posts: 700 },
      { ...healthy, name: "Down 60", posts: 400 },
    ];
    expect(strugglingRegions(rows).map((region) => region.name)).toEqual([
      "Down 60",
      "Down 30",
      "Quiet",
    ]);
  });
});
