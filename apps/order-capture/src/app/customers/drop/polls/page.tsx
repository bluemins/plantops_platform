import { redirect } from "next/navigation";
import { can } from "@/server/access";
import { pollsPage } from "@/server/drop/polls";
import { kit } from "@/server/kit";
import { requirePageUser } from "@/server/session";
import { appNameOf } from "@/server/drop/config";
import { Header } from "../../../header";
import { BackLink } from "../../../parts";
import { weeklyPolls } from "@/server/drop/weekly-polls";
import { weekDay } from "./dates";
import { NewPoll } from "./new-poll";
import { WeeklyButton } from "./weekly-buttons";

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
// a poll closes at midnight after its last day: show that last minute ("15 Nov, 11:59 pm"), not "16 Nov, 12:00 am"
const until = (iso: string) => when(new Date(Date.parse(iso) - 60_000).toISOString());
const STATE = { open: "Open", scheduled: "Not open yet", closed: "Closed" } as const;

/** Owner (support reads): the Drop polls, newest first, and New poll. */
export default async function PollsPage() {
  const user = await requirePageUser("/customers/drop/polls");
  const app = appNameOf(user.tenantId);
  if (!can(user, "drop_polls_view")) redirect("/customers");
  const [plant, data, weekly] = await Promise.all([kit.branding(user.tenantId), pollsPage(user), weeklyPolls(user)]);
  const edit = can(user, "drop_polls");
  const next = weekly?.coming[0];
  return (
    <div className="space-y-4 pb-8">
      <Header user={user} plant={plant} />
      <BackLink href="/customers">← Customers</BackLink>
      <h1 className="text-2xl font-bold">{app} polls</h1>
      <p className="text-sm text-slate-600">One or two tap questions a week for the shops in {app}. Shops earn poll points; only you see the answers.</p>
      {!data.set_up && <p className="text-sm text-slate-600">The customer app isn&apos;t set up for this plant yet.</p>}
      {weekly && (
        <section aria-label="Weekly polls" className={`space-y-3 rounded-2xl bg-white p-4 shadow-sm ${weekly.on ? "border-2 border-green-800" : "border border-slate-200"}`}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold">Weekly polls</h2>
            <span className={`rounded-full px-3 py-1 text-sm font-bold ${weekly.on ? "bg-green-100 text-green-900" : "bg-slate-100 text-slate-700"}`}>{weekly.on ? "On" : "Off"}</span>
          </div>
          {!weekly.on && <p className="text-sm text-slate-600">We ask one ready question a week for you: it opens every Monday at 10 am with a notification to the shops, and closes on Sunday night. You only read the answers.</p>}
          {next && (
            <div>
              <p className="text-sm text-slate-600">
                {weekly.on ? "Next" : "First question"}: {weekDay(next.opens_on)}, 10 am
              </p>
              <p className="font-semibold break-words">{next.question}</p>
              <p className="text-sm text-slate-600">{next.choices.join(" · ")}</p>
            </div>
          )}
          {edit &&
            (weekly.on ? (
              <div className="grid grid-cols-2 gap-2">
                {next && <WeeklyButton body={{ key: next.key, skip: true }} label="Skip this one" />}
                <WeeklyButton body={{ on: false }} label="Switch off" confirm="Switch the weekly polls off? A poll that is open now stays open." />
              </div>
            ) : (
              <WeeklyButton main body={{ on: true }} label="Switch on" />
            ))}
          <a href="/customers/drop/polls/weekly" className="inline-flex min-h-11 items-center text-sm font-semibold text-(--brand)">
            See all {weekly.coming.length + weekly.skipped.length} questions ›
          </a>
        </section>
      )}
      {data.set_up && edit && <NewPoll brands={data.brands} main={data.main_brand!} today={data.today} />}
      {data.polls.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">No poll yet.</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {data.polls.map((p) => (
            <li key={p.id}>
              <a href={`/customers/drop/polls/${p.id}`} className="flex items-start justify-between gap-3 p-3 hover:bg-slate-50">
                <span className="min-w-0">
                  <span className="block font-semibold break-words">{p.question}</span>
                  {p.top && (
                    <span className="block text-sm">
                      {p.state === "closed" ? "Most said" : "So far"}: <strong>{p.top.labels.join(" / ")}</strong> ({p.top.n}{p.top.labels.length > 1 ? " each" : ""} of {p.top.total})
                    </span>
                  )}
                  <span className="block text-xs text-slate-600">
                    {when(p.opens_at)} – {until(p.closes_at)} · {p.brands.join(", ")}{p.weekly ? " · weekly" : ""}
                  </span>
                </span>
                <span className="shrink-0 text-right text-sm">
                  <span className={`block font-semibold ${p.state === "open" ? "text-green-800" : "text-slate-600"}`}>{STATE[p.state]}</span>
                  <span className="block text-slate-600">{p.answers} {p.answers === 1 ? "answer" : "answers"}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
