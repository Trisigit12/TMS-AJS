import { notFound } from "next/navigation";
import MasterTable from "@/components/MasterTable";
import { MASTER } from "@/lib/master-config";

export default function MasterPage({ params }: { params: { slug: string } }) {
  const cfg = MASTER[params.slug];
  if (!cfg) notFound();
  return <MasterTable cfg={cfg} />;
}
