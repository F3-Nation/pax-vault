import { OrgPage } from "@/components/org/OrgPage";

interface PageProps {
  searchParams: Promise<{ range?: string | string[] }>;
}

export default async function NationPage({ searchParams }: PageProps) {
  const { range } = await searchParams;
  return <OrgPage scope={{ level: "nation" }} range={range} />;
}
