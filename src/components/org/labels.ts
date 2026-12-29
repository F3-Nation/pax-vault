import type { OrgPeriod } from "@/lib/dateRange";
import type { ChildLevel } from "@/lib/orgPage";

/** The selected period, as used mid-sentence. */
const CURRENT: Record<OrgPeriod, string> = {
  "Last 30 Days": "the last 30 days",
  "Last 90 Days": "the last 90 days",
  "Last 180 Days": "the last 6 months",
  YTD: "this year",
  "Last 12 Months": "the last 12 months",
  "All History": "all time",
};

const COMPARISON: Record<OrgPeriod, string> = {
  "Last 30 Days": "the 30 days before",
  "Last 90 Days": "the 90 days before",
  "Last 180 Days": "the 6 months before",
  YTD: "the same dates last year",
  "Last 12 Months": "the 12 months before",
  "All History": "",
};

export const periodLabel = (period: OrgPeriod) => CURRENT[period];
export const comparisonLabel = (period: OrgPeriod) => COMPARISON[period];

export const LEVEL_LABELS: Record<ChildLevel, { one: string; many: string }> = {
  sector: { one: "Sector", many: "Sectors" },
  territory: { one: "Territory", many: "Territories" },
  area: { one: "Area", many: "Areas" },
  region: { one: "Region", many: "Regions" },
};

export const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

export const plural = (count: number, one: string, many = `${one}s`) =>
  count === 1 ? one : many;
