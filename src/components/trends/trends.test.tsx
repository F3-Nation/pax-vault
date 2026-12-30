import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { DetailTrends } from "@/lib/detailTrends";

vi.mock("next/navigation", () => ({ usePathname: () => "/stats/ao/7" }));

import { AOBreakdownCard } from "@/components/region/AOBreakdownCard";
import { AoHighlights } from "./AoHighlights";
import { DetailHealthSection } from "./DetailHealth";
import { DetailTrendsSection, lastYearQuery } from "./DetailTrends";

const trends: DetailTrends = {
  period: "the last 90 days",
  priorPeriod: "the 90 days before",
  totals: { posts: 110, uniquePax: 30, uniqueQs: 5, fngs: 4, workouts: 12 },
  prior: { posts: 100, uniquePax: 30, uniqueQs: 10, fngs: 0, workouts: 12 },
  notCompared: null,
  unit: "week",
  points: [],
  aoPosts: null,
  growing: [{ id: 3, name: "Growing", change: 25 }],
  newAos: {
    count: 9,
    aos: [{ id: 4, name: "Fresh", firstDate: "2026-11-02" }],
  },
  newSince: "the last 90 days",
  health: null,
};

const section = (over: Partial<DetailTrends>, filters = "") =>
  renderToStaticMarkup(
    <DetailTrendsSection
      level="ao"
      trends={{ ...trends, ...over }}
      filters={filters}
    />,
  );

describe("DetailTrendsSection", () => {
  it("shows each total with its change and the earlier number", () => {
    const html = section({});
    expect(html).toContain("10.0%");
    expect(html).toContain("from 100");
    expect(html).toContain("Changes compare with the 90 days before.");
    // No FNGs on record before says nothing about growth.
    expect(html).not.toContain("from 0");
  });

  it("offers the last 12 months from all time, keeping other filters", () => {
    const html = section(
      { prior: null, priorPeriod: null, notCompared: "all-time" },
      "typeIds=1%2C2",
    );
    expect(html).toContain(
      'href="/stats/ao/7?typeIds=1%2C2&amp;range=Last+12+Months"',
    );
    expect(lastYearQuery("startDate=2026-01-01&endDate=2026-02-01")).toBe(
      "?range=Last+12+Months",
    );
  });

  it("explains missing changes", () => {
    expect(section({ prior: null, notCompared: "short-history" })).toContain(
      "were not logged here throughout the 90 days before",
    );
    expect(section({ prior: null, notCompared: "filling-up" })).toContain(
      "still filling up",
    );
  });
});

describe("AoHighlights", () => {
  it("keeps the filters in its links and says when the list is cut", () => {
    const html = renderToStaticMarkup(
      <AoHighlights level="region" trends={trends} filters="range=YTD" />,
    );
    expect(html).toContain('href="/stats/ao/3?range=YTD"');
    expect(html).toContain("9 in the last 90 days, newest first");
  });
});

describe("DetailHealthSection", () => {
  const health = {
    period: "the last 12 months",
    priorPeriod: "the 12 months before",
    aos: null,
    topQShare: null,
    newPax: { total: 4, cameBack: 4 },
  };

  it("stays hidden when there is too little to judge", () => {
    expect(
      renderToStaticMarkup(<DetailHealthSection health={health} filters="" />),
    ).toBe("");
  });

  it("says so when no AO needs help", () => {
    expect(
      renderToStaticMarkup(
        <DetailHealthSection health={{ ...health, aos: [] }} filters="" />,
      ),
    ).toContain("None right now");
  });
});

describe("AOBreakdownCard", () => {
  const card = (id: number) =>
    renderToStaticMarkup(
      <AOBreakdownCard
        aos={[{ ao_id: id, ao_name: "AO", beatdowns: 12 }]}
        posts={[
          {
            id,
            posts: 50,
            workouts: 12,
            priorPosts: 100,
            priorWorkouts: 12,
            history: "full",
          },
        ]}
        compared
      />,
    );

  it("adds posts and their change, but not a change for workouts with no AO", () => {
    expect(card(3)).toContain("50 posts");
    expect(card(3)).toContain("50.0%");
    expect(card(0)).toContain("50 posts");
    expect(card(0)).not.toContain("50.0%");
  });
});
