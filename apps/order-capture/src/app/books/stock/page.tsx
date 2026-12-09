import { redirect } from "next/navigation";
import type { Price } from "@/lib/stock-value";
import { STOCK_GROUP_LABEL } from "@/lib/stock-value";
import { can } from "@/server/access";
import { waitingCount } from "@/server/calls-tab";
import { kit } from "@/server/kit";
import { istToday } from "@/server/ledger";
import { requirePageUser } from "@/server/session";
import { stockPricesPage } from "@/server/stock";
import { Header } from "../../header";
import { SectionTabs } from "../../parts";
import { BooksNav, shortDay } from "../parts";
import { FactorForm, LinkPicker, PriceForm } from "./stock-forms";

const card = "space-y-3 rounded-2xl border border-slate-200 bg-white p-4";
const r2 = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: n < 10 ? 4 : 2 })}`;

function priceLine(p: Price, unit: string) {
  switch (p.state) {
    case "bought":
      return `From purchases: ${p.purchase_item} · ${r2(p.rate)} a ${p.unit ?? "unit"}${p.factor !== 1 ? ` × ${p.factor.toLocaleString("en-IN")} ${p.unit ?? "units"} a ${unit}${p.how === "contents" ? " (Floor Stock's Contents)" : p.how === "typed" ? " (you said)" : ""}` : ""} · ${p.bill}, ${shortDay(p.bill_date)}`;
    case "typed":
      return `Typed by you, from ${shortDay(p.from)}`;
    case "made_from":
      return `Made from ${p.from.join(", ")} (their prices)`;
    case "recipe":
      return `Recipe: ${p.parts.map((x) => `${x.name} ${r2(x.cost)}`).join(" · ")} a bottle × ${p.per_box} a box${p.extra ? ` + ${r2(p.extra)} extra per box` : ""}`;
    case "units":
      return `Linked to "${p.purchase_item}" (bought per ${p.unit ?? "unit"}, counted per ${unit}): say how many make one ${unit}`;
    case "none":
      return p.why === "no_recipe_price"
        ? `${p.detail} has no price yet, so this box can't be valued`
        : p.why === "no_box_size"
          ? "Bottles per box not known (link the item to a PlantOps product in Floor Stock)"
          : p.why === "measure"
            ? `${p.detail}: the recipe's measure doesn't match its Contents (fix in Floor Stock)`
            : "No price: link a purchase item or type a price. Returnable jars and dispensers can stay without one.";
  }
}

/** Books → Stock prices (F2): every Floor Stock item with its price and where it came from. Owner; support reads. */
export default async function StockPricesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePageUser("/books/stock");
  if (!can(user, "books_view")) redirect("/");
  const sp = await searchParams;
  const today = istToday();
  const [plant, s, waiting] = await Promise.all([kit.branding(user.tenantId), stockPricesPage(user, today), waitingCount(user)]);
  const edit = can(user, "books_edit");
  const onlyMissing = sp.f === "none";
  const priced = (p: Price) => "per_unit" in p;
  const missing = s.items.filter((i) => !priced(i.price)).length;
  const shown = onlyMissing ? s.items.filter((i) => !priced(i.price)) : s.items;

  const section = (title: string, kind: "stock" | "finished") => {
    const list = shown.filter((i) => i.kind === kind);
    if (!list.length) return null;
    return (
      <section className={card}>
        <h2 className="text-lg font-bold">{title}</h2>
        <ul className="divide-y divide-slate-100">
          {list.map((i) => (
            <li key={i.item_id} className="space-y-1 py-3 text-sm">
              <div className="flex flex-wrap justify-between gap-2">
                <span className="min-w-0">
                  <b>{i.name}</b> <span className="text-slate-500">· {i.section} · {STOCK_GROUP_LABEL[i.group]}</span>
                </span>
                {"per_unit" in i.price ? (
                  <span className="font-bold">{r2(i.price.per_unit)} a {i.unit}</span>
                ) : (
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">{i.price.state === "units" ? "Units don't match" : "No price"}</span>
                )}
              </div>
              <p className="text-xs text-slate-600">{priceLine(i.price, i.unit)}</p>
              {edit && i.kind === "stock" && <LinkPicker stockItemId={i.item_id} stockName={i.name} suggestion={i.suggestion} choices={s.purchase} linked={i.linked} />}
              {edit && i.price.state === "units" && <FactorForm purchaseItemId={i.price.purchase_item_id} countedUnit={i.unit} boughtUnit={i.price.unit} />}
              {edit && (i.price.state === "typed" || (i.price.state === "none" && (i.kind === "stock" || i.price.why === "no_price"))) && (
                <PriceForm stockItemId={i.item_id} kind="typed" unit={i.unit} today={today} current={i.price.state === "typed" ? i.price.per_unit : null} />
              )}
              {edit && i.kind === "finished" && <PriceForm stockItemId={i.item_id} kind="extra" unit={i.unit} today={today} current={i.price.state === "recipe" ? i.price.extra || null : null} />}
            </li>
          ))}
        </ul>
      </section>
    );
  };

  return (
    <div className="space-y-4">
      <Header user={user} plant={plant} />
      <SectionTabs leads={can(user, "leads_view")} books current="books" waiting={waiting} bills={can(user, "ledger_view")} purchases={can(user, "purchases_view")} cash={can(user, "cash_view")} calls={can(user, "calls_view")} />
      <BooksNav current="stock" />
      <section className={card}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-xl font-bold">Stock prices</h1>
          {missing > 0 && <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">{missing} with no price</span>}
        </div>
        <p className="text-sm text-slate-600">
          Each item Floor Stock counts, with its price per counted unit today: the latest purchase bill (before GST), a price you typed, or a recipe. Prices stay in Sales: Store keepers never see them.
        </p>
        <div className="flex flex-wrap gap-2 text-sm">
          <a href="/books/stock" className={`min-h-10 rounded-full border px-3 py-2 ${onlyMissing ? "border-slate-300" : "border-(--brand-soft) bg-(--brand-soft) font-semibold text-(--brand)"}`}>All ({s.items.length})</a>
          <a href="/books/stock?f=none" className={`min-h-10 rounded-full border px-3 py-2 ${onlyMissing ? "border-(--brand-soft) bg-(--brand-soft) font-semibold text-(--brand)" : "border-slate-300"}`}>No price yet ({missing})</a>
        </div>
      </section>
      {s.state !== "in" ? (
        <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          {s.state === "off" ? "Floor Stock isn't switched on for your plant, so there is nothing to price." : "Floor Stock didn't answer just now. Open the page again in a minute."}
        </p>
      ) : (
        <>
          {section("Materials", "stock")}
          {section("Finished goods", "finished")}
          {!shown.length && <p className="text-sm text-slate-600">Nothing here: every item has a price.</p>}
        </>
      )}
    </div>
  );
}
