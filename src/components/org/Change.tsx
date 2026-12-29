import { formatNumber } from "@/lib/utils";

/** Percent change with a direction arrow, so meaning never rests on color. */
export function Change({ percent }: { percent: number }) {
  const rounded = Math.round(percent * 10) / 10;
  if (rounded === 0)
    return <span className="whitespace-nowrap">No change</span>;
  const up = rounded > 0;
  return (
    <span className="whitespace-nowrap tabular-nums">
      <span aria-hidden className={up ? "text-success" : "text-danger"}>
        {up ? "▲" : "▼"}
      </span>{" "}
      <span className="sr-only">{up ? "up" : "down"} </span>
      {formatNumber(Math.abs(rounded), Math.abs(rounded) < 100 ? 1 : 0)}%
    </span>
  );
}
