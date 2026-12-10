"use client";

import { useState, type FormEvent } from "react";
import { Button, Card, ErrorText, TextField } from "@plantops/ui";
import { usePlaceBox } from "../place-box";
import { api } from "@/lib/api";
import { LETTERS, type Letter } from "@/lib/letters";
import { OPTIN_TEXT } from "@/lib/optin";
import { NAME_MAX, PLACE_MAX } from "@/lib/upload";
import type { CustomerView } from "@/server/customers";
import type { BrandPalette } from "@/lib/brand";
import { brandColour } from "@/lib/brand";
import { BrandTag, PhoneLink } from "../parts";
import { BulkBar, BulkPanel, type BulkSetup } from "./bulk";

/** balances: owner only (null for everyone else): rupees, > 0 = they owe, < 0 = advance; missing = no bills */
type List = { customers: CustomerView[]; more: boolean; total: number; off: number; balances: Record<string, string> | null; writtenOff?: Record<string, string> | null; letters: Letter[]; locations?: { pinned: number; active: number; at: Record<string, string> } | null };
type Editing = { kind: "new" } | { kind: "edit"; id: string } | null;

const reload = () => window.location.reload();
const fmt = (p: string) => `${p.slice(0, 5)} ${p.slice(5)}`;
const rs = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;

/** The owner's money line: Due (amber), Advance (green) or No due (grey). */
function Money({ balance }: { balance?: string }) {
  const n = Number(balance ?? 0);
  if (n > 0) return <span className="font-bold text-amber-700">Due {rs(n)}</span>;
  if (n < 0) return <span className="font-bold text-emerald-700">Advance {rs(-n)}</span>;
  return <span className="text-slate-500">No due</span>;
}

/** "No brand yet" in the address (NO_BRAND on the server). */
const NO_BRAND = "_";
type Brands = { labels: Record<string, string[]>; palette: BrandPalette; chips: { brand: string; count: number }[]; none: number };
type Where = { q: string; showOff: boolean; letter?: Letter; brand?: string; loc?: Loc; lead?: boolean };
type Loc = "yes" | "no";

/** The list's address with search, switched-off, brand and letter kept (a value of undefined drops that one). */
function listHref(p: Where) {
  const s = new URLSearchParams({ ...(p.q ? { q: p.q } : {}), ...(p.showOff ? { off: "1" } : {}), ...(p.brand ? { b: p.brand } : {}), ...(p.letter ? { l: p.letter } : {}), ...(p.loc ? { loc: p.loc } : {}), ...(p.lead ? { lead: "1" } : {}) });
  return s.size ? `/customers?${s}` : "/customers";
}

/** A phone that chatted on WhatsApp and never ordered (src/server/leads.ts customerListLeads). */
type ListLead = { id: string; ref: string; phone: string; name: string; wa_name: boolean; place: string | null; tag: string; tone: "lead" | "chat" | "hi" | "no"; boxes: string; when: string; old: boolean };
/** Never ordered (L8 + U8, owner 2026-12-09): listed, never made customers until their first order. */
export type LeadView = {
  shown: ListLead[];
  /** never-ordered phones of this search, any letter (the chip's count) */
  total: number;
  /** "Wrong number / test" ones left out (Show switched-off shows them) */
  hidden: number;
  letters: string[];
  byCustomer: Record<string, { id: string; ref: string }>;
  /** ?lead=1: only the leads */
  only: boolean;
  /** Make order (New order) */
  canOrder: boolean;
};

const LEAD_TAG = "rounded-full bg-orange-100 px-2 py-0.5 text-xs font-semibold text-orange-900";
const TONE: Record<ListLead["tone"], string> = {
  lead: "bg-indigo-50 text-indigo-900",
  chat: "bg-orange-100 text-orange-900",
  hi: "bg-slate-100 text-slate-700",
  no: "bg-slate-100 text-slate-600",
};

