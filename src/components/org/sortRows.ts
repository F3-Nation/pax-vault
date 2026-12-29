import { percentChange, type OrgBreakdownRow } from "@/lib/orgPage";

export type SortKey =
  | "name"
  | "posts"
  | "change"
  | "uniquePax"
  | "uniqueQs"
  | "fngs"
  | "workouts"
  | "aos";

export interface Sort {
  key: SortKey;
  descending: boolean;
}

function sortValue(row: OrgBreakdownRow, key: SortKey): number | null {
  if (key === "name") return null;
  if (key === "posts") return row.posts.total;
  if (key === "change") return percentChange(row.posts);
  return row[key];
}

/** Sort without mutating. Rows with no value stay last in both directions. */
export function sortRows(
  rows: readonly OrgBreakdownRow[],
  { key, descending }: Sort,
): OrgBreakdownRow[] {
  const direction = descending ? -1 : 1;
  return [...rows].sort((a, b) => {
    // The row for "no org at this level" is not a peer of the others.
    if ((a.id === null) !== (b.id === null)) return a.id === null ? 1 : -1;
    const byName = a.name.localeCompare(b.name);
    if (key === "name") return byName * direction;
    const [x, y] = [sortValue(a, key), sortValue(b, key)];
    if (x === null || y === null) return x === y ? byName : x === null ? 1 : -1;
    return (x - y) * direction || byName;
  });
}
