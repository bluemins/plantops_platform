import { HttpError } from "@/server/http";
import { gstr1File } from "@/server/gstr1";
import { currentUser } from "@/server/session";

/** Owner, Accounts, support: one month's GSTR-1 for the CA, ?m=2026-12&kind=xlsx|json (a plain link, so the browser saves it). */
export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return new Response("Please log in again", { status: 401 });
  const url = new URL(req.url);
  const kind = url.searchParams.get("kind") === "json" ? "json" : "xlsx";
  try {
    const f = await gstr1File(user, url.searchParams.get("m"), kind);
    return new Response(new Uint8Array(f.body), {
      headers: {
        "content-type": f.type,
        "content-disposition": `attachment; filename="${f.name}"`,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (err) {
    if (err instanceof HttpError) return new Response(err.message, { status: err.status, headers: { "content-type": "text/plain; charset=utf-8" } });
    throw err;
  }
}
