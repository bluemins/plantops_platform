// Owners stay logged in for 7 days, restarted by every use; staff keep the 12-hour shift (owner, 2026-12-05).
import { beforeAll, describe, expect, it } from "vitest";
import * as meRoute from "@/app/api/auth/me/route";
import * as logoutRoute from "@/app/api/auth/logout/route";
import { asOwner, call, cookieFrom, login, makePlant, makeStaff, type Handler } from "./helpers";

let plant: Awaited<ReturnType<typeof makePlant>>;
beforeAll(async () => {
  plant = await makePlant();
});

const HOUR = 3_600_000;
async function hoursLeft(userId: string) {
  const { rows } = await asOwner<{ expires_at: Date }>(
    "select expires_at from platform.sessions where user_id = $1 and revoked_at is null order by expires_at desc limit 1",
    [userId],
  );
  return (rows[0]!.expires_at.getTime() - Date.now()) / HOUR;
}
const maxAge = (setCookie: string | null) => Number(/Max-Age=(\d+)/.exec(setCookie ?? "")?.[1]);

describe("how long a login lasts", () => {
  it("owner: 7 days, cookie kept by the browser", async () => {
    const res = await login(plant.code, "owner", plant.adminPassword);
    expect(res.status).toBe(200);
    expect(await hoursLeft(plant.adminUserId)).toBeGreaterThan(7 * 24 - 1);
    expect(maxAge(res.setCookie)).toBeGreaterThan(7 * 86_400);
  });

  it("staff: still 12 hours", async () => {
    const staff = await makeStaff(plant, "shiftie", ["store_keeper"]);
    const res = await login(plant.code, "shiftie", staff.pin);
    expect(maxAge(res.setCookie)).toBe(12 * 3600);
    expect(await hoursLeft(staff.userId)).toBeLessThanOrEqual(12);
  });

  it("owner: using the app restarts the 7 days; staff sessions never slide", async () => {
    const owner = await login(plant.code, "owner", plant.adminPassword);
    const ownerCookie = cookieFrom(owner.setCookie);
    await asOwner("update platform.sessions set expires_at = now() + interval '2 hours' where user_id = $1 and revoked_at is null", [plant.adminUserId]);
    expect((await call(meRoute.GET as Handler, { cookie: ownerCookie })).status).toBe(200);
    expect(await hoursLeft(plant.adminUserId)).toBeGreaterThan(7 * 24 - 1);

    const staff = await makeStaff(plant, "noslide", ["store_keeper"]);
    await asOwner("update platform.sessions set expires_at = now() + interval '2 hours' where user_id = $1 and revoked_at is null", [staff.userId]);
    expect((await call(meRoute.GET as Handler, { cookie: staff.cookie })).status).toBe(200);
    expect(await hoursLeft(staff.userId)).toBeLessThan(3);
  });

  it("owner: an ended or logged-out session is not brought back", async () => {
    const res = await login(plant.code, "owner", plant.adminPassword);
    const cookie = cookieFrom(res.setCookie);
    await call(logoutRoute.POST as Handler, { cookie, body: {} });
    expect((await call(meRoute.GET as Handler, { cookie })).status).toBe(401);

    const again = cookieFrom((await login(plant.code, "owner", plant.adminPassword)).setCookie);
    await asOwner("update platform.sessions set expires_at = now() - interval '1 minute' where user_id = $1 and revoked_at is null", [plant.adminUserId]);
    expect((await call(meRoute.GET as Handler, { cookie: again })).status).toBe(401);
  });
});
