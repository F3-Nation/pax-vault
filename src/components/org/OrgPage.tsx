/**
 * The page shared by the Nation, each Sector, each Territory and each Area.
 * Only the scope and the child table differ between them.
 */
import { notFound } from "next/navigation";
import { Breadcrumb } from "@/components/breadcrumb";
import { DuckDbUnavailable } from "@/components/DuckDbUnavailable";
import { PageHeader } from "@/components/pageHeader";
import { loadOrgPageData } from "@/app/stats/org-loader";
import { getSessionUser, requireAuth } from "@/lib/auth/server";
import { getOrgIndex } from "@/lib/bq/hierarchy";
import { buildBreadcrumb } from "@/lib/breadcrumb";
import { parseOrgPeriod } from "@/lib/dateRange";
import { DuckDbDependencyError } from "@/lib/duckdb/errors";
import {
  ancestorsOf,
  orgCrumbs,
  parentLink,
  type OrgIndex,
} from "@/lib/hierarchy";
import { reportError } from "@/lib/observability";
import type { OrgPageData, OrgScope } from "@/lib/orgPage";
import { Breakdown } from "./Breakdown";
import { Celebrate } from "./Celebrate";
import { Footprint } from "./Footprint";
import { Headline } from "./Headline";
import { Health } from "./Health";
import { periodLabel } from "./labels";
import { PeriodNav } from "./PeriodNav";
import { Section } from "./Section";
import { Trends } from "./Trends";

/** Route params hold the id as text; anything but a positive integer is a 404. */
export function parseOrgId(raw: string): number {
  if (!/^[1-9]\d{0,9}$/.test(raw)) notFound();
  return Number(raw);
}

interface OrgPageProps {
  scope: OrgScope;
  range: string | string[] | undefined;
}

export async function OrgPage({ scope, range }: OrgPageProps) {
  await requireAuth();
  const user = await getSessionUser();
  if (!user) throw new Error("User should never be null after requireAuth");

  const period = parseOrgPeriod(range);
  let index: OrgIndex | null;
  let data: OrgPageData | null;
  try {
    [index, data] = await Promise.all([
      scope.level === "nation" ? null : getOrgIndex(user.email),
      loadOrgPageData(scope, period, user.email),
    ]);
  } catch (error) {
    if (!(error instanceof DuckDbDependencyError))
      reportError(error, { scope: "stats/org-page", user: user.email });
    return <DuckDbUnavailable />;
  }

  let header = {
    name: "F3 Nation",
    current: "Nation",
    ancestors: [] as ReturnType<typeof ancestorsOf>,
    logo: undefined as string | undefined,
  };
  if (scope.level !== "nation") {
    const org = index?.get(scope.id);
    if (org?.level !== scope.level) notFound();
    header = {
      name: `F3 ${org.name}`,
      current: org.name,
      ancestors: ancestorsOf(index!, org.id),
      logo: org.logo_url ?? undefined,
    };
  }
  if (!data) return <DuckDbUnavailable />;

  // A Sector sits directly under the Nation, which is not in the org index.
  const parent =
    scope.level === "nation"
      ? {}
      : header.ancestors.length > 0
        ? parentLink(header.ancestors)
        : { link: "/stats/nation", linkName: "F3 Nation" };
  const hasWorkouts = Boolean(data.headline.workouts.total);

  return (
    <main className="flex min-h-screen flex-col items-center justify-start pb-10 pt-10">
      <div className="grid w-full max-w-6xl grid-cols-1 gap-6 px-4 pb-6">
        <Breadcrumb
          items={buildBreadcrumb({
            ancestors: orgCrumbs(header.ancestors),
            current: header.current,
            includeNation: scope.level !== "nation",
          })}
        />
        <PageHeader image={header.logo} name={header.name} {...parent} />
        <PeriodNav period={period} />

        {hasWorkouts ? (
          <>
            <Headline data={data} />
            {data.trend && (
              <Trends
                trend={data.trend}
                period={period}
                comparedRegions={data.comparedRegions}
              />
            )}
            {data.celebrate && (
              <Celebrate celebrate={data.celebrate} period={period} />
            )}
          </>
        ) : (
          <Section title="No workouts to show">
            <p className="text-sm">
              {period === "All History"
                ? "No workouts have been logged here in F3 Nation Data yet."
                : `No workouts were logged here in ${periodLabel(period)}. Try a longer time period.`}
            </p>
          </Section>
        )}
        {data.breakdowns.map((breakdown) => (
          <Breakdown
            key={breakdown.level}
            breakdown={breakdown}
            period={period}
          />
        ))}
        {hasWorkouts && data.footprint && (
          <Footprint footprint={data.footprint} period={period} />
        )}
        {data.health && <Health health={data.health} period={period} />}
      </div>
    </main>
  );
}
