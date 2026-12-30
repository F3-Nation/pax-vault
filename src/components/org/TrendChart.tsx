"use client";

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
import type { TrendUnit } from "@/lib/orgPage";
import { formatDate, formatNumber } from "@/lib/utils";
import { capitalize } from "./labels";

export const UNIT_LABELS: Record<TrendUnit, string> = {
  day: "Day by day",
  week: "Week by week",
  fourWeeks: "Every four weeks",
  month: "Month by month",
};

const UNIT_HEADINGS: Record<TrendUnit, string> = {
  day: "Day",
  week: "Week",
  fourWeeks: "Four weeks",
  month: "Month",
};

function bucketLabel(date: string, unit: TrendUnit): string {
  if (unit === "month") return formatDate(date, "M Y");
  const day = formatDate(date, "M D Y");
  if (unit === "fourWeeks") return `Four weeks from ${day}`;
  return unit === "week" ? `Week of ${day}` : day;
}

const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

export interface TrendChartRow {
  date: string;
  current: number;
  /** Left out when there is no earlier period to draw. */
  prior?: number;
}

/** One metric over time, with the earlier period behind it and a table. */
export function TrendChart({
  rows,
  unit,
  metricLabel,
  period,
  priorPeriod,
}: {
  rows: TrendChartRow[];
  unit: TrendUnit;
  metricLabel: string;
  /** Used mid-sentence: "the last 90 days". */
  period: string;
  priorPeriod: string;
}) {
  const compared = rows.some((row) => row.prior !== undefined);
  // Over several years, one label per January; otherwise as many as fit.
  const januaries = rows
    .map((row) => row.date)
    .filter((date) => unit === "month" && date.slice(5, 7) === "01");
  const yearly = januaries.length > 2;
  const lines = {
    current: capitalize(period),
    prior: capitalize(priorPeriod),
  };

  const renderTooltip = ({ active, payload }: TooltipProps<number, string>) => {
    const row = payload?.[0]?.payload as TrendChartRow | undefined;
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
        aria-label={`${metricLabel} for ${period}. The same numbers are in the table below.`}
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
              ticks={yearly ? januaries : undefined}
              axisLine={false}
              tickLine={false}
              minTickGap={32}
              tick={{ fill: "var(--muted)" }}
              tickFormatter={(date: string) =>
                yearly
                  ? date.slice(0, 4)
                  : new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
                      month: "short",
                      ...(unit === "month"
                        ? { year: "numeric" }
                        : { day: "numeric" }),
                      timeZone: "UTC",
                    })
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
              dot={rows.length === 1}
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
                  {UNIT_HEADINGS[unit]}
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
  );
}
