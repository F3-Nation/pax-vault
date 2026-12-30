"use client";

import { useState } from "react";
import Link from "next/link";
import { HelpHint } from "@/components/HelpHint";
import { ShowAllButton } from "@/components/org/Breakdown";
import { Section } from "@/components/org/Section";
import { AO_RULES, type AoSignal, type DetailHealth } from "@/lib/detailTrends";
import { formatDate, formatNumber } from "@/lib/utils";

const VISIBLE_AOS = 5;
/** A percentage of a handful of PAX swings too much to mean anything. */
const MIN_NEW_PAX = 5;

function reason({ quietSince, postsChange }: AoSignal): string {
  return [
    quietSince && `No workouts logged since ${formatDate(quietSince, "M D Y")}`,
    postsChange !== null && `Posts down ${Math.round(Math.abs(postsChange))}%`,
  ]
    .filter(Boolean)
    .join(" · ");
}

function Fact({
  title,
  hint,
  share,
  children,
}: {
  title: string;
  hint: string;
  share: number;
  children: React.ReactNode;
}) {
  return (
    <div>
      <h3 className="flex items-center font-semibold">
        {title}
        <HelpHint content={hint} />
      </h3>
      <p className="mt-1 text-2xl font-semibold">{Math.round(share * 100)}%</p>
      <p className="text-sm text-[var(--muted)]">{children}</p>
    </div>
  );
}

export function DetailHealthSection({
  health: { aos, topQShare, newPax, period, priorPeriod },
  filters,
}: {
  health: DetailHealth;
  filters: string;
}) {
  const [showAll, setShowAll] = useState(false);
  const showNewPax = newPax.total >= MIN_NEW_PAX;
  if (aos === null && topQShare === null && !showNewPax) return null;
  const visible = showAll ? aos : aos?.slice(0, VISIBLE_AOS);

  const facts = [
    topQShare !== null && (
      <Fact
        key="qs"
        title="Workouts led by the three busiest Qs"
        hint="A high share means the workouts depend on a few PAX. Workouts with no Q recorded are left out."
        share={topQShare}
      >
        The lower this is, the more the Q is shared around
      </Fact>
    ),
    showNewPax && (
      <Fact
        key="new"
        title="New PAX who came back"
        hint="An estimate: PAX whose first recorded post was here and who posted again, here or anywhere else, within 30 days. It leaves out anyone who started in the last 30 days."
        share={newPax.cameBack / newPax.total}
      >
        Estimate: {formatNumber(newPax.cameBack)} of{" "}
        {formatNumber(newPax.total)} posted again within 30 days
      </Fact>
    ),
  ].filter(Boolean);

  return (
    <Section
      title="Health"
      description={`For ${period}${aos ? `, compared with ${priorPeriod}` : ""}`}
    >
      <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
        {aos && (
          <div className="flex flex-col">
            <h3 className="flex items-center font-semibold">
              AOs that may need help
              <HelpHint
                content={`AOs whose posts fell ${AO_RULES.postsDownPercent}% or more, or that met most weeks and then logged nothing for ${AO_RULES.quietDays} days. A quiet AO may still be meeting without logging.`}
              />
            </h3>
            {aos.length === 0 ? (
              <p className="mt-2 text-sm">
                None right now. No AO here has a steep drop in posts or has
                stopped logging.
              </p>
            ) : (
              <ul className="mt-1 divide-y divide-default-200 text-sm">
                {visible!.map((ao) => (
                  <li key={ao.id} className="py-2">
                    <Link
                      href={`/stats/ao/${ao.id}${filters ? `?${filters}` : ""}`}
                      className="font-medium text-primary hover:underline"
                    >
                      {ao.name}
                    </Link>
                    <span className="block">{reason(ao)}</span>
                  </li>
                ))}
              </ul>
            )}
            {aos.length > VISIBLE_AOS && (
              <ShowAllButton
                count={aos.length}
                expanded={showAll}
                onToggle={() => setShowAll(!showAll)}
              />
            )}
          </div>
        )}
        {aos ? <div className="space-y-8">{facts}</div> : facts}
      </div>
    </Section>
  );
}
