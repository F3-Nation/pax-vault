/**
 * Loader for the Nation, Sector, Territory and Area pages: fetch, normalize to
 * plain JSON, cache. Returns null on an unexpected error so the page can say
 * the data is unavailable.
 */
import { getOrgPageData, ORG_CAPABILITY } from "@/lib/bq/org-page";
import { cacheStatsData, getStatsReleaseIdentity } from "@/lib/cache";
import { utcToday, type OrgPeriod } from "@/lib/dateRange";
import { DuckDbDependencyError } from "@/lib/duckdb/errors";
import { normalizeDeep } from "@/lib/normalize";
import { reportError } from "@/lib/observability";
import type { OrgPageData, OrgScope } from "@/lib/orgPage";

export async function loadOrgPageData(
  scope: OrgScope,
  period: OrgPeriod,
  userIdentifier?: string,
): Promise<OrgPageData | null> {
  const capability = ORG_CAPABILITY[scope.level];
  const id = scope.level === "nation" ? "all" : String(scope.id);
  try {
    // Keyed on the org, period and day, NOT on the user. The day matters
    // because every period counts back from today.
    return await cacheStatsData<OrgPageData>(
      async () =>
        normalizeDeep<OrgPageData>(
          await getOrgPageData(scope, period, userIdentifier),
        ),
      ["org-page-data", scope.level, id, period, utcToday()],
      [`${scope.level}-${id}`],
      getStatsReleaseIdentity(capability),
      capability,
    );
  } catch (error) {
    if (error instanceof DuckDbDependencyError) throw error;
    reportError(error, {
      scope: `stats/${scope.level}`,
      user: userIdentifier,
      extra: { id, period },
    });
    return null;
  }
}
