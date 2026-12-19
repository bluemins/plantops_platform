import { redirect } from "next/navigation";
import { can } from "@/server/access";
import { kit } from "@/server/kit";
import { requirePageUser } from "@/server/session";
import { JarHeader } from "@/app/jar/parts";
import { BackLink } from "@/app/parts";
import { JarImport } from "./jar-import";

/** Owner only: bring the 20 L customers and what they owe in from the 20 L pending report (cash book step C2). */
export default async function JarImportPage() {
  const user = await requirePageUser("/jar/import");
  if (!can(user, "jar_import")) redirect("/jar");
  const plant = await kit.branding(user.tenantId);
  return (
    <div className="space-y-5">
      <JarHeader user={user} plant={plant} current="customers" />
      <BackLink href="/jar">← 20 L dues</BackLink>
      <h1 className="text-2xl font-bold">Import 20 L customers</h1>
      <JarImport />
    </div>
  );
}
