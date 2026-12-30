/****
 * Region stats page.
 *
 * Responsibilities:
 * - Parse route params and query-string filters.
 * - Normalize filters into a shape understood by the data loader.
 * - Render either an empty-state message or the full region dashboard.
 */

import { loadPaxData } from "./loader";
import { loadDetailTrends } from "@/app/stats/detail-loader";
import { PageHeader } from "@/components/pageHeader";
import { PAXPageWrapper } from "@/components/pax/PageWrapper";
import { Breadcrumb } from "@/components/breadcrumb";
import { buildBreadcrumb } from "@/lib/breadcrumb";
import { getSessionUser, requireAuth } from "@/lib/auth/server";
import { parseFilterParams } from "@/lib/filters";
import { EntityDataUnavailable } from "@/components/EntityDataUnavailable";
import { DuckDbDependencyError } from "@/lib/duckdb/errors";
import { DuckDbUnavailable } from "@/components/DuckDbUnavailable";
import { EightBoxButton } from "@/components/pax/eightbox/EightBoxButton";

interface PageProps {
  params: Promise<{ paxId: string }>;
  searchParams?: Promise<{
    categoryIds?: string | string[];
    categoryMode?: string;
    aoIds?: string | string[];
    aoMode?: string;
    regionIds?: string | string[];
    regionMode?: string;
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

export default async function PaxDetailPage({
  params,
  searchParams,
}: PageProps) {
  await requireAuth();
  const user = await getSessionUser();
  if (!user) throw new Error("User should never be null after requireAuth");

  const { paxId } = await params;
  const searchParamsResolved = searchParams ? await searchParams : undefined;

  const filters = parseFilterParams(searchParamsResolved);

  // Preserve raw query params for downstream UI state (filters, toggles, etc.)
  const categoryIds = searchParamsResolved?.categoryIds;
  const categoryMode = searchParamsResolved?.categoryMode;
  const regionIds = searchParamsResolved?.regionIds;
  const regionMode = searchParamsResolved?.regionMode;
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
  let paxData;
  let trends;
  try {
    [paxData, trends] = await Promise.all([
      loadPaxData(Number(paxId), user.email, { ...filters }),
      loadDetailTrends(
        { level: "pax", id: Number(paxId) },
        filters,
        user.email,
      ),
    ]);
  } catch (error) {
    if (error instanceof DuckDbDependencyError) return <DuckDbUnavailable />;
    throw error;
  }

  // "Is this my own page?" — session fast path only. This page is the hot
  // path, so it never pays for the BigQuery fallback that the 8 Box pages
  // use; a session minted before `paxId` existed is backfilled by
  // `/api/auth/me` on the client, so the button appears on the next load.
  const isOwner = user.paxId != null && user.paxId === Number(paxId);

  // Show empty state when pax data is missing or empty
  if (!paxData || Object.keys(paxData).length === 0) {
    return <EntityDataUnavailable entity="PAX" entityPlural="PAX" />;
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-start pt-10 pb-10">
      <div className="grid grid-cols-1 gap-6 w-full max-w-6xl pb-6 px-4">
        {/* Breadcrumb — no org chain here; the home region is linked below */}
        <Breadcrumb
          items={buildBreadcrumb({
            includeNation: false,
            current: paxData.info?.f3_name ?? "PAX",
          })}
        />

        {/* Page Header */}
        <PageHeader
          image={paxData.info?.avatar_url ?? undefined}
          name={paxData.info?.f3_name ?? undefined}
          link={
            paxData.info?.home_region_id
              ? `/stats/region/${paxData.info.home_region_id}`
              : undefined
          }
          linkName={paxData.info?.home_region_name ?? undefined}
          action={
            isOwner ? <EightBoxButton paxId={Number(paxId)} /> : undefined
          }
        />
        <PAXPageWrapper
          pax_id={Number(paxId)}
          trends={trends}
          pax_info={paxData.info}
          pax_summary={paxData.summary}
          pax_events={paxData.events || []}
          pax_ao_breakdown={paxData.ao_breakdown || []}
          pax_ao_weekly={paxData.ao_weekly || []}
          pax_activity_window={paxData.activity_window}
          searchParams={{
            categoryIds,
            categoryMode,
            regionIds,
            regionMode,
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
