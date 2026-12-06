import { Card } from "@plantops/ui";
import { fmtDate } from "@plantops/module-kit/format";
import { qty } from "@/lib/compare";
import { NOT_UPDATED_LABEL } from "@/lib/not-updated";
import { istTime } from "@/lib/days";
import { LinkButton } from "@/lib/ui";
import { kit } from "@/server/kit";
import { requirePageUser } from "@/server/session";
import { listMachines } from "@/server/machines";
import { listSetup } from "@/server/setup";
import { dayView, homeStatus } from "@/server/views";
import type { VersionInfo } from "@/server/counts";
import { CanMakeCard } from "./can-make";
import { Header } from "./header";
import { MachineCard } from "./machine-card";

/** Floor Stock home: is today counted, what is low, and the way to everything else. */
export default async function HomePage() {
  const user = await requirePageUser("/");
  const [plant, setup, status] = await Promise.all([kit.branding(user.tenantId), listSetup(user), homeStatus(user)]);
  const sections = setup.filter((s) => s.status === "active" && s.items.some((i) => i.status === "active"));
  const latest = status.lastDate ? await dayView(user, status.lastDate) : null;
  const canEnter = user.canCount && !user.isSupport;
  // Machine log (v0.102.0): owner, store keepers and support; never Stock viewers
  const machines = user.canCount || user.isSupport ? await listMachines(user) : null;

  return (
    <div className="space-y-5">
      <Header user={user} plant={plant} />
      <h1 className="text-2xl font-bold">Floor Stock</h1>

      {sections.length === 0 ? (
        <Card className="space-y-3">
          <p className="text-lg font-semibold">{user.isViewer ? "No sections to show" : "Sections are not set up yet"}</p>
          {user.isViewer ? (
            <p className="text-slate-600">The plant owner hasn&apos;t picked any sections for you to see yet. Please ask them.</p>
          ) : user.isOwner ? (
            <>
              <p className="text-slate-600">Set up the sections and items your staff count every evening. You can start from a ready starter list.</p>
              <LinkButton href="/setup">⚙ Set up sections</LinkButton>
            </>
          ) : (
            <p className="text-slate-600">Your plant owner has not set up the sections to count yet. Please ask them to do it first.</p>
          )}
        </Card>
      ) : (
        <>
          {/* until 5 am the main card is last night's count (B-05); the calendar day is only a switch */}
          <DayCard label={status.afterMidnight ? "Last night" : "Today"} date={status.today} count={status.todayCount} canEnter={canEnter} main />
          {status.afterMidnight ? (
            <CalendarDayCard date={status.calendarToday} count={status.calendarTodayCount} canEnter={canEnter} />
          ) : (
            !status.yesterdayCount && <DayCard label="Yesterday" date={status.yesterday} count={null} canEnter={canEnter} />
          )}
        </>
      )}

      {latest && latest.not_updated.length > 0 && (
        <Card className="border-amber-200 bg-amber-50">
          <h2 className="mb-1 font-bold text-amber-900">
            {NOT_UPDATED_LABEL} ({latest.not_updated.length}) · count of {fmtDate(latest.date)}
          </h2>
          <p className="text-amber-900">
            {latest.not_updated.map((m) => m.name).join(", ")}: still the number of the count before, though production was entered.{" "}
            <a href={`/day/${latest.date}`} className="font-semibold underline">
              See the day
            </a>
          </p>
        </Card>
      )}

      {latest && latest.low.length > 0 && (
        <Card className="border-red-200 bg-red-50">
          <h2 className="mb-2 font-bold text-red-800">
            Below the limit ({latest.low.length}) · count of {fmtDate(latest.date)}
          </h2>
          <ul className="space-y-1 text-red-900">
            {latest.low.map((r) => (
              <li key={r.item_id}>
                <a href={`/items/${r.item_id}`} className="hover:underline">
                  {r.name}: {qty(r.closing)} {r.unit} (limit {qty(r.min_level!)})
                </a>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {machines && <MachineCard items={machines} canLog={canEnter} isOwner={user.isOwner && !user.isSupport} />}

      <div className="flex flex-wrap gap-2">
        <LinkButton href="/history" variant="secondary">
          History
        </LinkButton>
        {sections.length > 0 && !user.isViewer && (
          <LinkButton href="/setup" variant="secondary">
            ⚙ Sections &amp; items
          </LinkButton>
        )}
        {(user.isOwner || user.isSupport) && (
          <LinkButton href="/changes" variant="secondary">
            Recent changes
          </LinkButton>
        )}
        {user.isOwner && (
          <LinkButton href="/api/export" variant="secondary">
            Export CSV
          </LinkButton>
        )}
        {user.isOwner && (
          <LinkButton href="/support-access" variant="secondary">
            Support access
          </LinkButton>
        )}
      </div>

      {/* last: it can be long, and the buttons above should not be pushed off the screen */}
      {latest && <CanMakeCard groups={latest.can_make} title={latest.date === status.today && !status.afterMidnight ? "Can make from today's stock" : `Can make from the stock of ${fmtDate(latest.date)}`} />}
    </div>
  );
}

function DayCard({ label, date, count, canEnter, main }: { label: string; date: string; count: VersionInfo | null; canEnter: boolean; main?: boolean }) {
  if (count) {
    return (
      <Card className="flex flex-wrap items-center justify-between gap-3 border-green-200 bg-green-50">
        <div>
          <p className="text-lg font-semibold text-green-900">
            ✓ {label}&apos;s count done · {fmtDate(date)}
          </p>
          <p className="text-sm text-green-800">
            {count.version === 1 ? "Counted" : "Corrected"} at {istTime(count.entered_at)} by {count.entered_by}
          </p>
        </div>
        <LinkButton href={`/day/${date}`} variant="secondary">
          View
        </LinkButton>
      </Card>
    );
  }
  return (
    <Card className={`flex flex-wrap items-center justify-between gap-3 ${main ? "border-amber-200 bg-amber-50" : ""}`}>
      <div>
        <p className={`font-semibold ${main ? "text-lg text-amber-900" : ""}`}>
          {label}&apos;s count not done · {fmtDate(date)}
        </p>
        {!canEnter && <p className="text-sm text-slate-600">The store keeper enters it.</p>}
      </div>
      {canEnter && (
        <LinkButton href={`/count?date=${date}`} variant={main ? "primary" : "secondary"}>
          Enter {label.toLowerCase()}&apos;s count
        </LinkButton>
      )}
    </Card>
  );
}

/** After midnight only: the calendar day, offered quietly in case someone really is counting the new day. */
function CalendarDayCard({ date, count, canEnter }: { date: string; count: VersionInfo | null; canEnter: boolean }) {
  if (count) return <DayCard label="Today" date={date} count={count} canEnter={canEnter} />;
  if (!canEnter) return null;
  return (
    <Card className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-slate-700">It&apos;s after midnight. Counting today, {fmtDate(date)}?</p>
      <LinkButton href={`/count?date=${date}`} variant="secondary">
        Count for {fmtDate(date)}
      </LinkButton>
    </Card>
  );
}
