import { redirect } from "next/navigation";
import { can } from "@/server/access";
import { appNameOf } from "@/server/drop/config";
import { weeklyPolls } from "@/server/drop/weekly-polls";
import { kit } from "@/server/kit";
import { requirePageUser } from "@/server/session";
import { Header } from "../../../../header";
import { BackLink } from "../../../../parts";
import { weekDay } from "../dates";
import { WeeklyButton } from "../weekly-buttons";

/** Owner (support reads): the weekly questions in the order they will be asked; skip one or use it again. */
export default async function WeeklyPollsPage() {
  const user = await requirePageUser("/customers/drop/polls/weekly");
  if (!can(user, "drop_polls_view")) redirect("/customers");
  const [plant, w] = await Promise.all([kit.branding(user.tenantId), weeklyPolls(user)]);
  if (!w) redirect("/customers/drop/polls");
  const edit = can(user, "drop_polls");
  const row = (q: (typeof w.skipped)[number], note: string, skipped: boolean) => (
    <li key={q.key} className="flex items-start justify-between gap-3 p-3">
      <div className={`min-w-0 space-y-1 ${skipped ? "text-slate-500" : ""}`}>
        <p className="font-semibold break-words">{q.question}</p>
        <p className="text-sm text-slate-600">{q.choices.join(" · ")}</p>
        <p className="text-xs text-slate-600">
          <strong>{note}</strong>
          {q.asked > 0 ? ` · asked ${q.asked} ${q.asked === 1 ? "time" : "times"}` : ""} · {q.why}
        </p>
      </div>
      {edit && (
        <div className="w-20 shrink-0">
          <WeeklyButton body={{ key: q.key, skip: !skipped }} label={skipped ? "Use" : "Skip"} name={q.question} />
        </div>
      )}
    </li>
  );
  return (
    <div className="space-y-4 pb-8">
      <Header user={user} plant={plant} />
      <BackLink href="/customers/drop/polls">← {appNameOf(user.tenantId)} polls</BackLink>
      <h1 className="text-2xl font-bold">Weekly questions</h1>
      <p className="text-sm text-slate-600">Asked one a week, top to bottom, then from the start again.{w.on ? "" : " The weekly polls are off now: the days show when they would open."}</p>
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">{w.coming.map((q) => row(q, weekDay(q.opens_on), false))}</ul>
      {w.skipped.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">Skipped</h2>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">{w.skipped.map((q) => row(q, "Skipped", true))}</ul>
        </section>
      )}
    </div>
  );
}
