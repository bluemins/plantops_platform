import { Card } from "@plantops/ui";
import { quicknessText, STAGE_SHORT, STAGES, STATUS_TEXT } from "@/lib/leads";
import { can } from "@/server/access";
import { kit } from "@/server/kit";
import { LEAD_FILTERS, leadsTab, type LeadCard, type LeadFilter } from "@/server/leads";
import { requirePageUser } from "@/server/session";
import { AutoRefresh } from "../calls/card";
import { Header } from "../header";
import { SectionTabs } from "../parts";

type Search = Promise<Record<string, string | string[] | undefined>>;
const CHIP: Record<LeadFilter, string> = { waiting: "Waiting", unfinished: "Unfinished chats", order: "Became order", not_interested: "Not interested", all: "All" };
const TAG: Record<string, string> = {
  new_number: "bg-indigo-50 text-indigo-900",
  switched_off: "bg-orange-100 text-orange-900",
};
const telHref = (phone: string) => `tel:+91${phone}`;
const spaced = (p: string) => `${p.slice(0, 5)} ${p.slice(5)}`;

/**
 * WhatsApp leads (owner 2026-12-09; mock-up https://claude.ai/artifact/GYB1fP9daJL3a4QzEiwHaz screen 1): chats the bot
 * couldn't turn into an order, this month's conversion, and Make order / Call / Not interested. No amounts.
 */
export default async function LeadsPage({ searchParams }: { searchParams: Search }) {
  const sp = await searchParams;
  const f = (Array.isArray(sp.f) ? sp.f[0] : sp.f) as LeadFilter | undefined;
  const filter: LeadFilter = f && LEAD_FILTERS.includes(f) ? f : "waiting";
  const user = await requirePageUser(`/leads${filter === "waiting" ? "" : `?f=${filter}`}`);
  const plant = await kit.branding(user.tenantId);
  if (!can(user, "leads_view")) {
    return (
      <div className="space-y-5">
        <Header user={user} plant={plant} />
        <Card>You don&apos;t have access to WhatsApp leads. Ask the plant owner.</Card>
      </div>
    );
  }
  const tab = await leadsTab(user, filter);
  const s = tab.summary;
  const ch = tab.chats;
  const quick = quicknessText(s.median_hours);
  const pct = (n: number) => (s.total ? `${(n * 100) / s.total}%` : "0%");
  const canEnter = can(user, "enter") && !user.isSupport;

  return (
    <div className="space-y-4">
      <AutoRefresh seconds={60} />
      <Header user={user} plant={plant} />
      {can(user, "read") && (
        <SectionTabs books={can(user, "books_view")} current="leads" waiting={0} bills={can(user, "ledger_view")} purchases={can(user, "purchases_view")} cash={can(user, "cash_view")} calls={can(user, "calls_view")} leads leadsWaiting={tab.counts.waiting} />
      )}
      <h1 className="text-2xl font-bold">WhatsApp leads</h1>

      {filter === "unfinished" ? (
        <section aria-label="Unfinished chats this month" className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-sm text-slate-600">{s.month} so far · unfinished WhatsApp chats</p>
          {ch.total === 0 ? (
            <p className="text-slate-600">No unfinished chats yet this month. A chat that stops for 30 minutes before the customer says YES shows here.</p>
          ) : (
            <>
              <p className="flex items-baseline gap-2">
                <span className="text-3xl font-bold text-(--brand)">{ch.total}</span>
                <span className="text-slate-700">chat{ch.total === 1 ? "" : "s"} stopped before YES</span>
              </p>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm text-slate-700 sm:grid-cols-4">
                {STAGES.map((k) => (
                  <span key={k}>
                    <b className={k === "summary" ? "text-orange-800" : "text-slate-900"}>{ch.by_stage[k]}</b> {STAGE_SHORT[k]}
                  </span>
                ))}
              </div>
              <p className="text-sm text-slate-600">
                {ch.came_back} came back and ordered by themselves · not counted in the leads %
              </p>
            </>
          )}
        </section>
      ) : (
      <section aria-label="This month" className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
        <p className="text-sm text-slate-600">{s.month} so far · WhatsApp leads</p>
        {s.total === 0 ? (
          <p className="text-slate-600">No leads yet this month. A WhatsApp chat that couldn&apos;t become an order by itself shows here.</p>
        ) : (
          <>
            <p className="flex items-baseline gap-2">
              <span className="text-3xl font-bold text-(--brand)">{s.percent}%</span>
              <span className="text-slate-700">became orders</span>
            </p>
            <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
              <div className="bg-(--brand)" style={{ width: pct(s.order) }} />
              <div className="bg-orange-400" style={{ width: pct(s.waiting) }} />
            </div>
            <div className="grid grid-cols-3 gap-2 text-sm text-slate-700">
              <span>
                <b className="text-(--brand)">{s.order}</b> became order
              </span>
              <span>
                <b className="text-orange-800">{s.waiting}</b> waiting
              </span>
              <span>
                <b>{s.not_interested}</b> not interested
              </span>
            </div>
            <p className="text-sm text-slate-600">
              {s.total} lead{s.total === 1 ? "" : "s"}
              {quick ? ` · usually ordered ${quick} of the chat` : ""}
            </p>
          </>
        )}
      </section>
      )}

      <nav aria-label="Show" className="flex flex-wrap gap-2">
        {LEAD_FILTERS.map((k) => (
          <a
            key={k}
            href={k === "waiting" ? "/leads" : `/leads?f=${k}`}
            aria-current={k === filter ? "page" : undefined}
            className={`flex min-h-11 items-center rounded-full px-4 text-sm font-semibold ${k === filter ? "bg-(--brand) text-(--brand-contrast)" : "border border-slate-300 bg-white text-slate-700"}`}
          >
            {CHIP[k]} {k === "all" ? "" : tab.counts[k]}
          </a>
        ))}
      </nav>

      {tab.cards.length === 0 ? (
        <Card>
          <p className="text-slate-500">{filter === "waiting" ? "Nobody is waiting. Every lead has been handled." : filter === "unfinished" ? "No unfinished chat waiting." : "No leads here."}</p>
        </Card>
      ) : (
        tab.cards.map((c) => (c.reason === "unfinished" ? <ChatCardView key={c.id} c={c} canEnter={canEnter} plain={user.isSupport} /> : <LeadCardView key={c.id} c={c} canEnter={canEnter} plain={user.isSupport} />))
      )}
      {tab.counts.all >= 300 && <p className="text-center text-sm text-slate-500">Showing the newest 300 leads.</p>}
    </div>
  );
}

