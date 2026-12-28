/**
 * Territory stats data loader: fetch, normalize to plain JSON, cache.
 * Returns null on an unexpected error so the page can show its empty state.
 */
import type { TerritoryData } from "@/lib/types";
import { DuckDbDependencyError } from "@/lib/duckdb/errors";
import { getPageData } from "@/lib/bq/territories";
import { cacheStatsData, getStatsReleaseIdentity } from "@/lib/cache";
import type { DateRangeFilters } from "@/lib/filters";
import { normalizeDeep } from "@/lib/normalize";
import { reportError } from "@/lib/observability";

export async function loadTerritoryData(
  territoryId: number,
  userIdentifier?: string,
  filters?: DateRangeFilters,
): Promise<TerritoryData | null> {
  try {
    // Cache key is entity-scoped (territory + filters), NOT user-scoped.
    return await cacheStatsData<TerritoryData>(
      async () => {
        const data = normalizeDeep<TerritoryData>(
          await getPageData(territoryId, userIdentifier, filters),
        );
        return {
          ...data,
          areaBreakdown: data.areaBreakdown ?? [],
          charts: data.charts ?? [],
        };
      },
      [
        "territory-page-data",
        String(territoryId),
        JSON.stringify(filters ?? {}),
      ],
      [`territory-${territoryId}`],
      getStatsReleaseIdentity("stats_territory"),
      "stats_territory",
    );
  } catch (err) {
    if (err instanceof DuckDbDependencyError) throw err;
    reportError(err, {
      scope: "stats/territory",
      user: userIdentifier,
      extra: { territoryId },
    });
    return null;
  }
}
