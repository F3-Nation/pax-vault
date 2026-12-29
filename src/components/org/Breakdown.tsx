"use client";

import { useState } from "react";
import Link from "next/link";
import { periodQuery, type OrgPeriod } from "@/lib/dateRange";
import { orgHref } from "@/lib/hierarchy";
import {
  percentChange,
  type OrgBreakdown,
  type OrgBreakdownRow,
} from "@/lib/orgPage";
import { formatNumber } from "@/lib/utils";
import { Change } from "./Change";
import { LEVEL_LABELS } from "./labels";
import { Section } from "./Section";
import { sortRows, type Sort, type SortKey } from "./sortRows";

const VISIBLE_ROWS = 10;

type Column = { key: SortKey; label: string; className?: string };

const COLUMNS: Column[] = [
  { key: "posts", label: "Posts" },
  { key: "change", label: "Change" },
  { key: "uniquePax", label: "Unique PAX", className: "hidden sm:table-cell" },
  { key: "uniqueQs", label: "Unique Qs", className: "hidden md:table-cell" },
  { key: "fngs", label: "FNGs", className: "hidden md:table-cell" },
  { key: "workouts", label: "Workouts", className: "hidden sm:table-cell" },
  { key: "aos", label: "AOs", className: "hidden md:table-cell" },
];

function ChangeCell({ row }: { row: OrgBreakdownRow }) {
  const change = percentChange(row.posts);
  if (change !== null) return <Change percent={change} />;
  if (row.history === "new") return "New to PAX Vault";
  if (row.history === "partial") return "Partial history";
  return "—";
}

export function Breakdown({
  breakdown: { level, rows },
  period,
}: {
  breakdown: OrgBreakdown;
  period: OrgPeriod;
}) {
  // The BigQuery fallback has no posts, so it sorts by workouts instead, and
  // all time has nothing to compare with.
  const hasPosts = rows.some((row) => row.posts.total !== null);
  const columns = COLUMNS.filter(({ key }) => {
    if (key === "posts") return hasPosts;
    if (key === "change") return hasPosts && period !== "All History";
    return true;
  }).map((column) =>
    !hasPosts && column.key === "workouts"
      ? { ...column, className: "" }
      : column,
  );
  const [sort, setSort] = useState<Sort>({
    key: hasPosts ? "posts" : "workouts",
    descending: true,
  });
  const [showAll, setShowAll] = useState(false);

  if (rows.length === 0) return null;
  const { one, many } = LEVEL_LABELS[level];
  const sorted = sortRows(rows, sort);
  const visible = showAll ? sorted : sorted.slice(0, VISIBLE_ROWS);

  const header = ({ key, label, className = "" }: Column) => {
    const active = sort.key === key;
    const arrow = sort.descending ? "↓" : "↑";
    return (
      <th
        key={key}
        scope="col"
        aria-sort={
          active ? (sort.descending ? "descending" : "ascending") : undefined
        }
        className={`px-2 py-2 font-medium sm:px-3 ${key === "name" ? "text-left" : "text-right"} ${className}`}
      >
        <button
          type="button"
          className="whitespace-nowrap hover:text-foreground"
          onClick={() =>
            setSort({
              key,
              // A first click shows the biggest first, or A to Z for names.
              descending: active ? !sort.descending : key !== "name",
            })
          }
        >
          {/* Before right-aligned labels, so they line up with the numbers. */}
          {active && key !== "name" && <span aria-hidden>{arrow} </span>}
          {label}
          {active && key === "name" && <span aria-hidden> {arrow}</span>}
        </button>
      </th>
    );
  };

  return (
    <Section
      title={many}
      action={
        <span className="text-sm text-[var(--muted)]">
          {formatNumber(rows.filter((row) => row.id !== null).length)}
        </span>
      }
    >
      <table className="w-full text-sm">
        <thead className="text-[var(--muted)]">
          <tr>
            {[{ key: "name", label: one } as Column, ...columns].map(header)}
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {visible.map((row) => {
            const cells: Record<SortKey, React.ReactNode> = {
              name: null,
              posts: formatNumber(row.posts.total),
              change: <ChangeCell row={row} />,
              uniquePax: formatNumber(row.uniquePax),
              uniqueQs: formatNumber(row.uniqueQs),
              fngs: formatNumber(row.fngs),
              workouts: formatNumber(row.workouts),
              aos: formatNumber(row.aos),
            };
            return (
              <tr
                key={row.id ?? "none"}
                className="border-t border-default-200"
              >
                <th
                  scope="row"
                  className="px-2 py-3 text-left font-medium sm:px-3"
                >
                  {row.id === null ? (
                    <span className="text-[var(--muted)]">No {one}</span>
                  ) : (
                    <Link
                      href={`${orgHref({ level, id: row.id })}${periodQuery(period, level === "region" ? "detail" : "org")}`}
                      className="text-primary hover:underline"
                    >
                      {row.name}
                    </Link>
                  )}
                </th>
                {columns.map(({ key, className = "" }) => (
                  <td
                    key={key}
                    className={`px-2 py-3 text-right sm:px-3 ${className}`}
                  >
                    {cells[key]}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length > VISIBLE_ROWS && (
        <ShowAllButton
          count={rows.length}
          expanded={showAll}
          onToggle={() => setShowAll(!showAll)}
        />
      )}
    </Section>
  );
}

export function ShowAllButton({
  count,
  expanded,
  onToggle,
}: {
  count: number;
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={expanded}
      className="mt-2 min-h-9 self-start text-sm font-medium text-primary hover:underline"
    >
      {expanded ? "Show fewer" : `Show all ${formatNumber(count)}`}
    </button>
  );
}
