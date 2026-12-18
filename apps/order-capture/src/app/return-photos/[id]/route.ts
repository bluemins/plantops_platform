import { HttpError, uuidParam } from "@/server/http";
import { readReturnPhoto } from "@/server/returns";
import { currentUser } from "@/server/session";

type Ctx = { params: Promise<{ id: string }> };

/** A damaged-box photo: owner, Order desk, Accounts, PlantOps support (logged). Anyone else: 403 / 404. */
export async function GET(_req: Request, ctx: Ctx) {
  const user = await currentUser();
  if (!user) return new Response("Please log in again", { status: 401 });
  try {
    const f = await readReturnPhoto(user, uuidParam((await ctx.params).id));
    return new Response(new Uint8Array(f.data), {
      headers: {
        "content-type": f.type,
        "content-length": String(f.data.length),
        "x-content-type-options": "nosniff",
        "cache-control": "private, no-store",
        "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
      },
    });
  } catch (err) {
    if (err instanceof HttpError) return new Response(err.message, { status: err.status });
    throw err;
  }
}
