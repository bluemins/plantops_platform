import { Card } from "@plantops/ui";
import { env } from "@/server/env";
import { kit } from "@/server/kit";
import { publicList } from "@/server/public";
import { requirePageUser } from "@/server/session";
import { translate } from "@/lib/i18n";
import { getLocale } from "@/server/locale";
import { Header } from "../header";
import { PublicOrder } from "./order";

/** Documents → Public website: what the plant's website shows, in page order (owner; support read-only). */
export default async function PublicWebsitePage() {
  const user = await requirePageUser("/public-website");
  const locale = await getLocale();
  const t = (key: Parameters<typeof translate>[1], values?: Record<string, string | number>) => translate(locale, key, values);
  const plant = await kit.branding(user.tenantId);
  if (!user.isOwner && !user.isSupport) {
    return (
      <div className="mx-auto max-w-3xl space-y-5">
        <Header user={user} plant={plant} locale={locale} />
        <Card>Only the plant owner can see this page.</Card>
      </div>
    );
  }
  const items = await publicList(user);
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Header user={user} plant={plant} locale={locale} />
      <a href="/" className="text-sm font-semibold text-(--brand)">
        {t("allDocuments")}
      </a>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">🌐 {t("publicWebsite")}</h1>
        {env.publicSitePage && items.length > 0 && (
          <a href={env.publicSitePage} target="_blank" rel="noopener" className="font-semibold text-(--brand) underline">
            {t("publicOpen")} ↗
          </a>
        )}
      </div>
      {items.length === 0 ? <Card>{t("publicNone")}</Card> : <PublicOrder items={items} readOnly={!user.isOwner || user.isSupport} />}
    </div>
  );
}
