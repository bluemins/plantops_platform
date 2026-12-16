"use client";

import { useState } from "react";
import { ErrorText } from "@plantops/ui";
import { api } from "@/lib/api";
import type { PublicListItem } from "@/server/public";
import { useTranslation } from "../language-provider";

const STATUS = { valid: ["publicStatusValid", "bg-emerald-50 text-emerald-800"], renewal: ["publicStatusRenewal", "bg-amber-50 text-amber-900"], current: ["publicStatusCurrent", "bg-sky-50 text-sky-900"] } as const;
const KIND = { licence: "kindLicence", report: "kindReport", certificate: "kindCertificate" } as const;

/** The ticked documents in page order, with ↑ / ↓ for the owner (saved at once). */
export function PublicOrder({ items, readOnly }: { items: PublicListItem[]; readOnly: boolean }) {
  const { t } = useTranslation();
  const [list, setList] = useState(items);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function move(i: number, by: -1 | 1) {
    const next = [...list];
    const [it] = next.splice(i, 1);
    next.splice(i + by, 0, it!);
    setBusy(true);
    setError(undefined);
    const r = await api<PublicListItem[]>("/api/public-website", { body: { document_ids: next.map((x) => x.document_id) } });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setList(r.data);
  }

  return (
    <div className="space-y-2">
      <ErrorText>{error}</ErrorText>
      {list.map((x, i) => {
        const [label, tone] = STATUS[x.status];
        return (
          <div key={x.document_id} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <span className="w-6 text-center font-bold text-slate-400">{i + 1}</span>
            <a href={`/documents/${x.document_id}`} className="min-w-0 flex-1">
              <span className="block font-semibold">{x.listing.public_name}</span>
              <span className="block text-sm text-slate-500">
                {t(KIND[x.listing.kind])} · {x.document_name} · {t("publicOpened", { count: x.views_this_month })}
              </span>
            </a>
            <span className={`rounded-full px-3 py-0.5 text-sm font-semibold ${tone}`}>{t(label)}</span>
            {!readOnly && (
              <span className="flex flex-col gap-1">
                <button type="button" aria-label={t("moveUp")} disabled={busy || i === 0} onClick={() => move(i, -1)} className="h-9 w-11 rounded-lg border border-slate-300 bg-white font-bold disabled:opacity-30">
                  ↑
                </button>
                <button type="button" aria-label={t("moveDown")} disabled={busy || i === list.length - 1} onClick={() => move(i, 1)} className="h-9 w-11 rounded-lg border border-slate-300 bg-white font-bold disabled:opacity-30">
                  ↓
                </button>
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