/** All customers · Never ordered N */
function LeadChips({ where, total }: { where: Where; total: number }) {
  const chip = "flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm font-semibold";
  const on = `${chip} bg-(--brand) text-(--brand-contrast)`;
  const off = `${chip} border border-slate-200 bg-white text-slate-800 hover:bg-slate-50`;
  return (
    <nav aria-label="Customers or never ordered" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
      <a href={listHref({ ...where, lead: false })} aria-current={!where.lead ? "page" : undefined} className={!where.lead ? on : off}>
        All customers
      </a>
      <a href={listHref({ ...where, lead: true })} aria-current={where.lead ? "page" : undefined} className={where.lead ? on : `${chip} border border-orange-300 bg-orange-50 text-orange-900 hover:bg-orange-100`}>
        Never ordered <span className="font-normal opacity-75">{total}</span>
      </a>
    </nav>
  );
}

/** Never ordered, above the customers (mock-up XW4m4E29pubMsjb2pQYuLa screen 3): they become customers with their first order. */
function LeadRows({ leads, plainPhones, where }: { leads: LeadView; plainPhones: boolean; where: Where }) {
  return (
    <Card className="border-orange-200 p-3">
      <p className="px-1 font-semibold">Never ordered: WhatsApp chats</p>
      <p className="px-1 text-sm text-slate-600">People who chatted on WhatsApp but never ordered. Kept for good. They become customers with their first order (Make order).</p>
      {leads.shown.length === 0 ? (
        <p className="p-2 text-sm text-slate-500">Nobody for this search or letter.</p>
      ) : (
        <ul className="mt-1 divide-y divide-slate-100">
          {leads.shown.map((l) => (
            <li key={l.id} className="px-1 py-2">
              <div className="flex items-center justify-between gap-3">
                <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
                  <a href={`/leads/${l.id}`} className="font-semibold break-words hover:underline">
                    {l.name}
                  </a>
                  {l.wa_name && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">WhatsApp name</span>}
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${TONE[l.tone]}`}>{l.tag}</span>
                </p>
                <a href={`/leads/${l.id}`} className="inline-flex min-h-11 shrink-0 items-center text-sm font-semibold text-(--brand)">
                  {l.ref} ›
                </a>
              </div>
              <div className="flex items-center justify-between gap-3 text-sm">
                <p className="min-w-0 text-slate-500">
                  {l.place ? `${l.place} · ` : ""}
                  {l.boxes ? `${l.boxes} · ` : ""}
                  <span className={l.old ? "font-semibold text-red-700" : ""}>{l.when}</span>
                </p>
                <div className="flex shrink-0 flex-wrap items-center justify-end gap-x-4">
                  <PhoneLink phone={l.phone} plain={plainPhones} />
                  {leads.canOrder && (
                    <a href={`/new?lead=${l.id}`} className="inline-flex min-h-11 items-center font-semibold text-(--brand)">
                      Make order
                    </a>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {leads.hidden > 0 && !where.showOff && (
        <p className="px-1 pt-1 text-sm text-slate-500">
          {leads.hidden} &ldquo;Wrong number / test&rdquo; {leads.hidden === 1 ? "one shows" : "ones show"} only with{" "}
          <a href={listHref({ ...where, showOff: true })} className="font-semibold text-(--brand)">
            Show switched-off
          </a>
          .
        </p>
      )}
    </Card>
  );
}

/**
 * All · each brand with its customers · No brand yet (mock-up Xe7FYe8DnR4APvLu8RzxXy): one row above the letters, each
 * chip in its brand's colour; the picked one gets a ring. Counts follow "Show switched-off", not the search or letter.
 */
function BrandStrip({ where, brands }: { where: Where; brands: Brands }) {
  const chip = "flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm font-semibold";
  const ring = "ring-2 ring-(--brand) ring-offset-1";
  const all = !where.brand;
  return (
    <div className="space-y-1">
      <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Brand</p>
      <nav aria-label="Show customers by brand" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pt-0.5 pb-1">
        <a href={listHref({ ...where, brand: undefined })} aria-current={all ? "page" : undefined} className={`${chip} ${all ? "bg-(--brand) text-(--brand-contrast)" : "border border-slate-200 bg-white text-slate-800 hover:bg-slate-50"}`}>
          All
        </a>
        {brands.chips.map(({ brand, count }) => {
          const on = where.brand === brand.trim().toLowerCase();
          return (
            <a key={brand} href={listHref({ ...where, brand: brand.trim().toLowerCase() })} aria-current={on ? "page" : undefined} className={`${chip} ${brandColour(brand, brands.palette)} ${on ? ring : ""}`}>
              {brand}
              <span className="font-normal opacity-75">{count}</span>
            </a>
          );
        })}
        {brands.none > 0 && (
          <a href={listHref({ ...where, brand: NO_BRAND })} aria-current={where.brand === NO_BRAND ? "page" : undefined} className={`${chip} border border-dashed border-slate-300 bg-white text-slate-700 ${where.brand === NO_BRAND ? ring : ""}`} title="Customers with no brand tag: no Brands they buy and no orders or bills yet">
            No brand yet
            <span className="font-normal opacity-75">{brands.none}</span>
          </a>
        )}
      </nav>
    </div>
  );
}

/** The picked brand as shown ("Bluemins 20L"), or "no brand yet". */
function brandName(brands: Brands, b: string) {
  return b === NO_BRAND ? null : (brands.chips.find((c) => c.brand.trim().toLowerCase() === b)?.brand ?? b);
}

/** All · A–Z · #: one row that scrolls sideways on a phone. Letters with no customer (for this search) are greyed. */
function LetterStrip({ q, showOff, letter, brand, loc, lead, have }: { q: string; showOff: boolean; letter?: Letter; brand?: string; loc?: Loc; lead?: boolean; have: string[] }) {
  const chip = "flex h-10 min-w-10 shrink-0 items-center justify-center rounded-lg border px-2 font-bold";
  const on = `${chip} border-(--brand) bg-(--brand) text-(--brand-contrast)`;
  const off = `${chip} border-slate-200 bg-white text-slate-800 hover:bg-slate-50`;
  return (
    <nav aria-label="Show customers by first letter" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
      <a href={listHref({ q, showOff, brand, loc, lead })} aria-current={!letter ? "page" : undefined} className={!letter ? on : off}>
        All
      </a>
      {LETTERS.map((l) =>
        l === letter ? (
          <a key={l} href={listHref({ q, showOff, brand, loc, lead, letter: l })} aria-current="page" className={on}>
            {l}
          </a>
        ) : have.includes(l) ? (
          <a key={l} href={listHref({ q, showOff, brand, loc, lead, letter: l })} className={off} title={l === "#" ? "Names starting with a number or other sign" : undefined}>
            {l}
          </a>
        ) : (
          <span key={l} aria-disabled="true" className={`${chip} border-transparent text-slate-300`}>
            {l}
          </span>
        ),
      )}
    </nav>
  );
}

/** Search, add, edit name / place, switch off / on. PlantOps support gets the same list without buttons. */
const SHORT = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

/** "📍 16 of 976 customers have a shop location" + All · Has location · No location (Shop map SM1, mock-up A). */
function LocationStrip({ where, pinned, active }: { where: Where; pinned: number; active: number }) {
  const chip = "flex min-h-9 shrink-0 items-center gap-1 rounded-full px-3 text-sm font-semibold";
  const on = `${chip} bg-(--brand) text-(--brand-contrast)`;
  const off = `${chip} border border-slate-200 bg-white text-slate-700 hover:bg-slate-50`;
  const pct = active ? Math.round((pinned / active) * 1000) / 10 : 0;
  return (
    <div className="space-y-2">
      <div className="rounded-xl bg-(--brand-soft) px-3 py-2 text-sm">
        <b>📍 {pinned.toLocaleString("en-IN")} of {active.toLocaleString("en-IN")}</b> customers have a shop location
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white" aria-hidden>
          <div className="h-full bg-(--brand)" style={{ width: `${Math.max(pct, pinned ? 1 : 0)}%` }} />
        </div>
      </div>
      <nav aria-label="Show customers by shop location" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        <a href={listHref({ ...where, loc: undefined })} aria-current={!where.loc ? "page" : undefined} className={!where.loc ? on : off}>All</a>
        <a href={listHref({ ...where, loc: "yes" })} aria-current={where.loc === "yes" ? "page" : undefined} className={where.loc === "yes" ? on : off}>
          📍 Has location <span className="font-normal opacity-75">{pinned}</span>
        </a>
        <a href={listHref({ ...where, loc: "no" })} aria-current={where.loc === "no" ? "page" : undefined} className={where.loc === "no" ? on : off}>
          No location <span className="font-normal opacity-75">{Math.max(0, active - pinned)}</span>
        </a>
      </nav>
    </div>
  );
}

export function CustomersEditor({ list, brands, q, showOff, letter, brand, loc, canEdit, plainPhones, accounts = false, dropPhones = false, brandsLink = false, bulk = null, leads = null }: { list: List; brands: Brands; q: string; showOff: boolean; letter?: Letter; brand?: string; loc?: Loc; canEdit: boolean; plainPhones: boolean; accounts?: boolean; dropPhones?: boolean; brandsLink?: boolean; bulk?: BulkSetup | null; leads?: LeadView | null }) {
  const only = Boolean(leads?.only);
  const where: Where = { q, showOff, letter, brand, loc, lead: only };
  const [editing, setEditing] = useState<Editing>(null);
  const [error, setError] = useState<string>();
  const close = () => setEditing(null);
  // Select mode (owner only): tick customers, then Change… (bulk.tsx)
  const [selecting, setSelecting] = useState(false);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [panel, setPanel] = useState(false);
  const shownIds = list.customers.map((c) => c.id);
  const allTicked = shownIds.length > 0 && shownIds.every((id) => ticked.has(id));
  const tick = (id: string) => setTicked((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });
  const tickAll = () => setTicked(allTicked ? new Set() : new Set(shownIds.slice(0, bulk?.max ?? 500)));
  const stopSelecting = () => {
    setSelecting(false);
    setTicked(new Set());
  };

  async function toggle(c: CustomerView) {
    setError(undefined);
    const r = await api(`/api/customers/${c.id}`, { method: "PATCH", body: { active: !c.active } });
    if (!r.ok) return setError(r.error);
    reload();
  }

  return (
    <div className="space-y-4">
      <form method="get" className="flex gap-2">
        <input
          name="q"
          defaultValue={q}
          aria-label="Search customers"
          placeholder="Search name, place or phone"
          className="min-h-12 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-4 text-base focus:border-(--brand) focus:outline-none focus:ring-2 focus:ring-(--brand-ring)"
        />
        {showOff && <input type="hidden" name="off" value="1" />}
        {brand && <input type="hidden" name="b" value={brand} />}
        {letter && <input type="hidden" name="l" value={letter} />}
        {loc && <input type="hidden" name="loc" value={loc} />}
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>

      <div className="flex flex-wrap items-center gap-3">
        {canEdit && editing?.kind !== "new" && !selecting && <Button onClick={() => setEditing({ kind: "new" })}>+ Add customer</Button>}
        {bulk && !only && list.customers.length > 0 &&
          (selecting ? (
            <Button onClick={stopSelecting}>Done</Button>
          ) : (
            <Button
              variant="secondary"
              onClick={() => {
                setEditing(null);
                setSelecting(true);
              }}
            >
              Select
            </Button>
          ))}
        {(only ? (leads?.hidden ?? 0) > 0 || showOff : list.off > 0) && (
          <a href={listHref({ q, showOff: !showOff, letter, brand, loc, lead: only })} className="flex min-h-12 items-center text-sm font-semibold text-(--brand)">
            {showOff ? "Hide switched-off" : `Show switched-off (${only ? leads!.hidden : list.off})`}
          </a>
        )}
      </div>
      {editing?.kind === "new" && <CustomerForm onClose={close} />}
      <ErrorText>{error}</ErrorText>

      {leads && (leads.total > 0 || only) && <LeadChips where={where} total={leads.total} />}
      {!only && list.total > 0 && list.locations && <LocationStrip where={{ q, showOff, letter, brand, loc }} pinned={list.locations.pinned} active={list.locations.active} />}
      {!only && list.total > 0 && (brands.chips.length > 0 || brand) && <BrandStrip where={{ q, showOff, letter, brand, loc }} brands={brands} />}
      {(list.total > 0 || (leads?.total ?? 0) > 0) && (
        <div className="space-y-1">
          {!only && (brands.chips.length > 0 || brand) && <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Name</p>}
          <LetterStrip q={q} showOff={showOff} letter={letter} brand={brand} loc={loc} lead={only} have={only ? (leads?.letters ?? []) : [...new Set([...list.letters, ...(leads?.letters ?? [])])]} />
        </div>
      )}
      {!only && (letter || brand || loc) && list.customers.length > 0 && (
        <p className="text-sm text-slate-500">
          <b className="text-slate-800">{list.more ? `More than ${list.customers.length}` : list.customers.length}</b> customer{list.customers.length === 1 ? "" : "s"}
          {brand && (brand === NO_BRAND ? " with no brand yet" : <> buying <b className="text-slate-800">{brandName(brands, brand)}</b></>)}
          {letter ? ` starting with ${letter === "#" ? "a number or other sign" : letter}` : ""}
          {loc === "yes" ? " with a shop location" : loc === "no" ? " with no shop location" : ""}
          {q ? ` matching “${q}”` : ""}{" "}
          <a href={listHref({ q, showOff })} className="ml-1 font-semibold text-(--brand)">
            ✕ Clear
          </a>
        </p>
      )}

      {selecting && list.customers.length > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-(--brand-soft) px-3 py-2 text-sm">
          <label className="flex min-h-11 items-center gap-2 font-semibold">
            <input type="checkbox" checked={allTicked} onChange={tickAll} className="h-5 w-5 accent-(--brand)" />
            Select all {list.customers.length} shown
          </label>
          <span className="text-slate-600">{ticked.size} ticked</span>
        </div>
      )}

      {leads && (only || leads.shown.length > 0) && !selecting && <LeadRows leads={leads} plainPhones={plainPhones} where={where} />}
      {!only && (
      <Card className={`p-3 ${selecting ? "mb-24" : ""}`}>
        {list.customers.length === 0 ? (
          <p className="p-2 text-slate-500">
            {loc && !brand && !letter
              ? `No customer ${loc === "yes" ? "with" : "without"} a shop location${q ? " for this search" : ""}.`
              : brand || letter
              ? `No customer${brand ? (brand === NO_BRAND ? " without a brand" : ` buying ${brandName(brands, brand)}`) : ""}${letter ? ` starts with ${letter === "#" ? "a number or other sign" : letter}` : ""}${q ? " for this search" : ""}.`
              : q ? "No customer matches this search." : list.total === 0 ? "No customers yet." : "No customers to show."}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {list.customers.map((c) => (
              <li key={c.id} className="py-2">
                {selecting ? (
                  <label className={`flex min-h-11 items-center gap-3 px-1 ${c.active ? "" : "text-slate-400"}`}>
                    <input type="checkbox" checked={ticked.has(c.id)} onChange={() => tick(c.id)} className="h-5 w-5 shrink-0 accent-(--brand)" />
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                        <span className="font-semibold break-words">{c.name}</span>
                        {(brands.labels[c.id] ?? []).map((b) => (
                          <BrandTag key={b} brand={b} palette={brands.palette} />
                        ))}
                        {!c.active && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">Off</span>}
                      </span>
                      <span className="block text-sm text-slate-500">
                        {c.place} · {fmt(c.phone)}
                      </span>
                    </span>
                  </label>
                ) : editing?.kind === "edit" && editing.id === c.id ? (
                  <CustomerForm customer={c} onClose={close} onSwitchOff={() => toggle(c)} />
                ) : (
                  <div className={`px-1 ${c.active ? "" : "text-slate-400"}`}>
                    {/* line 1: name + brand labels | Account › (or 📍 Location); line 2: place + money | Edit + phone (mock-up F4xKTCKEAfjioGbsadR3gr) */}
                    <div className="flex items-center justify-between gap-3">
                      <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
                        {accounts ? (
                          <a href={`/customers/${c.id}`} className="font-semibold break-words hover:underline">
                            {c.name}
                          </a>
                        ) : (
                          <span className="font-semibold break-words">{c.name}</span>
                        )}
                        {(brands.labels[c.id] ?? []).map((b) => (
                          <BrandTag key={b} brand={b} palette={brands.palette} />
                        ))}
                        {!c.active && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">Off</span>}
                        {leads?.byCustomer[c.id] && (
                          <a href={`/leads/${leads.byCustomer[c.id]!.id}`} className={`${LEAD_TAG} hover:underline`} title="A WhatsApp chat that hasn't become an order yet">
                            Lead · no order yet
                          </a>
                        )}
                        {c.reminders === "granted" && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">Reminders</span>}
                      </p>
                      {accounts ? (
                        <a href={`/customers/${c.id}`} className="inline-flex min-h-11 shrink-0 items-center text-sm font-semibold text-(--brand)">
                          Account ›
                        </a>
                      ) : (
                        <a href={`/shops/${c.id}`} className="inline-flex min-h-11 shrink-0 items-center text-sm font-semibold text-(--brand)">
                          📍 Location
                        </a>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <p className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                        <span className={c.active ? "text-slate-500" : ""}>{c.place}</span>
                        {list.locations &&
                          (list.locations.at[c.id] ? (
                            <span className="text-xs font-semibold text-green-700">📍 {SHORT.format(new Date(list.locations.at[c.id]!))}</span>
                          ) : (
                            <span className="text-xs font-semibold text-amber-700">No location</span>
                          ))}
                        {list.balances && <Money balance={list.balances[c.id]} />}
                        {list.writtenOff?.[c.id] && <span className="rounded-full bg-red-100 px-2 py-px text-xs font-semibold text-red-800">Written off {rs(Number(list.writtenOff[c.id]))}</span>}
                      </p>
                      <div className="flex shrink-0 flex-wrap items-center justify-end gap-x-4">
                        {canEdit &&
                          (c.active ? (
                            <button type="button" onClick={() => setEditing({ kind: "edit", id: c.id })} className="-mx-3 min-h-11 rounded-lg px-3 font-semibold text-slate-600 hover:bg-slate-100">
                              Edit
                            </button>
                          ) : (
                            <button type="button" onClick={() => toggle(c)} className="min-h-11 rounded-lg border border-slate-300 px-3 font-semibold text-slate-700 hover:bg-slate-50">
                              Switch on
                            </button>
                          ))}
                        <PhoneLink phone={c.phone} plain={plainPhones || !c.active} />
                        {brandsLink && !accounts && (
                          <a href={`/customers/${c.id}/brands`} className="inline-flex min-h-11 items-center font-semibold text-(--brand)">
                            Brands
                          </a>
                        )}
                        {dropPhones && !accounts && (
                          <a href={`/customers/${c.id}/drop`} className="inline-flex min-h-11 items-center font-semibold text-(--brand)">
                            Drop phones
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {list.more && <p className="p-2 text-sm text-slate-500">More customers than shown: type in the search box to narrow the list.</p>}
      </Card>
      )}
      {selecting && bulk && <BulkBar count={ticked.size} onChange={() => setPanel(true)} />}
      {panel && bulk && (
        <BulkPanel
          ids={[...ticked]}
          names={list.customers.filter((c) => ticked.has(c.id)).map((c) => c.name)}
          setup={bulk}
          palette={brands.palette}
          onClose={() => setPanel(false)}
        />
      )}
    </div>
  );
}

/** Add (name, phone, place) or edit (name, place: the phone is fixed). */
function CustomerForm({ customer, onClose, onSwitchOff }: { customer?: CustomerView; onClose: () => void; onSwitchOff?: () => void }) {
  const [error, setError] = useState<string>();
  const [found, setFound] = useState<CustomerView>();
  const [busy, setBusy] = useState(false);
  const placeBox = usePlaceBox(customer?.place ?? "");

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const agreed = f.get("reminders") === "on";
    const place = await placeBox.confirm(); // a name not on the place list asks once (G4 step 2)
    if (place === null) return;
    const body = {
      name: String(f.get("name") ?? ""),
      place,
      ...(customer ? {} : { phone: String(f.get("phone") ?? "") }),
      // only when the tick changed: a consent row is a record of what the customer said
      ...(customer?.active && agreed !== (customer.reminders === "granted") ? { reminders: agreed } : {}),
    };
    setBusy(true);
    setError(undefined);
    setFound(undefined);
    const r = customer ? await api(`/api/customers/${customer.id}`, { method: "PATCH", body }) : await api<{ customer?: CustomerView }>("/api/customers", { body });
    setBusy(false);
    if (r.status === 409 && !customer) {
      setFound((r.data as { customer?: CustomerView }).customer);
      return setError(r.error);
    }
    if (!r.ok) return setError(r.error);
    reload();
  }

  async function switchOn(c: CustomerView) {
    const r = await api(`/api/customers/${c.id}`, { method: "PATCH", body: { active: true } });
    if (!r.ok) return setError(r.error);
    reload();
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl bg-slate-50 p-3">
      <TextField label="Name" name="name" defaultValue={customer?.name} maxLength={NAME_MAX} required autoComplete="off" />
      {customer ? (
        <p className="text-sm text-slate-600">
          Phone {fmt(customer.phone)} <span className="text-slate-500">(can&apos;t be changed: a different number is a new customer)</span>
        </p>
      ) : (
        <TextField label="Phone" name="phone" inputMode="tel" placeholder="98765 43210" maxLength={30} required autoComplete="off" />
      )}
      {placeBox.field({ label: "Place", id: customer ? `place-${customer.id}` : "place-new", required: true, maxLength: PLACE_MAX })}
      {customer?.active && (
        <label className="flex min-h-11 items-start gap-3 text-sm">
          <input type="checkbox" name="reminders" defaultChecked={customer.reminders === "granted"} className="mt-1 h-5 w-5 shrink-0 accent-(--brand)" />
          <span>
            <span className="font-semibold">Agreed to WhatsApp reminders</span>
            <span className="block text-slate-600">Tick only after reading this to the customer and hearing yes: &ldquo;{OPTIN_TEXT}&rdquo;</span>
          </span>
        </label>
      )}
      <ErrorText>{error}</ErrorText>
      {found && !found.active && (
        <Button type="button" variant="secondary" onClick={() => switchOn(found)}>
          Switch {found.name} back on
        </Button>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : customer ? "Save" : "Add customer"}
        </Button>
        <Button type="button" variant="secondary" onClick={onClose}>
          Cancel
        </Button>
      </div>
      {customer?.active && onSwitchOff && (
        <div className="border-t border-slate-200 pt-3">
          <button
            type="button"
            onClick={() => window.confirm(`Switch off ${customer.name}? They leave this list and New order. You can switch them back on later.`) && onSwitchOff()}
            className="min-h-11 rounded-lg border border-red-200 bg-white px-4 text-sm font-semibold text-red-700 hover:bg-red-50"
          >
            Switch off this customer
          </button>
        </div>
      )}
    </form>
  );
}
