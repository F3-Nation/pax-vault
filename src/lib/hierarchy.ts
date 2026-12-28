/**
 * Org hierarchy: Nation > Sector > Territory > Area > Region > AO.
 *
 * Levels can be skipped (an Area may sit directly under a Sector, a Region
 * directly under a Territory), and the serving tables name their parent column
 * after the *default* parent level even when the id in it belongs to a higher
 * one. So a parent's level is always decided by looking its id up here, never
 * by the name of the column it came from.
 *
 * Pure and server/client-safe; the data is loaded in `lib/bq/hierarchy.ts`.
 */
import type { BreadcrumbEntry } from "@/lib/breadcrumb";

export type OrgLevel = "sector" | "territory" | "area" | "region" | "ao";

/** Smaller is higher up. */
const RANK: Record<OrgLevel, number> = {
  sector: 0,
  territory: 1,
  area: 2,
  region: 3,
  ao: 4,
};

type ParentId = number | null | undefined;

/** One org above AO level. AOs are leaves, so they are not indexed. */
export interface OrgNode {
  level: Exclude<OrgLevel, "ao">;
  id: number;
  name: string;
  logo_url: string | null;
  is_active: boolean;
  /** Ids that may be the parent; their level is unknown until looked up. */
  parent_id: number | null;
  alt_parent_id: number | null;
}

export type OrgIndex = ReadonlyMap<number, OrgNode>;

export function buildOrgIndex(nodes: readonly OrgNode[]): OrgIndex {
  return new Map(nodes.map((node) => [node.id, node]));
}

/**
 * Ancestors ordered from the top (Sector) down to the nearest parent.
 *
 * Each step takes the closest known org that sits strictly above the current
 * one, so skipped levels are fine and bad data (self-parents, cycles, a parent
 * at or below the child's level) cannot loop or appear in the trail.
 */
export function resolveAncestors(
  index: OrgIndex,
  level: OrgLevel,
  parentIds: readonly ParentId[],
): OrgNode[] {
  const ancestors: OrgNode[] = [];
  let rank = RANK[level];
  let candidates = [...parentIds];

  for (;;) {
    let parent: OrgNode | undefined;
    for (const id of candidates) {
      const node = id == null ? undefined : index.get(id);
      if (!node || RANK[node.level] >= rank) continue;
      if (!parent || RANK[node.level] > RANK[parent.level]) parent = node;
    }
    if (!parent) return ancestors;

    ancestors.unshift(parent);
    rank = RANK[parent.level];
    // The parent's own links win; earlier candidates stay as a fallback for a
    // parent that has lost its link upwards.
    candidates = [parent.parent_id, parent.alt_parent_id, ...candidates];
  }
}

/** Ancestors of an indexed org; empty when the id is unknown. */
export function ancestorsOf(index: OrgIndex, id: number): OrgNode[] {
  const node = index.get(id);
  return node
    ? resolveAncestors(index, node.level, [node.parent_id, node.alt_parent_id])
    : [];
}

export function orgHref(org: { level: OrgLevel; id: number }): string {
  return `/stats/${org.level}/${org.id}`;
}

export function orgCrumbs(orgs: readonly OrgNode[]): BreadcrumbEntry[] {
  return orgs.map((org) => ({ label: org.name, href: orgHref(org) }));
}

/** The parent-org link shown under a page's title. */
export function parentLink(ancestors: readonly OrgNode[]): {
  link?: string;
  linkName?: string;
} {
  const parent = ancestors[ancestors.length - 1];
  return parent ? { link: orgHref(parent), linkName: parent.name } : {};
}
