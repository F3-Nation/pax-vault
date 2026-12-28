import { beforeEach, describe, expect, it, vi } from "vitest";

const { getOrgPageData, reportError } = vi.hoisted(() => ({
  getOrgPageData: vi.fn(),
  reportError: vi.fn(),
}));
vi.mock("@/lib/bq/org-page", () => ({
  getOrgPageData,
  ORG_CAPABILITY: { nation: "stats_nation", area: "stats_area" },
}));
vi.mock("@/lib/observability", () => ({ reportError }));

import { DuckDbDependencyError } from "@/lib/duckdb/errors";
import { loadOrgPageData } from "./org-loader";

describe("loadOrgPageData", () => {
  beforeEach(() => vi.clearAllMocks());

  it("keeps metrics whole through normalization", async () => {
    const posts = { total: 10, likeCurrent: 5, likePrior: 4 };
    getOrgPageData.mockResolvedValue({ headline: { posts } });
    const data = await loadOrgPageData({ level: "nation" }, "YTD");
    expect(data!.headline.posts).toEqual(posts);
  });

  it("passes an outage through and reports anything else", async () => {
    getOrgPageData.mockRejectedValueOnce(new DuckDbDependencyError());
    await expect(
      loadOrgPageData({ level: "nation" }, "YTD"),
    ).rejects.toBeInstanceOf(DuckDbDependencyError);
    expect(reportError).not.toHaveBeenCalled();

    getOrgPageData.mockRejectedValueOnce(new Error("bad query"));
    expect(await loadOrgPageData({ level: "area", id: 7 }, "YTD")).toBeNull();
    expect(reportError).toHaveBeenCalledOnce();
  });
});