/** The 4 steps of a chat as a bar: filled up to the step reached; orange when they stopped at the summary. */
export function StageBar({ stage }: { stage: NonNullable<LeadCard["stage"]> }) {
  const n = STAGES.indexOf(stage) + 1;
  const on = stage === "summary" ? "bg-orange-500" : "bg-(--brand)";
  return (
    <div className="flex gap-1" aria-hidden="true">
      {STAGES.map((k, i) => (
        <span key={k} className={`h-1.5 flex-1 rounded-full ${i < n ? on : "bg-slate-200"}`} />
      ))}
    </div>
  );
}

/** One unfinished chat (mock-up XW4m4E29pubMsjb2pQYuLa screen 1): who, how far they got, the basket, Make order / Call. */
function ChatCardView({ c, canEnter, plain }: { c: LeadCard; canEnter: boolean; plain: boolean }) {
  const place = c.address ?? c.customer?.place ?? null;
  const stopped = c.when.split(" · ")[1] ?? c.when;
  return (
    <section aria-label={`${c.ref} ${c.who}`} className="space-y-1.5 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
      <div className="flex items-baseline justify-between gap-2">
        <a href={`/leads/${c.id}`} className="min-w-0 truncate text-base font-bold text-slate-900 underline-offset-2 hover:underline">
          {c.who}
          {c.wa_name && <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 align-middle text-xs font-normal text-slate-600">WhatsApp name</span>}
        </a>
        <span className={`shrink-0 text-sm whitespace-nowrap ${c.old ? "font-semibold text-red-700" : "text-slate-500"}`}>stopped {c.old ? c.when : stopped}</span>
      </div>
      <p className="text-sm text-slate-600">
        {c.customer ? "Customer · " : ""}
        {place ? `${place} · ` : ""}
        <span className="font-mono">{spaced(c.phone)}</span> · {c.ref}
      </p>
      <StageBar stage={c.stage!} />
      <p className={`text-sm font-semibold ${c.stage === "summary" ? "text-orange-800" : c.stage === "hi" ? "text-slate-600" : "text-(--brand)"}`}>{c.stage_text}</p>
      {c.lines.length > 0 && <p className="font-medium">{c.boxes}</p>}
      {c.state.status !== "waiting" && (
        <span className={`inline-block rounded-md px-2 py-0.5 text-xs font-semibold ${c.state.status === "not_interested" ? "bg-slate-200 text-slate-700" : "bg-green-100 text-green-800"}`}>
          {c.state.status === "order" ? `Came back: ${c.state.order!.ref}` : c.state.status === "came_back" ? `Came back: ${c.state.lead!.ref}` : `${STATUS_TEXT.not_interested}${c.state.not_reason ? `: ${c.state.not_reason}` : ""}`}
        </span>
      )}
      {c.state.status === "waiting" && !plain && (
        <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2 pt-1">
          {canEnter ? (
            <a href={`/new?lead=${c.id}`} className="flex min-h-12 items-center justify-center rounded-xl bg-(--brand) px-3 font-semibold text-(--brand-contrast)">
              Make order
            </a>
          ) : (
            <a href={`/leads/${c.id}`} className="flex min-h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-3 font-semibold">
              Open
            </a>
          )}
          <a href={telHref(c.phone)} aria-label={`Call ${spaced(c.phone)}`} className="flex min-h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-lg">
            📞
          </a>
          <a href={`/leads/${c.id}#not`} className="flex min-h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-700">
            Not interested
          </a>
        </div>
      )}
    </section>
  );
}

function LeadCardView({ c, canEnter, plain }: { c: LeadCard; canEnter: boolean; plain: boolean }) {
  const who = c.who;
  const place = c.address ?? c.customer?.place ?? null;
  return (
    <section aria-label={`${c.ref} ${who}`} className="space-y-1.5 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
      <div className="flex items-baseline justify-between gap-2">
        <a href={`/leads/${c.id}`} className="min-w-0 truncate text-base font-bold text-slate-900 underline-offset-2 hover:underline">
          {who}
        </a>
        <span className={`shrink-0 text-sm whitespace-nowrap ${c.old ? "font-semibold text-red-700" : "text-slate-500"}`}>{c.when}</span>
      </div>
      <p className="text-sm text-slate-600">
        {place ? `${place} · ` : ""}
        <span className="font-mono">{spaced(c.phone)}</span> · {c.ref}
      </p>
      <p className="font-medium">{c.boxes}</p>
      <div className="flex flex-wrap gap-1.5">
        <span className={`rounded-md px-2 py-0.5 text-xs ${TAG[c.reason] ?? "bg-slate-100 text-slate-700"}`}>{c.reason_text}</span>
        {c.state.status !== "waiting" && (
          <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${c.state.status === "order" ? "bg-green-100 text-green-800" : "bg-slate-200 text-slate-700"}`}>
            {c.state.status === "order" ? `Became ${c.state.order!.ref}` : c.state.status === "came_back" ? `Came back: ${c.state.lead!.ref}` : `${STATUS_TEXT.not_interested}${c.state.not_reason ? `: ${c.state.not_reason}` : ""}`}
          </span>
        )}
      </div>
      {c.state.status === "waiting" && !plain && (
        <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2 pt-1">
          {canEnter ? (
            <a href={`/new?lead=${c.id}`} className="flex min-h-12 items-center justify-center rounded-xl bg-(--brand) px-3 font-semibold text-(--brand-contrast)">
              Make order
            </a>
          ) : (
            <a href={`/leads/${c.id}`} className="flex min-h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-3 font-semibold">
              Open
            </a>
          )}
          <a href={telHref(c.phone)} aria-label={`Call ${spaced(c.phone)}`} className="flex min-h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-lg">
            📞
          </a>
          <a href={`/leads/${c.id}#not`} className="flex min-h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-700">
            Not interested
          </a>
        </div>
      )}
      {c.state.status === "order" && (
        <a href={`/o/${c.state.order!.id}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-(--brand) underline">
          Open {c.state.order!.ref}
        </a>
      )}
    </section>
  );
}
