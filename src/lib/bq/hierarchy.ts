import { cacheStatsData, getStatsReleaseIdentity } from "@/lib/cache";
import { queryBigQuery } from "@/lib/db";
import { getDuckDbRuntime } from "@/lib/duckdb/factory";
import { DuckDbQueryAdapter, selectDuckDbOrLegacy } from "@/lib/duckdb/query";
import {
  buildOrgIndex,
  resolveAncestors,
  type OrgIndex,
  type OrgLevel,
  type OrgNode,
} from "@/lib/hierarchy";
import { reportError } from "@/lib/observability";

/**
 * Every org above AO level (under a thousand rows), valid on both backends.
 *
 * The parent columns are deliberately untyped: BigQuery's `pv_areas.sector_id`
 * holds the raw parent id, which is a Territory for most Areas, while DuckDB
 * splits it into `territory_id` and `sector_id`. The index sorts that out.
 */
const ORG_NODES_SQL = `
  SELECT 'sector' AS level, sector_id AS id, sector_name AS name, logo_url,
         is_active, CAST(NULL AS INTEGER) AS parent_id,
         CAST(NULL AS INTEGER) AS alt_parent_id
    FROM pv_sectors WHERE sector_id IS NOT NULL AND sector_name IS NOT NULL
  UNION ALL
  SELECT 'territory', territory_id, territory_name, logo_url, is_active,
         sector_id, CAST(NULL AS INTEGER)
    FROM pv_territories
   WHERE territory_id IS NOT NULL AND territory_name IS NOT NULL
  UNION ALL
  SELECT 'area', area_id, area_name, logo_url, is_active, territory_id, sector_id
    FROM pv_areas WHERE area_id IS NOT NULL AND area_name IS NOT NULL
  UNION ALL
  SELECT 'region', region_id, region_name, logo_url, is_active, area_id,
         CAST(NULL AS INTEGER)
    FROM pv_regions WHERE region_id IS NOT NULL AND region_name IS NOT NULL`;

/** Load the org index. Throws on failure; callers decide how to degrade. */
export async function getOrgIndex(userIdentifier?: string): Promise<OrgIndex> {
  const nodes = await cacheStatsData<OrgNode[]>(
    () =>
      selectDuckDbOrLegacy({
        capability: "search",
        env: process.env,
        duckdb: () =>
          new DuckDbQueryAdapter(getDuckDbRuntime()).execute<OrgNode>(
            ORG_NODES_SQL,
          ),
        legacy: () =>
          queryBigQuery<OrgNode>(
            `-- ORG HIERARCHY${ORG_NODES_SQL}`,
            userIdentifier,
            "org hierarchy",
          ),
      }),
    ["org-hierarchy"],
    ["org-hierarchy"],
    getStatsReleaseIdentity("search"),
    "search",
  );
  return buildOrgIndex(nodes);
}

/**
 * Ancestors for a page's breadcrumb and parent link. Navigation is secondary
 * to the page's own data, so a failed lookup is reported and the trail is
 * dropped rather than taking the page down.
 */
export async function loadAncestors(
  level: OrgLevel,
  parentIds: readonly (number | null | undefined)[],
  userIdentifier?: string,
): Promise<OrgNode[]> {
  try {
    const index = await getOrgIndex(userIdentifier);
    return resolveAncestors(index, level, parentIds);
  } catch (error) {
    reportError(error, { scope: "stats/org-hierarchy", user: userIdentifier });
    return [];
  }
}
