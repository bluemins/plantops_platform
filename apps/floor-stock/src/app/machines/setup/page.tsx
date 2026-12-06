import { redirect } from "next/navigation";
import { kit } from "@/server/kit";
import { listMachines, STARTER_ITEMS } from "@/server/machines";
import { requirePageUser } from "@/server/session";
import { Header } from "../../header";
import { BackLink } from "../../parts";
import { MachineListEditor } from "./editor";

/** The Machine log list: owner edits it; store keepers and support read it. */
export default async function MachineSetupPage() {
  const user = await requirePageUser("/machines/setup");
  if (!user.canCount && !user.isSupport) redirect("/");
  const [plant, items] = await Promise.all([kit.branding(user.tenantId), listMachines(user, { all: true })]);
  return (
    <div className="space-y-5">
      <Header user={user} plant={plant} />
      <BackLink />
      <h1 className="text-2xl font-bold">Machine log list</h1>
      <p className="text-slate-600">
        What you want to keep the change dates of. &quot;Change every&quot; is optional: leave it empty for no reminder. When an item is due, its line turns amber and {user.isOwner ? "you get" : "the owner gets"} one bell.
      </p>
      <MachineListEditor
        items={items.map((i) => ({ id: i.id, name: i.name, remind_days: i.remind_days, status: i.status }))}
        starter={STARTER_ITEMS}
        canEdit={user.isOwner && !user.isSupport}
      />
    </div>
  );
}
