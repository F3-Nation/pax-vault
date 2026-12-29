import type { OrgPeriod } from "@/lib/dateRange";
import type { OrgFootprint } from "@/lib/orgPage";
import { formatNumber } from "@/lib/utils";
import { capitalize, periodLabel, plural } from "./labels";
import { Section } from "./Section";

const DAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

/** Bars with the value written beside each, so no tooltip is needed. */
function Bars({ rows }: { rows: { label: string; value: number }[] }) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <dl className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-2 text-sm">
      {rows.map(({ label, value }) => (
        <div key={label} className="contents">
          <dt>{label}</dt>
          <dd aria-hidden>
            <div
              className="h-3 rounded-r bg-primary"
              style={{ width: `${(value / max) * 100}%` }}
            />
          </dd>
          <dd className="text-right tabular-nums">{formatNumber(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div>
      <dd className="text-2xl font-semibold">{formatNumber(value)}</dd>
      <dt className="text-sm text-[var(--muted)]">{label}</dt>
    </div>
  );
}

export function Footprint({
  footprint,
  period,
}: {
  footprint: OrgFootprint;
  period: OrgPeriod;
}) {
  const { activeRegions, activeAos, coverage, weekdays, types } = footprint;
  return (
    <Section
      title="Footprint"
      description={`${capitalize(periodLabel(period))}`}
    >
      {coverage && (
        <p className="mb-4 text-sm">
          <strong>
            {formatNumber(coverage.logging)} of {formatNumber(coverage.total)}
          </strong>{" "}
          active F3 regions logged workouts in F3 Nation Data. Totals on this
          page cover only those regions.
        </p>
      )}
      <dl className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-5 [&>div]:flex [&>div]:flex-col-reverse [&>div]:justify-end">
        <Stat
          value={activeRegions}
          label={plural(
            activeRegions,
            "Region with workouts",
            "Regions with workouts",
          )}
        />
        <Stat
          value={activeAos}
          label={plural(activeAos, "AO with workouts", "AOs with workouts")}
        />
        <Stat value={footprint.firstF} label="1st F workouts" />
        <Stat value={footprint.secondF} label="2nd F events" />
        <Stat value={footprint.thirdF} label="3rd F events" />
      </dl>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div>
          <h3 className="mb-3 font-semibold">Workouts by day</h3>
          <Bars
            rows={DAYS.map((label, day) => ({ label, value: weekdays[day] }))}
          />
        </div>
        {types.length > 0 && (
          <div>
            <h3 className="mb-3 font-semibold">Most common workout types</h3>
            <Bars
              rows={types.map(({ name, workouts }) => ({
                label: name,
                value: workouts,
              }))}
            />
          </div>
        )}
      </div>
    </Section>
  );
}
