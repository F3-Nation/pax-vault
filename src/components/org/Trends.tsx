"use client";

import { useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipProps,
} from "recharts";
import type { OrgPeriod } from "@/lib/dateRange";
import {
  TREND_METRICS,
  type OrgTrend,
  type TrendMetric,
  type TrendUnit,
} from "@/lib/orgPage";
import { formatDate, formatNumber } from "@/lib/utils";
import { capitalize, comparisonLabel, periodLabel, plural } from "./labels";
import { Section, segmentClass } from "./Section";

const UNIT_LABELS: Record<TrendUnit, string> = {
  day: "Day by day",
  week: "Week by week",
  month: "Month by month",
};

function bucketLabel(date: string, unit: TrendUnit): string {
  if (unit === "month") return formatDate(date, "M Y");
  const day = formatDate(date, "M D Y");
  return unit === "week" ? `Week of ${day}` : day;
}

const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

export function Trends({
  trend: { unit, points },
  period,
  comparedRegions,
}: {
  trend: OrgTrend;
  period: OrgPeriod;
  comparedRegions: number | null;
}) {
  const [metric, setMetric] = useState<TrendMetric>("posts");
  const metricLabel = TREND_METRICS.find((m) => m.key === metric)!.label;
  const compared = points.some((point) => point.prior !== null);
  const rows = points.map((point) => ({
    date: point.date,
    current: point.current[metric],
    prior: point.prior?.[metric],
  }));
  const lines = {
    current: capitalize(periodLabel(period)),
    prior: capitalize(comparisonLabel(period)),
  };

  const renderTooltip = ({ active, payload }: TooltipProps<number, string>) => {
    const row = payload?.[0]?.payload as (typeof rows)[number] | undefined;
    if (!active || !row) return null;
    return (
      <div className="rounded-md border border-default-200 bg-background p-2 text-xs shadow-md">
        <p className="mb-1 font-semibold">{bucketLabel(row.date, unit)}</p>
        <p>
          {lines.current}: <strong>{formatNumber(row.current)}</strong>
        </p>
        {row.prior !== undefined && (
          <p>
            {lines.prior}: <strong>{formatNumber(row.prior)}</strong>
          </p>
        )}
      </div>
    );
  };

  return (
    <Section
      title="Trends"
      description={
        compared
          ? `${UNIT_LABELS[unit]}, for the ${formatNumber(comparedRegions)} ${plural(comparedRegions ?? 0, "region")} that logged throughout both periods`
          : unit === "month"
            ? `${UNIT_LABELS[unit]}, for every region. Part of the growth is regions joining PAX Vault`
            : `${UNIT_LABELS[unit]}, for every region`
      }
      action={
        <div role="group" aria-label="Chart" className="flex flex-wrap gap-2">
          {TREND_METRICS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              aria-pressed={key === metric}
              onClick={() => setMetric(key)}
              className={segmentClass(key === metric)}
            >
              {label}
            </button>
          ))}
        </div>
      }
    >
      {points.length === 0 ? (
        <p className="py-8 text-center text-sm text-[var(--muted)]">
          Not enough history to chart yet.
        </p>
      ) : (
        <>
          {compared && (
            <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <li className="flex items-center gap-2">
                <span aria-hidden className="h-0.5 w-5 bg-primary" />
                {lines.current}
              </li>
              <li className="flex items-center gap-2">
                <span
                  aria-hidden
                  className="h-0.5 w-5 bg-[var(--muted)] opacity-60"
                />
                {lines.prior}
              </li>
            </ul>
          )}
          <div
            role="img"
            aria-label={`${metricLabel} for ${periodLabel(period)}. The same numbers are in the table below.`}
            className="h-64 w-full text-xs"
          >
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={rows}
                accessibilityLayer={false}
                margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
              >
                <CartesianGrid stroke="var(--divider)" vertical={false} />
                <XAxis
                  dataKey="date"
                  axisLine={false}
                  tickLine={false}
                  minTickGap={32}
                  tick={{ fill: "var(--muted)" }}
                  tickFormatter={(date: string) =>
                    unit === "month"
                      ? date.slice(0, 4)
                      : new Date(`${date}T00:00:00Z`).toLocaleDateString(
                          "en-US",
                          { month: "short", day: "numeric", timeZone: "UTC" },
                        )
                  }
                />
                <YAxis
                  width={44}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                  tick={{ fill: "var(--muted)" }}
                  tickFormatter={(value: number) => compact.format(value)}
                />
                <Tooltip
                  content={renderTooltip}
                  cursor={{ stroke: "var(--muted)" }}
                />
                {compared && (
                  <Line
                    dataKey="prior"
                    stroke="var(--muted)"
                    strokeOpacity={0.6}
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                )}
                <Line
                  dataKey="current"
                  stroke="var(--primary)"
                  strokeWidth={2}
                  dot={points.length === 1}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-[var(--muted)]">
              Show as a table
            </summary>
            <div className="mt-2 max-h-72 overflow-auto">
              <table className="w-full tabular-nums">
                <caption className="sr-only">{metricLabel}</caption>
                <thead className="text-[var(--muted)]">
                  <tr>
                    <th scope="col" className="py-1 text-left font-medium">
                      {capitalize(unit)}
                    </th>
                    <th scope="col" className="py-1 text-right font-medium">
                      {lines.current}
                    </th>
                    {compared && (
                      <th scope="col" className="py-1 text-right font-medium">
                        {lines.prior}
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {[...rows].reverse().map((row) => (
                    <tr key={row.date} className="border-t border-default-200">
                      <th scope="row" className="py-1 text-left font-normal">
                        {bucketLabel(row.date, unit)}
                      </th>
                      <td className="py-1 text-right">
                        {formatNumber(row.current)}
                      </td>
                      {compared && (
                        <td className="py-1 text-right">
                          {formatNumber(row.prior ?? 0)}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </Section>
  );
}
