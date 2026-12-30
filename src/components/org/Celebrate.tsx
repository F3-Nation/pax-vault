import Link from "next/link";
import type { ReactNode } from "react";
import { periodQuery, type OrgPeriod } from "@/lib/dateRange";
import type { OrgCelebrate } from "@/lib/orgPage";
import { orgHref } from "@/lib/hierarchy";
import { formatDate, formatNumber } from "@/lib/utils";
import { Change } from "./Change";
import { comparisonLabel, periodLabel } from "./labels";
import { Section } from "./Section";

export function List({
  title,
  note,
  children,
}: {
  title: string;
  note: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <h3 className="font-semibold">{title}</h3>
      <p className="mb-2 text-sm text-[var(--muted)]">{note}</p>
      <ul className="divide-y divide-default-200 text-sm">{children}</ul>
    </div>
  );
}

export function Item({
  href,
  name,
  detail,
  children,
}: {
  href: string;
  name: string;
  detail?: string;
  children: ReactNode;
}) {
  return (
    <li className="flex items-baseline justify-between gap-3 py-2">
      <span className="min-w-0">
        <Link href={href} className="font-medium text-primary hover:underline">
          {name}
        </Link>
        {detail && <span className="block text-[var(--muted)]">{detail}</span>}
      </span>
      <span className="shrink-0">{children}</span>
    </li>
  );
}

export function Celebrate({
  celebrate,
  period,
}: {
  celebrate: OrgCelebrate;
  period: OrgPeriod;
}) {
  const { growing, newRegions, newRegionCount, newAos, newAoCount } = celebrate;
  if (!growing.length && !newRegions.length && !newAos.length) return null;

  const query = periodQuery(period, "detail");
  // All time has no "before", so new there means the last 12 months.
  const since =
    period === "All History" ? "the last 12 months" : periodLabel(period);
  const newNote = (count: number, shown: number) =>
    `${formatNumber(count)} in ${since}${count > shown ? ", newest first" : ""}`;

  return (
    <Section title="Worth celebrating">
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {growing.length > 0 && (
          <List
            title="Fastest-growing regions"
            note={`Posts compared with ${comparisonLabel(period)}`}
          >
            {growing.map(({ id, name, change }) => (
              <Item
                key={id}
                name={name}
                href={`${orgHref({ level: "region", id })}${query}`}
              >
                <Change percent={change} />
              </Item>
            ))}
          </List>
        )}
        {newRegions.length > 0 && (
          <List
            title="Regions new to PAX Vault"
            note={newNote(newRegionCount, newRegions.length)}
          >
            {newRegions.map(({ id, name, firstDate }) => (
              <Item
                key={id}
                name={name}
                href={`${orgHref({ level: "region", id })}${query}`}
              >
                {formatDate(firstDate, "M D Y")}
              </Item>
            ))}
          </List>
        )}
        {newAos.length > 0 && (
          <List title="New AOs" note={newNote(newAoCount, newAos.length)}>
            {newAos.map(({ id, name, regionName, firstDate }) => (
              <Item
                key={id}
                name={name}
                detail={regionName}
                href={`${orgHref({ level: "ao", id })}${query}`}
              >
                {formatDate(firstDate, "M D Y")}
              </Item>
            ))}
          </List>
        )}
      </div>
    </Section>
  );
}
