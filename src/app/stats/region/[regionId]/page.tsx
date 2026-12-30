/****
 * Region stats page.
 *
 * Responsibilities:
 * - Parse route params and query-string filters.
 * - Normalize filters into a shape understood by the data loader.
 * - Render either an empty-state message or the full region dashboard.
 */

import { loadRegionData } from "./loader";
import { loadDetailTrends } from "@/app/stats/detail-loader";
import { PageHeader } from "@/components/pageHeader";
import { RegionalPageWrapper } from "@/components/region/PageWrapper";
import { Breadcrumb } from "@/components/breadcrumb";
import { buildBreadcrumb } from "@/lib/breadcrumb";
import { orgCrumbs, parentLink } from "@/lib/hierarchy";
import { loadAncestors } from "@/lib/bq/hierarchy";
import { getSessionUser, requireAuth } from "@/lib/auth/server";
import { getRegionPermissionForSession } from "@/lib/auth/permissions";
import { parseFilterParams } from "@/lib/filters";
import { EntityDataUnavailable } from "@/components/EntityDataUnavailable";
import { PreferencesButton } from "@/components/region/PreferencesButton";
import { reportError } from "@/lib/observability";
import { DuckDbDependencyError } from "@/lib/duckdb/errors";
import { DuckDbUnavailable } from "@/components/DuckDbUnavailable";

interface PageProps {
  params: Promise<{ regionId: string }>;
  searchParams?: Promise<{
    categoryIds?: string | string[];
    categoryMode?: string;
    aoIds?: string | string[];
    aoMode?: string;
    range?: string;
    startDate?: string;
    endDate?: string;
    typeIds?: string | string[];
    typeMode?: string;
    tagIds?: string | string[];
    tagMode?: string;
    persist?: string;
  }>;
}

function logPermissionTiming(
  regionId: number,
  durationMs: number,
  outcome: "success" | "failure",
): void {
  if (process.env.ENVIRONMENT !== "staging") return;
  console.info(
    JSON.stringify({
      app: "pax-vault",
      level: "info",
      metric: "stats_region_timing",
      operation: "getRegionPermissionForSession",
      regionId,
      durationMs,
      outcome,
    }),
  );
}

export default async function RegionDetailPage({
  params,
  searchParams,
}: PageProps) {
  await requireAuth();
  const user = await getSessionUser();
  if (!user) throw new Error("User should never be null after requireAuth");

  const { regionId } = await params;
  const searchParamsResolved = searchParams ? await searchParams : undefined;

  const filters = parseFilterParams(searchParamsResolved);

  // Preserve raw query params for downstream UI state (filters, toggles, etc.)
  const categoryIds = searchParamsResolved?.categoryIds;
  const categoryMode = searchParamsResolved?.categoryMode;
  const aoIds = searchParamsResolved?.aoIds;
  const aoMode = searchParamsResolved?.aoMode;
  const range = searchParamsResolved?.range;
  const startDate = searchParamsResolved?.startDate;
  const endDate = searchParamsResolved?.endDate;
  const typeIds = searchParamsResolved?.typeIds;
  const typeMode = searchParamsResolved?.typeMode;
  const tagIds = searchParamsResolved?.tagIds;
  const tagMode = searchParamsResolved?.tagMode;
  const persist = searchParamsResolved?.persist;
  let regionData;
  let trends;
  try {
    [regionData, trends] = await Promise.all([
      loadRegionData(Number(regionId), user.email, { ...filters }),
      loadDetailTrends(
        { level: "region", id: Number(regionId) },
        filters,
        user.email,
      ),
    ]);
  } catch (error) {
    if (error instanceof DuckDbDependencyError) return <DuckDbUnavailable />;
    throw error;
  }

  // Region admins (role_id 3 on this region's org) get an entry point to the
  // preferences editor. The button is optional chrome, so a failed permission
  // lookup hides it rather than taking the whole dashboard down — the
  // preferences page and its API re-check the role either way.
  let canEditPreferences = false;
  const permissionStartedAt = Date.now();
  let permissionOutcome: "success" | "failure" = "failure";
  try {
    const permission = await getRegionPermissionForSession(Number(regionId));
    canEditPreferences = permission.isAdmin;
    permissionOutcome = "success";
  } catch (err) {
    reportError(err, {
      scope: "stats/region:permission",
      user: user.email,
      extra: { regionId },
    });
  } finally {
    logPermissionTiming(
      Number(regionId),
      Date.now() - permissionStartedAt,
      permissionOutcome,
    );
  }

  // Show empty state when region data is missing or empty
  if (!regionData || Object.keys(regionData).length === 0) {
    return <EntityDataUnavailable entity="Region" />;
  }

  // `area_id` is the region's raw parent id, which may be a Territory.
  const ancestors = await loadAncestors(
    "region",
    [regionData.info?.area_id],
    user.email,
  );

  return (
    <main className="flex min-h-screen flex-col items-center justify-start pt-10 pb-10">
      <div className="grid grid-cols-1 gap-6 w-full max-w-6xl pb-6 px-4">
        {/* Breadcrumb */}
        <Breadcrumb
          items={buildBreadcrumb({
            ancestors: orgCrumbs(ancestors),
            current: regionData.info?.region_name ?? "Region",
          })}
        />

        {/* Page Header */}
        <PageHeader
          image={regionData.info?.logo_url ?? undefined}
          name={`F3 ${regionData.info?.region_name}`}
          {...parentLink(ancestors)}
          action={
            canEditPreferences ? (
              <PreferencesButton regionId={Number(regionId)} />
            ) : undefined
          }
        />
        <RegionalPageWrapper
          region_id={Number(regionId)}
          trends={trends}
          region_info={regionData.info!}
          region_summary={regionData.summary}
          region_leaders={regionData.leaders}
          region_kotter={regionData.kotter || []}
          region_upcoming={regionData.upcoming || []}
          region_events={regionData.events || []}
          region_charts={regionData.charts || []}
          region_achievements={regionData.achievements || []}
          region_ao_breakdown={regionData.aoBreakdown || []}
          region_preferences={regionData.preferences}
          searchParams={{
            categoryIds,
            categoryMode,
            aoIds,
            aoMode,
            range,
            startDate,
            endDate,
            typeIds,
            typeMode,
            tagIds,
            tagMode,
            persist,
          }}
        />
      </div>
    </main>
  );
}
