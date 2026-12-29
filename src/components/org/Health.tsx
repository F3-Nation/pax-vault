"use client";

import { useState } from "react";
import Link from "next/link";
import { HelpHint } from "@/components/HelpHint";
import { periodQuery, type OrgPeriod } from "@/lib/dateRange";
import { orgHref } from "@/lib/hierarchy";
import {
  HEALTH_RULES,
  type OrgHealth,
  type StrugglingRegion,
} from "@/lib/orgPage";
import { formatDate, formatNumber } from "@/lib/utils";
import { ShowAllButton } from "./Breakdown";
import { plural } from "./labels";
import { Section } from "./Section";

const VISIBLE_REGIONS = 10;

const KOTTER_MEANING: Record<string, string> = {
  "Soft Drift": "Slowed down but may return",
  "Veteran Drift": "Veterans who have largely stopped",
  Seasonal: "Post off and on",
  "New PAX Drop": "New PAX who did not return",
  Inactive: "Have not posted recently",
};

export function reasons(region: StrugglingRegion): string[] {
  const { postsChange, quietSince, topQShare, fewFngs } = region;
  return [
    quietSince !== null &&
      `No workouts logged since ${formatDate(quietSince, "M D Y")}`,
    postsChange !== null && `Posts down ${Math.round(Math.abs(postsChange))}%`,
    topQShare !== null &&
      `Three PAX led ${Math.round(topQShare * 100)}% of workouts`,
    fewFngs !== null &&
      (fewFngs === 0 ? "No FNGs" : `Only ${fewFngs} ${plural(fewFngs, "FNG")}`),
  ].filter((reason): reason is string => reason !== false);
}

export function Health({
  health: { struggling, kotter, newPax },
  period,
}: {
  health: OrgHealth;
  period: OrgPeriod;
}) {
  const [showAll, setShowAll] = useState(false);
  if (!struggling.length && !kotter.length && !newPax.total) return null;
  const visible = showAll ? struggling : struggling.slice(0, VISIBLE_REGIONS);

  return (
    <Section
      title="Health"
      description="Always the last 12 months, whatever time period you pick"
    >
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <div className="flex flex-col">
          <h3 className="flex items-center font-semibold">
            Regions that may need help
            <HelpHint
              content={`Regions whose posts fell ${HEALTH_RULES.postsDownPercent}% or more from the 12 months before, or that logged no workouts in the last ${HEALTH_RULES.quietDays} days. A quiet region may still be meeting without logging.`}
            />
          </h3>
          {struggling.length === 0 ? (
            <p className="mt-2 text-sm">
              None right now. No region here has a steep drop in posts or has
              stopped logging.
            </p>
          ) : (
            <ul className="mt-1 divide-y divide-default-200 text-sm">
              {visible.map((region) => (
                <li key={region.id} className="py-2">
                  <Link
                    href={`${orgHref({ level: "region", id: region.id })}${periodQuery(period, "detail")}`}
                    className="font-medium text-primary hover:underline"
                  >
                    {region.name}
                  </Link>
                  <span className="block">{reasons(region).join(" · ")}</span>
                </li>
              ))}
            </ul>
          )}
          {struggling.length > VISIBLE_REGIONS && (
            <ShowAllButton
              count={struggling.length}
              expanded={showAll}
              onToggle={() => setShowAll(!showAll)}
            />
          )}
        </div>
        <div className="space-y-8">
          {newPax.total > 0 && (
            <div>
              <h3 className="flex items-center font-semibold">
                New PAX who came back
                <HelpHint content="An estimate: PAX whose first recorded post was in the last 12 months and who posted again within 30 days. It leaves out anyone who started in the last 30 days, and regions that began logging recently." />
              </h3>
              <p className="mt-1 text-2xl font-semibold">
                {Math.round((newPax.cameBack / newPax.total) * 100)}%
              </p>
              <p className="text-sm text-[var(--muted)]">
                Estimate: {formatNumber(newPax.cameBack)} of{" "}
                {formatNumber(newPax.total)} posted again within 30 days
              </p>
            </div>
          )}
          {kotter.length > 0 && (
            <div>
              <h3 className="font-semibold">PAX to reach out to</h3>
              <p className="text-sm text-[var(--muted)]">
                Kotter counts as of today. Names are on each region&apos;s page.
              </p>
              <dl className="mt-1 divide-y divide-default-200 text-sm">
                {kotter.map(({ status, pax }) => (
                  <div
                    key={status}
                    className="flex items-baseline justify-between gap-3 py-2"
                  >
                    <dt>
                      <span className="font-medium">{status}</span>
                      {KOTTER_MEANING[status] && (
                        <span className="block text-[var(--muted)]">
                          {KOTTER_MEANING[status]}
                        </span>
                      )}
                    </dt>
                    <dd className="tabular-nums">{formatNumber(pax)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>
      </div>
    </Section>
  );
}
