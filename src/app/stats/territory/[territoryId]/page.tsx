/**
 * Territory stats page: summary totals and a breakdown of the Areas in it.
 */

import { notFound } from "next/navigation";
import { loadTerritoryData } from "./loader";
import { PageHeader } from "@/components/pageHeader";
import { SectorSummaryCard } from "@/components/sector/SummaryCard";
import { AreaBreakdownCard } from "@/components/sector/OrgBreakdownCard";
import { getSessionUser, requireAuth } from "@/lib/auth/server";
import { Breadcrumb } from "@/components/breadcrumb";
import { buildBreadcrumb } from "@/lib/breadcrumb";
import { orgCrumbs, parentLink } from "@/lib/hierarchy";
import { loadAncestors } from "@/lib/bq/hierarchy";
import { DuckDbDependencyError } from "@/lib/duckdb/errors";
import { DuckDbUnavailable } from "@/components/DuckDbUnavailable";

interface PageProps {
  params: Promise<{ territoryId: string }>;
}

export default async function TerritoryDetailPage({ params }: PageProps) {
  await requireAuth();
  const user = await getSessionUser();
  if (!user) throw new Error("User should never be null after requireAuth");

  const { territoryId: rawId } = await params;
  const territoryId = Number(rawId);
  if (!Number.isInteger(territoryId) || territoryId <= 0) notFound();

  let data;
  try {
    data = await loadTerritoryData(territoryId, user.email);
  } catch (error) {
    if (error instanceof DuckDbDependencyError) return <DuckDbUnavailable />;
    throw error;
  }

  // Null means the lookup itself failed, which is not the same as no such org.
  if (!data?.summary) return <DuckDbUnavailable />;
  if (!data.info) notFound();

  const ancestors = await loadAncestors(
    "territory",
    [data.info.sector_id],
    user.email,
  );

  return (
    <main className="flex min-h-screen flex-col items-center justify-start pt-10 pb-10">
      <div className="grid grid-cols-1 gap-6 w-full max-w-6xl pb-6 px-4">
        <Breadcrumb
          items={buildBreadcrumb({
            ancestors: orgCrumbs(ancestors),
            current: data.info.territory_name,
          })}
        />

        <PageHeader
          image={data.info.logo_url ?? undefined}
          name={`F3 ${data.info.territory_name}`}
          {...parentLink(ancestors)}
        />

        {/* WIP disclaimer */}
        <div className="w-full rounded-lg border border-warning-300 bg-warning-50 dark:bg-warning-900/20 px-4 py-3 text-sm text-warning-800 dark:text-warning-300">
          <strong>Work in progress:</strong> This page is not the final version.
          Data and layout are subject to change.
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 w-full max-w-6xl">
          <SectorSummaryCard summary={data.summary} entity="Territory" />
        </div>

        <div className="grid grid-cols-1 gap-6 w-full max-w-6xl">
          <AreaBreakdownCard areas={data.areaBreakdown || []} />
        </div>
      </div>
    </main>
  );
}
