import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Metric, OrgBreakdownRow, OrgPageData } from "@/lib/orgPage";

vi.mock("next/navigation", () => ({ usePathname: () => "/stats/area/7" }));

import { Breakdown } from "./Breakdown";
import { Celebrate } from "./Celebrate";
import { Change } from "./Change";
import { Headline } from "./Headline";
import { reasons } from "./Health";
import { PeriodNav } from "./PeriodNav";
import { sortRows } from "./sortRows";

const metric = (
  total: number | null,
  likeCurrent: number | null = null,
  likePrior: number | null = null,
): Metric => ({ total, likeCurrent, likePrior });

const row = (
  id: number | null,
  name: string,
  posts: Metric,
  history: OrgBreakdownRow["history"] = "full",
): OrgBreakdownRow => ({
  id,
  name,
  aos: 1,
  workouts: 5,
  posts,
  uniquePax: 4,
  uniqueQs: 2,
  fngs: 1,
  history,
});

const ROWS = [
  row(null, "", metric(999)),
  row(1, "Down", metric(50, 50, 100)),
  row(2, "New", metric(80), "new"),
  row(3, "Up", metric(20, 20, 10)),
];

describe("sortRows", () => {
  const names = (key: "change" | "posts" | "name", descending: boolean) =>
    sortRows(ROWS, { key, descending }).map((r) => r.name);

  it("keeps rows without a value last in both directions", () => {
    expect(names("change", true)).toEqual(["Up", "Down", "New", ""]);
    expect(names("change", false)).toEqual(["Down", "Up", "New", ""]);
  });

  it("keeps the row for a missing org at the bottom", () => {
    expect(names("posts", true)).toEqual(["New", "Down", "Up", ""]);
    expect(names("name", false)).toEqual(["Down", "New", "Up", ""]);
  });
});

describe("Breakdown", () => {
  it("links each row with the period and labels newer regions", () => {
    const html = renderToStaticMarkup(
      <Breakdown breakdown={{ level: "region", rows: ROWS }} period="YTD" />,
    );
    expect(html).toContain('href="/stats/region/1?range=YTD"');
    expect(html).toContain("New to PAX Vault");
    expect(html).toContain("No Region");
  });

  it("drops posts and changes when the data has none", () => {
    const html = renderToStaticMarkup(
      <Breakdown
        breakdown={{ level: "area", rows: [row(1, "A", metric(null), null)] }}
        period="Last 12 Months"
      />,
    );
    expect(html).not.toContain("Posts");
    expect(html).not.toContain("Change");
    expect(html).toContain('href="/stats/area/1"');
  });
});

describe("Change", () => {
  it("states the direction in words for screen readers", () => {
    expect(renderToStaticMarkup(<Change percent={-12.34} />)).toMatch(
      /down <\/span>12\.3%/,
    );
    expect(renderToStaticMarkup(<Change percent={0.02} />)).toContain(
      "No change",
    );
  });
});

describe("Headline", () => {
  const data = {
    period: "Last 12 Months",
    comparedRegions: 1,
    headline: {
      posts: metric(300, 110, 100),
      uniquePax: metric(30),
      uniqueQs: metric(10),
      fngs: metric(3),
      workouts: metric(40),
      activePax: 20,
    },
  } as OrgPageData;

  it("explains what the changes cover", () => {
    const html = renderToStaticMarkup(<Headline data={data} />);
    expect(html).toContain("10.0%");
    expect(html).toContain("count only the one region that logged");
  });

  it("explains why there are no changes", () => {
    const html = renderToStaticMarkup(
      <Headline data={{ ...data, comparedRegions: 0 }} />,
    );
    expect(html).toContain("No changes are shown");
  });
});

describe("Celebrate", () => {
  it("renders nothing when there is nothing to celebrate", () => {
    expect(
      renderToStaticMarkup(
        <Celebrate
          period="YTD"
          celebrate={{
            growing: [],
            newRegionCount: 0,
            newRegions: [],
            newAoCount: 0,
            newAos: [],
          }}
        />,
      ),
    ).toBe("");
  });
});

describe("reasons", () => {
  it("states every reason in plain words", () => {
    expect(
      reasons({
        id: 1,
        name: "X",
        postsChange: -34.6,
        quietSince: "2026-09-12",
        topQShare: 0.52,
        fewFngs: 1,
      }),
    ).toEqual([
      "No workouts logged since Sep 12 2026",
      "Posts down 35%",
      "Three PAX led 52% of workouts",
      "Only 1 FNG",
    ]);
  });
});

describe("PeriodNav", () => {
  it("marks the current period and keeps the default out of the URL", () => {
    const html = renderToStaticMarkup(<PeriodNav period="Last 12 Months" />);
    expect(html).toContain('href="/stats/area/7"');
    expect(html).toContain('href="/stats/area/7?range=Last+30+Days"');
    expect(html.match(/aria-current/g)).toHaveLength(1);
  });
});
