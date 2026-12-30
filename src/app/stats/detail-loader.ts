/**
 * Loader for the trend sections of the Region, AO and PAX pages. They are an
 * addition to those pages, so any failure returns null and hides them rather
 * than taking the page down.
 */
import { DETAIL_CAPABILITY, getDetailTrends } from "@/lib/bq/detail-trends";
import { cacheStatsData, getStatsReleaseIdentity } from "@/lib/cache";
import { utcToday } from "@/lib/dateRange";
import type { DetailScope, DetailTrends } from "@/lib/detailTrends";
import { isDuckDbEnabled } from "@/lib/duckdb/query";
import type { StatsFilters } from "@/lib/filters";
import { normalizeDeep } from "@/lib/normalize";
import { reportError } from "@/lib/observability";

export async function loadDetailTrends(
  scope: DetailScope,
  filters: StatsFilters,
  userIdentifier?: string,
): Promise<DetailTrends | null> {
  const capability = DETAIL_CAPABILITY[scope.level];
  if (!isDuckDbEnabled(process.env, capability)) return null;
  const today = utcToday();
  try {
    // Keyed on the page, filters and day, NOT on the user. The day matters
    // because most ranges count back from today.
    return await cacheStatsData<DetailTrends | null>(
      async () => {
        const trends = await getDetailTrends(scope, filters, today);
        return trends && normalizeDeep<DetailTrends>(trends);
      },
      [
        "detail-trends",
        scope.level,
        String(scope.id),
        JSON.stringify(filters),
        today,
      ],
      [`${scope.level}-${scope.id}`],
      getStatsReleaseIdentity(capability),
      capability,
    );
  } catch (error) {
    reportError(error, {
      scope: `stats/${scope.level}:trends`,
      user: userIdentifier,
      extra: { id: scope.id },
    });
    return null;
  }
}
