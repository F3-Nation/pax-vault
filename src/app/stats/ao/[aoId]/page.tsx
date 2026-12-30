/****
 * AO stats page.
 *
 * Responsibilities:
 * - Parse route params and query-string filters.
 * - Normalize filters into a shape understood by the data loader.
 * - Render either an empty-state message or the full AO dashboard.
 */

import { loadAOData } from "./loader";
import { loadDetailTrends } from "@/app/stats/detail-loader";
import { PageHeader } from "@/components/pageHeader";
import { AOPageWrapper } from "@/components/ao/PageWrapper";
import { Breadcrumb } from "@/components/breadcrumb";
import { buildBreadcrumb } from "@/lib/breadcrumb";
import { orgCrumbs, parentLink } from "@/lib/hierarchy";
import { loadAncestors } from "@/lib/bq/hierarchy";
import { getSessionUser, requireAuth } from "@/lib/auth/server";
import { parseFilterParams } from "@/lib/filters";
import { EntityDataUnavailable } from "@/components/EntityDataUnavailable";
import { DuckDbDependencyError } from "@/lib/duckdb/errors";
import { DuckDbUnavailable } from "@/components/DuckDbUnavailable";

interface PageProps {
  params: Promise<{ aoId: string }>;
  searchParams?: Promise<{
    categoryIds?: string | string[];
    categoryMode?: string;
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

export default async function AODetailPage({
  params,
  searchParams,
}: PageProps) {
  await requireAuth();
  const user = await getSessionUser();
  if (!user) throw new Error("User should never be null after requireAuth");

  const { aoId } = await params;
  const searchParamsResolved = searchParams ? await searchParams : undefined;

  const filters = parseFilterParams(searchParamsResolved);

  // Preserve raw query params for downstream UI state (filters, toggles, etc.)
  const categoryIds = searchParamsResolved?.categoryIds;
  const categoryMode = searchParamsResolved?.categoryMode;
  const range = searchParamsResolved?.range;
  const startDate = searchParamsResolved?.startDate;
  const endDate = searchParamsResolved?.endDate;
  const typeIds = searchParamsResolved?.typeIds;
  const typeMode = searchParamsResolved?.typeMode;
  const tagIds = searchParamsResolved?.tagIds;
  const tagMode = searchParamsResolved?.tagMode;
  const persist = searchParamsResolved?.persist;
  let aoData;
  let trends;
  try {
    [aoData, trends] = await Promise.all([
      loadAOData(Number(aoId), user.email, { ...filters }),
      loadDetailTrends({ level: "ao", id: Number(aoId) }, filters, user.email),
    ]);
  } catch (error) {
    if (error instanceof DuckDbDependencyError) return <DuckDbUnavailable />;
    throw error;
  }

  // Show empty state when AO data is missing or empty
  if (!aoData || Object.keys(aoData).length === 0) {
    return <EntityDataUnavailable entity="AO" />;
  }

  // `region_id` is the AO's raw parent id, which may be an org above Region.
  const ancestors = await loadAncestors(
    "ao",
    [aoData.info?.region_id],
    user.email,
  );

  return (
    <main className="flex min-h-screen flex-col items-center justify-start pt-10 pb-10">
      <div className="grid grid-cols-1 gap-6 w-full max-w-6xl pb-6 px-4">
        {/* Breadcrumb */}
        <Breadcrumb
          items={buildBreadcrumb({
            ancestors: orgCrumbs(ancestors),
            current: aoData.info?.ao_name ?? "AO",
          })}
        />

        {/* Page Header */}
        <PageHeader
          image={aoData.info?.logo_url ?? undefined}
          name={aoData.info?.ao_name}
          {...parentLink(ancestors)}
        />
        <AOPageWrapper
          ao_id={Number(aoId)}
          trends={trends}
          ao_info={aoData.info}
          ao_summary={aoData.summary}
          ao_leaders={aoData.leaders}
          ao_upcoming={aoData.upcoming || []}
          ao_events={aoData.events || []}
          ao_preferences={aoData.preferences}
          searchParams={{
            categoryIds,
            categoryMode,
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
