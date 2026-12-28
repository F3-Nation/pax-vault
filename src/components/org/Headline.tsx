import type { ReactNode } from "react";
import { HelpHint } from "@/components/HelpHint";
import { percentChange, type Metric, type OrgPageData } from "@/lib/orgPage";
import { formatNumber } from "@/lib/utils";
import { Change } from "./Change";
import { comparisonLabel } from "./labels";

function Tile({
  label,
  value,
  hint,
  children,
}: {
  label: string;
  value: number;
  hint?: string;
  children?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-default-200 bg-background/60 p-4 dark:bg-default-100/50">
      <dt className="flex items-center text-sm text-[var(--muted)]">
        {label}
        {hint && <HelpHint content={hint} />}
      </dt>
      <dd>
        <div className="text-2xl font-semibold">{formatNumber(value)}</div>
        <div className="mt-1 min-h-5 text-sm">{children}</div>
      </dd>
    </div>
  );
}

export function Headline({ data }: { data: OrgPageData }) {
  const { headline, comparedRegions, period } = data;
  const tile = (label: string, metric: Metric, hint?: string) => {
    if (metric.total === null) return null;
    const change = percentChange(metric);
    return (
      <Tile label={label} value={metric.total} hint={hint}>
        {change !== null && <Change percent={change} />}
      </Tile>
    );
  };
  return (
    <section aria-label="Totals" className="space-y-2">
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        {tile(
          "Posts",
          headline.posts,
          "Every time a PAX showed up to a workout.",
        )}
        {tile("Unique PAX", headline.uniquePax)}
        <Tile
          label="Active PAX"
          value={headline.activePax}
          hint="PAX who posted in the last 30 days, whatever time period you pick."
        >
          Last 30 days
        </Tile>
        {tile("Unique Qs", headline.uniqueQs)}
        {tile("FNGs", headline.fngs)}
        {tile("Workouts", headline.workouts)}
      </dl>
      {comparedRegions !== null && (
        <p className="text-sm text-[var(--muted)]">
          {comparedRegions > 0
            ? `Changes compare with ${comparisonLabel(period)} and count only the ${comparedRegions === 1 ? "one region" : `${formatNumber(comparedRegions)} regions`} that logged workouts throughout both. Totals count every region.`
            : `No changes are shown because no region here logged workouts throughout ${comparisonLabel(period)}.`}
        </p>
      )}
    </section>
  );
}
