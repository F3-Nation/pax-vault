import { OrgPage, parseOrgId } from "@/components/org/OrgPage";

interface PageProps {
  params: Promise<{ areaId: string }>;
  searchParams: Promise<{ range?: string | string[] }>;
}

export default async function AreaPage({ params, searchParams }: PageProps) {
  const [{ areaId }, { range }] = await Promise.all([params, searchParams]);
  return (
    <OrgPage scope={{ level: "area", id: parseOrgId(areaId) }} range={range} />
  );
}
