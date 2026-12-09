import { redirect } from "next/navigation";
import { can } from "@/server/access";
import { sortList } from "@/server/books";
import { waitingCount } from "@/server/calls-tab";
import { kit } from "@/server/kit";
import { requirePageUser } from "@/server/session";
import { Header } from "../../header";
import { SectionTabs } from "../../parts";
import { BooksNav } from "../parts";
import { SortForm } from "./sort-form";

/** Books → Sort your costs (F1): purchase items and cash-book expense types into cost groups. Owner; support reads. */
export default async function SortCostsPage() {
  const user = await requirePageUser("/books/sort");
  if (!can(user, "books_view")) redirect("/");
  const [plant, s, waiting] = await Promise.all([kit.branding(user.tenantId), sortList(user), waitingCount(user)]);
  return (
    <div className="space-y-4">
      <Header user={user} plant={plant} />
      <SectionTabs leads={can(user, "leads_view")} books current="books" waiting={waiting} bills={can(user, "ledger_view")} purchases={can(user, "purchases_view")} cash={can(user, "cash_view")} calls={can(user, "calls_view")} />
      <BooksNav current="sort" />
      <SortForm items={s.items} types={s.types} edit={can(user, "books_edit")} />
    </div>
  );
}
