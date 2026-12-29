import { OrgPage, parseOrgId } from "@/components/org/OrgPage";

interface PageProps {
  params: Promise<{ sectorId: string }>;
  searchParams: Promise<{ range?: string | string[] }>;
}

export default async function SectorPage({ params, searchParams }: PageProps) {
  const [{ sectorId }, { range }] = await Promise.all([params, searchParams]);
  return (
    <OrgPage
      scope={{ level: "sector", id: parseOrgId(sectorId) }}
      range={range}
    />
  );
}
