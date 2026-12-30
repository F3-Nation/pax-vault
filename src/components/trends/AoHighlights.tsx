import { Item, List } from "@/components/org/Celebrate";
import { Change } from "@/components/org/Change";
import { Section } from "@/components/org/Section";
import type { DetailTrends, NamedAo } from "@/lib/detailTrends";
import { formatDate, formatNumber } from "@/lib/utils";

/** AOs worth celebrating: growing and new ones, or a PAX's first visits. */
export function AoHighlights({
  level,
  trends: { growing, newAos, newSince, priorPeriod },
  filters,
}: {
  level: "region" | "pax";
  trends: DetailTrends;
  filters: string;
}) {
  if (!growing.length && !newAos.aos.length) return null;
  const href = ({ id }: NamedAo) =>
    `/stats/ao/${id}${filters ? `?${filters}` : ""}`;
  const note = `${formatNumber(newAos.count)} in ${newSince}${newAos.count > newAos.aos.length ? ", newest first" : ""}`;

  return (
    <Section title={level === "pax" ? "New AOs" : "Worth celebrating"}>
      <div
        className={`grid grid-cols-1 gap-6 ${growing.length && newAos.aos.length ? "md:grid-cols-2" : ""}`}
      >
        {growing.length > 0 && (
          <List
            title="Fastest-growing AOs"
            note={`Posts compared with ${priorPeriod}`}
          >
            {growing.map((ao) => (
              <Item key={ao.id} name={ao.name} href={href(ao)}>
                <Change percent={ao.change} />
              </Item>
            ))}
          </List>
        )}
        {newAos.aos.length > 0 && (
          <List
            title={level === "pax" ? "Posted at for the first time" : "New AOs"}
            note={note}
          >
            {newAos.aos.map((ao) => (
              <Item key={ao.id} name={ao.name} href={href(ao)}>
                {formatDate(ao.firstDate, "M D Y")}
              </Item>
            ))}
          </List>
        )}
      </div>
    </Section>
  );
}
