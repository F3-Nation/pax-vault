"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { Spinner } from "@heroui/spinner";
import { ORG_PERIODS, periodQuery, type OrgPeriod } from "@/lib/dateRange";
import { segmentClass } from "./Section";

function Label({ label }: { label: string }) {
  const { pending } = useLinkStatus();
  return (
    <>
      {label}
      {pending && (
        <Spinner size="sm" color="current" aria-label={`Loading ${label}`} />
      )}
    </>
  );
}

/** Time buttons. The choice lives in the URL so a view can be shared. */
export function PeriodNav({ period }: { period: OrgPeriod }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Time period" className="flex flex-wrap gap-2">
      {ORG_PERIODS.map(({ range, label }) => (
        <Link
          key={range}
          href={`${pathname}${periodQuery(range, "org")}`}
          scroll={false}
          prefetch={false}
          aria-current={range === period ? "true" : undefined}
          className={segmentClass(range === period)}
        >
          <Label label={label} />
        </Link>
      ))}
    </nav>
  );
}
