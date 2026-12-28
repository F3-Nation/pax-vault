import { getDuckDbRuntime } from "@/lib/duckdb/factory";
import { DuckDbQueryAdapter, selectDuckDbOrLegacy } from "@/lib/duckdb/query";
import type { DateRangeFilters } from "@/lib/filters";
import type { TerritoryData, TerritoryInfo } from "@/lib/types";
import { getAreaRollupDuckDb, getAreaRollupLegacy } from "./sectors";

const INFO_COLUMNS =
  "territory_id, territory_name, sector_id, sector_name, logo_url, is_active, areas";

export async function getPageData(
  territoryId: number,
  userIdentifier?: string,
  opts?: DateRangeFilters,
): Promise<TerritoryData> {
  return selectDuckDbOrLegacy({
    capability: "stats_territory",
    env: process.env,
    duckdb: async () => {
      const [info, { summary, areaBreakdown, charts }] = await Promise.all([
        new DuckDbQueryAdapter(getDuckDbRuntime()).execute<TerritoryInfo>(
          `SELECT ${INFO_COLUMNS} FROM pv_territories WHERE territory_id = ? LIMIT 1`,
          [territoryId],
        ),
        getAreaRollupDuckDb("territory_org_id", territoryId, opts),
      ]);
      return { info: info[0] ?? null, summary, areaBreakdown, charts };
    },
    legacy: async () => {
      const id = Number(territoryId);
      const page = await getAreaRollupLegacy<TerritoryInfo>(
        {
          // BigQuery's `pv_events` has no territory column. `area_org_id` is the
          // region's raw parent id, so it is the territory itself for a region
          // with no Area; an Area's raw parent id is in `pv_areas.sector_id`.
          scopeSql: `(
          area_org_id = ${id}
          OR area_org_id IN (
            SELECT area_id FROM pv_areas
            WHERE territory_id = ${id} OR sector_id = ${id}
          )
        )`,
          infoSql: `SELECT AS STRUCT ${INFO_COLUMNS}
        FROM pv_territories WHERE territory_id = ${id} LIMIT 1`,
          label: `territory ${id}`,
        },
        userIdentifier,
        opts,
      );
      return {
        ...page,
        areaBreakdown:
          page.areaBreakdown?.map((area) =>
            area.area_id === id ? { ...area, area_id: null } : area,
          ) ?? null,
      };
    },
  });
}
