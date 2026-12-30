"use client";

import { useState } from "react";
import type { OrgPeriod } from "@/lib/dateRange";
import { TREND_METRICS, type OrgTrend, type TrendMetric } from "@/lib/orgPage";
import { formatNumber } from "@/lib/utils";
import { comparisonLabel, periodLabel, plural } from "./labels";
import { Section, segmentClass } from "./Section";
import { TrendChart, UNIT_LABELS } from "./TrendChart";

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
        <TrendChart
          rows={rows}
          unit={unit}
          metricLabel={metricLabel}
          period={periodLabel(period)}
          priorPeriod={comparisonLabel(period)}
        />
      )}
    </Section>
  );
}
