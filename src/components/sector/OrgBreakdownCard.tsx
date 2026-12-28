"use client";

/**
 * OrgBreakdownCard
 *
 * Displays a table of child orgs (the Territories of a Sector, or the Areas of
 * a Sector or Territory) with their aggregate stats. Each name links to the
 * org's page.
 */

import { Card, CardBody, CardHeader } from "@heroui/card";
import { Divider } from "@heroui/divider";
import { Link } from "@heroui/link";
import { orgHref, type OrgLevel } from "@/lib/hierarchy";
import { SectorAreaBreakdown, SectorTerritoryBreakdown } from "@/lib/types";
import { formatNumber } from "@/lib/utils";

type OrgRow = Omit<SectorAreaBreakdown, "area_id" | "area_name"> & {
  /** Null for workouts whose region has no org at this level. */
  id: number | null;
  name: string;
};

type OrgBreakdownCardProps = {
  level: OrgLevel;
  singular: string;
  plural: string;
  rows: OrgRow[];
};

export function AreaBreakdownCard({ areas }: { areas: SectorAreaBreakdown[] }) {
  return (
    <OrgBreakdownCard
      level="area"
      singular="Area"
      plural="Areas"
      rows={areas.map(({ area_id, area_name, ...rest }) => ({
        id: area_id,
        name: area_name,
        ...rest,
      }))}
    />
  );
}

export function TerritoryBreakdownCard({
  territories,
}: {
  territories: SectorTerritoryBreakdown[];
}) {
  return (
    <OrgBreakdownCard
      level="territory"
      singular="Territory"
      plural="Territories"
      rows={territories.map(({ territory_id, territory_name, ...rest }) => ({
        id: territory_id,
        name: territory_name,
        ...rest,
      }))}
    />
  );
}

function renderStat(value?: number, decimals?: number) {
  if (typeof value !== "number") return "—";
  return formatNumber(value, decimals);
}

function OrgBreakdownCard({
  level,
  singular,
  plural,
  rows,
}: OrgBreakdownCardProps) {
  if (rows.length === 0) {
    return (
      <Card className="bg-background/60 dark:bg-default-100/50" shadow="md">
        <CardHeader className="flex justify-between items-center px-6 lg:min-h-16">
          <div className="font-semibold text-xl">{plural}</div>
        </CardHeader>
        <Divider />
        <CardBody className="px-6 py-6 text-center text-foreground/50 text-sm">
          No {singular.toLowerCase()} data available.
        </CardBody>
      </Card>
    );
  }

  return (
    <Card className="bg-background/60 dark:bg-default-100/50" shadow="md">
      <CardHeader className="flex justify-between items-center px-6 lg:min-h-16">
        <div className="font-semibold text-xl">{plural}</div>
        <div className="text-sm text-foreground/50">
          {rows.filter((row) => row.id !== null).length} {plural.toLowerCase()}
        </div>
      </CardHeader>
      <Divider />
      <CardBody className="px-0 py-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b dark:border-white/10 light:border-black/10">
              <th className="text-left px-6 py-3 font-medium text-foreground/70">
                {singular}
              </th>
              <th className="text-right px-4 py-3 font-medium text-foreground/70">
                Workouts
              </th>
              <th className="text-right px-4 py-3 font-medium text-foreground/70">
                AOs
              </th>
              <th className="text-right px-4 py-3 font-medium text-foreground/70">
                Active PAX
              </th>
              <th className="text-right px-4 py-3 font-medium text-foreground/70">
                Unique PAX
              </th>
              <th className="text-right px-4 py-3 font-medium text-foreground/70">
                Unique Qs
              </th>
              <th className="text-right px-6 py-3 font-medium text-foreground/70">
                Avg PAX
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => (
              <tr
                key={row.id ?? "none"}
                className={`border-b dark:border-white/5 light:border-black/5 hover:bg-default-100/40 transition-colors ${
                  idx === rows.length - 1 ? "border-0" : ""
                }`}
              >
                <td className="px-6 py-3">
                  {row.id !== null ? (
                    <Link
                      href={orgHref({ level, id: row.id })}
                      className="font-medium text-primary hover:underline"
                    >
                      F3 {row.name}
                    </Link>
                  ) : (
                    <span className="text-foreground/70">(No {singular})</span>
                  )}
                </td>
                <td className="text-right px-4 py-3">
                  {renderStat(row.event_count)}
                </td>
                <td className="text-right px-4 py-3">
                  {renderStat(row.ao_count)}
                </td>
                <td className="text-right px-4 py-3">
                  {renderStat(row.active_pax)}
                </td>
                <td className="text-right px-4 py-3">
                  {renderStat(row.unique_pax)}
                </td>
                <td className="text-right px-4 py-3">
                  {renderStat(row.unique_qs)}
                </td>
                <td className="text-right px-6 py-3">
                  {renderStat(row.pax_count_average, 1)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardBody>
    </Card>
  );
}
