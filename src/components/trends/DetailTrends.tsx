"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Change } from "@/components/org/Change";
import { Section } from "@/components/org/Section";
import { TrendChart, UNIT_LABELS } from "@/components/org/TrendChart";
import {
  DETAIL_METRICS,
  percent,
  type DetailScope,
  type DetailTrends,
} from "@/lib/detailTrends";
import { formatNumber } from "@/lib/utils";

type Level = DetailScope["level"];

/** The page's current filters with the dates swapped for the last 12 months. */
export function lastYearQuery(filters: string): string {
  const query = new URLSearchParams(filters);
  query.delete("startDate");
  query.delete("endDate");
  query.set("range", "Last 12 Months");
  return `?${query}`;
}

/** What the changes compare with, or why there are none. */
function Comparison({
  level,
  trends: { notCompared, priorPeriod },
  filters,
}: {
  level: Level;
  trends: DetailTrends;
  filters: string;
}) {
  const pathname = usePathname();
  if (notCompared === "all-time")
    return (
      <>
        Filter by date to compare with an earlier period.{" "}
        <Link
          href={`${pathname}${lastYearQuery(filters)}`}
          className="font-medium text-primary hover:underline"
        >
          Show the last 12 months
        </Link>
      </>
    );
  if (notCompared === "filling-up")
    return "No changes are shown yet because these dates are still filling up with workouts.";
  if (notCompared === "short-history")
    return level === "pax"
      ? `No changes are shown because this PAX, or their region, has no full record for ${priorPeriod}.`
      : `No changes are shown because workouts were not logged here throughout ${priorPeriod}.`;
  return `Changes compare with ${priorPeriod}.`;
}

/** Totals that double as the chart's switch. Follows the page's filters. */
export function DetailTrendsSection({
  level,
  trends,
  filters,
}: {
  level: Level;
  trends: DetailTrends;
  /** Active filter query-string, without the leading `?`. */
  filters: string;
}) {
  const metrics = DETAIL_METRICS[level];
  const [metric, setMetric] = useState<string>(metrics[0].key);
  const { totals, prior, unit, points, period, priorPeriod } = trends;

  return (
    <Section title="Trends" description={`${UNIT_LABELS[unit]}, for ${period}`}>
      <div
        role="group"
        aria-label="Chart"
        className={`grid grid-cols-2 gap-2 ${level === "pax" ? "sm:grid-cols-3" : "sm:grid-cols-3 lg:grid-cols-5"}`}
      >
        {metrics.map(({ key, label }) => {
          const selected = key === metric;
          const before = prior?.[key] ?? null;
          // Some regions' older records have no FNGs at all, so a group that
          // comes from zero says nothing.
          const change = before === null ? null : percent(totals[key], before);
          return (
            <button
              key={key}
              type="button"
              aria-pressed={selected}
              onClick={() => setMetric(key)}
              className={`rounded-xl border p-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                selected
                  ? "border-primary ring-1 ring-primary"
                  : "border-default-200 hover:bg-default-100"
              }`}
            >
              <span className="block text-sm text-[var(--muted)]">{label}</span>
              <span className="block text-2xl font-semibold">
                {formatNumber(totals[key])}
              </span>
              {prior && (
                <span className="block min-h-5 text-sm">
                  {change !== null ? (
                    <>
                      <Change percent={change} />{" "}
                      <span className="whitespace-nowrap text-[var(--muted)]">
                        from {formatNumber(before)}
                      </span>
                    </>
                  ) : (
                    level === "pax" &&
                    totals[key] > 0 && (
                      <span className="text-[var(--muted)]">from 0</span>
                    )
                  )}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <p className="mb-4 mt-3 text-sm text-[var(--muted)]">
        <Comparison level={level} trends={trends} filters={filters} />
      </p>
      {points.length === 0 ? (
        <p className="py-8 text-center text-sm text-[var(--muted)]">
          These dates are too short to chart.
        </p>
      ) : (
        <TrendChart
          rows={points.map((point) => ({
            date: point.date,
            current: point.current[metric],
            prior: point.prior?.[metric],
          }))}
          unit={unit}
          metricLabel={metrics.find(({ key }) => key === metric)!.label}
          period={period}
          priorPeriod={priorPeriod ?? ""}
        />
      )}
    </Section>
  );
}
