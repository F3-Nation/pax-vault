import { OrgPage, parseOrgId } from "@/components/org/OrgPage";

interface PageProps {
  params: Promise<{ territoryId: string }>;
  searchParams: Promise<{ range?: string | string[] }>;
}

export default async function TerritoryPage({
  params,
  searchParams,
}: PageProps) {
  const [{ territoryId }, { range }] = await Promise.all([
    params,
    searchParams,
  ]);
  return (
    <OrgPage
      scope={{ level: "territory", id: parseOrgId(territoryId) }}
      range={range}
    />
  );
}
