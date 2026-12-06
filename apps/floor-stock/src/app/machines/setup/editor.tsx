"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Card, ErrorText } from "@plantops/ui";
import { api } from "@/lib/api";

type Item = { id: string; name: string; remind_days: number | null; status: "active" | "off" };

const days = (v: string) => (v.trim() === "" ? null : Number(v));
const input = "min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base";

export function MachineListEditor({ items, starter, canEdit }: { items: Item[]; starter: string[]; canEdit: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [every, setEvery] = useState("");

  async function run(path: string, method: string, body: unknown) {
    setBusy(true);
    setError(undefined);
    const r = await api(path, { method, body });
    setBusy(false);
    if (!r.ok) {
      setError(r.error);
      return false;
    }
    router.refresh();
    return true;
  }

  async function move(k: number, by: number) {
    const ids = items.map((i) => i.id);
    const [x] = ids.splice(k, 1);
    ids.splice(k + by, 0, x!);
    await run("/api/machines/items/order", "POST", { ids });
  }

  if (!items.length) {
    return (
      <Card className="space-y-3">
        <p className="font-semibold">The list is empty</p>
        {canEdit ? (
          <>
            <p className="text-slate-600">Start with this list (you can rename, switch off or add to it afterwards):</p>
            <ul className="list-disc pl-6 text-slate-700">
              {starter.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
            <ErrorText>{error}</ErrorText>
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy} onClick={() => run("/api/machines/items", "POST", { starter: true })}>
                Use this list
              </Button>
            </div>
            <AddRow name={name} every={every} setName={setName} setEvery={setEvery} busy={busy} onAdd={async () => (await run("/api/machines/items", "POST", { name, remind_days: days(every) })) && (setName(""), setEvery(""))} />
          </>
        ) : (
          <p className="text-slate-600">The plant owner sets up this list.</p>
        )}
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card className="p-0">
        <ul>
          {items.map((i, k) => (
            <Row key={`${i.id}:${i.name}:${i.remind_days}:${i.status}`} item={i} first={k === 0} last={k === items.length - 1} canEdit={canEdit} busy={busy} onSave={(patch) => run(`/api/machines/items/${i.id}`, "PATCH", patch)} onMove={(by) => move(k, by)} />
          ))}
        </ul>
      </Card>
      <ErrorText>{error}</ErrorText>
      {canEdit && (
        <Card>
          <AddRow name={name} every={every} setName={setName} setEvery={setEvery} busy={busy} onAdd={async () => (await run("/api/machines/items", "POST", { name, remind_days: days(every) })) && (setName(""), setEvery(""))} />
        </Card>
      )}
    </div>
  );
}

function Row({ item, first, last, canEdit, busy, onSave, onMove }: { item: Item; first: boolean; last: boolean; canEdit: boolean; busy: boolean; onSave: (p: Record<string, unknown>) => Promise<boolean>; onMove: (by: number) => void }) {
  const [name, setName] = useState(item.name);
  const [every, setEvery] = useState(item.remind_days === null ? "" : String(item.remind_days));
  const off = item.status === "off";
  const changed = name.trim() !== item.name || days(every) !== item.remind_days;
  if (!canEdit) {
    return (
      <li className="flex items-center justify-between gap-3 border-t border-slate-100 px-5 py-3 first:border-t-0">
        <span className={off ? "text-slate-400 line-through" : "font-semibold"}>{item.name}</span>
        <span className="text-sm text-slate-500">{item.remind_days ? `every ${item.remind_days} days` : "no reminder"}</span>
      </li>
    );
  }
  return (
    <li className={`space-y-2 border-t border-slate-100 px-5 py-4 first:border-t-0 ${off ? "bg-slate-50" : ""}`}>
      <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
        <label className="block">
          <span className="mb-1 block text-xs text-slate-500">Item</span>
          <input aria-label="Item name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className={input} />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs text-slate-500">Change every (days)</span>
          <input aria-label="Change every (days)" inputMode="numeric" value={every} onChange={(e) => setEvery(e.target.value.replace(/\D/g, ""))} placeholder="—" className={input} />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        {changed && (
          <Button disabled={busy || !name.trim()} onClick={() => onSave({ name: name.trim(), remind_days: days(every) })}>
            Save
          </Button>
        )}
        <Button variant="secondary" disabled={busy || first} aria-label={`Move ${item.name} up`} onClick={() => onMove(-1)}>
          ↑
        </Button>
        <Button variant="secondary" disabled={busy || last} aria-label={`Move ${item.name} down`} onClick={() => onMove(1)}>
          ↓
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => onSave({ status: off ? "active" : "off" })}>
          {off ? "Switch on" : "Switch off"}
        </Button>
      </div>
      {off && <p className="text-sm text-slate-500">Switched off: not on the home card; its history is kept.</p>}
    </li>
  );
}

function AddRow({ name, every, setName, setEvery, busy, onAdd }: { name: string; every: string; setName: (v: string) => void; setEvery: (v: string) => void; busy: boolean; onAdd: () => void }) {
  return (
    <div className="space-y-2">
      <p className="font-semibold">+ Add item</p>
      <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
        <input aria-label="New item name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="e.g. Inkjet ink" className={input} />
        <input aria-label="Change every (days) for the new item" inputMode="numeric" value={every} onChange={(e) => setEvery(e.target.value.replace(/\D/g, ""))} placeholder="days" className={input} />
      </div>
      <Button variant="secondary" disabled={busy || !name.trim()} onClick={onAdd}>
        Add
      </Button>
    </div>
  );
}
