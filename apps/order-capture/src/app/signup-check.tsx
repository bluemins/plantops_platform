"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ErrorText, TextField } from "@plantops/ui";
import { api } from "@/lib/api";

/**
 * Bluemins Connect 0.9: a shop that signed up in the app. Staff call it first; "Accepted after call" lets its orders
 * be delivered, "Not a real shop" switches it off (app logged out, pending orders cancelled with the reason).
 */
export function SignupCheck({ customerId, canCheck, appName }: { customerId: string; canCheck: boolean; appName: string }) {
  const router = useRouter();
  const [rejecting, setRejecting] = useState(false);
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function send(body: Record<string, unknown>) {
    setBusy(true);
    setError(undefined);
    const r = await api(`/api/customers/${customerId}/signup-check`, { body }).catch(() => null);
    setBusy(false);
    if (!r) return setError("Not saved: no connection. Check the internet and try again.");
    if (!r.ok) {
      setError(r.error);
      if (r.status === 409) router.refresh();
      return;
    }
    router.refresh();
  }
  return (
    <section aria-label="New shop" className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
      <p className="font-semibold">New shop from {appName}: call before delivery</p>
      <p className="text-sm">
        This number wasn&apos;t a customer. It signed up in the app by itself. Call them to check it is a real shop and where to deliver. Its orders can&apos;t be
        marked delivered until then.
      </p>
      {canCheck &&
        (rejecting ? (
          <div className="space-y-2">
            <TextField label="Why? (e.g. wrong number, not a shop)" value={why} maxLength={200} onChange={(e) => setWhy(e.target.value)} />
            <div className="flex flex-wrap gap-2">
              <Button variant="danger" disabled={busy || why.trim().length < 3} onClick={() => send({ kind: "rejected", reason: why })}>
                Not a real shop: switch off
              </Button>
              <Button variant="secondary" disabled={busy} onClick={() => setRejecting(false)}>
                Back
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => send({ kind: "accepted" })}>
              Accepted after call
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => setRejecting(true)}>
              Not a real shop
            </Button>
          </div>
        ))}
      <ErrorText>{error}</ErrorText>
    </section>
  );
}
