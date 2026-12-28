import { describe, expect, it } from "vitest";
import {
  ancestorsOf,
  buildOrgIndex,
  orgCrumbs,
  parentLink,
  resolveAncestors,
  type OrgNode,
} from "./hierarchy";
import { buildBreadcrumb } from "./breadcrumb";

const node = (
  level: OrgNode["level"],
  id: number,
  name: string,
  parent_id: number | null = null,
  alt_parent_id: number | null = null,
): OrgNode => ({
  level,
  id,
  name,
  parent_id,
  alt_parent_id,
  logo_url: null,
  is_active: true,
});

const index = buildOrgIndex([
  node("sector", 1, "Southeast"),
  node("territory", 10, "Georgia", 1),
  node("area", 100, "Atlanta", 10, 1),
  node("area", 101, "Raw parent", null, 10), // BigQuery: territory in sector_id
  node("area", 102, "Germany", null, 1), // no territory
  node("region", 1000, "Peachtree", 100),
  node("region", 1001, "Bing", 10), // no area
  node("region", 1002, "Orphan"),
  node("region", 1003, "Self", 1003),
]);
const names = (orgs: OrgNode[]) => orgs.map((org) => org.name);

describe("org hierarchy", () => {
  it("resolves the full chain, highest first", () => {
    expect(names(resolveAncestors(index, "ao", [1000]))).toEqual([
      "Southeast",
      "Georgia",
      "Atlanta",
      "Peachtree",
    ]);
  });

  it("takes a parent's level from the org, not from the column it came from", () => {
    expect(names(ancestorsOf(index, 101))).toEqual(["Southeast", "Georgia"]);
    const aoUnderArea = resolveAncestors(index, "ao", [100]);
    expect(names(aoUnderArea)).toEqual(["Southeast", "Georgia", "Atlanta"]);
    expect(parentLink(aoUnderArea)).toEqual({
      link: "/stats/area/100",
      linkName: "Atlanta",
    });
  });

  it("skips levels that do not apply", () => {
    expect(names(ancestorsOf(index, 102))).toEqual(["Southeast"]);
    expect(names(ancestorsOf(index, 1001))).toEqual(["Southeast", "Georgia"]);
  });

  it("ignores missing, unknown and same-or-lower-level parents", () => {
    expect(ancestorsOf(index, 1002)).toEqual([]);
    expect(ancestorsOf(index, 1003)).toEqual([]);
    expect(resolveAncestors(index, "area", [null, undefined, 9, 1000])).toEqual(
      [],
    );
    expect(parentLink([])).toEqual({});
  });

  it("builds a breadcrumb trail from the ancestors", () => {
    expect(
      buildBreadcrumb({
        ancestors: orgCrumbs(ancestorsOf(index, 100)),
        current: "Atlanta",
      }),
    ).toEqual([
      { label: "Home", href: "/" },
      { label: "Nation", href: "/stats/nation" },
      { label: "Southeast", href: "/stats/sector/1" },
      { label: "Georgia", href: "/stats/territory/10" },
      { label: "Atlanta" },
    ]);
  });
});
