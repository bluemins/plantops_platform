// Staff order (migration 0016, owner 2026-12-06): one order of people for the whole plant, set by the owner on Staff →
// Arrange staff. Pure rules, used by the server for every Attendance list and by the Arrange screen.

/** Names compare A-Z without letter case ("bindu" next to "Bindu"), as every list did before the order existed. */
export const byNameAZ = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "en", { sensitivity: "base" });

/**
 * People in the plant's order: those in `order` first, in its order; everyone else (new staff, or no order saved) after
 * them, A-Z. An empty `order` = plain A-Z.
 */
export function inStaffOrder<T extends { userId: string; name: string }>(people: readonly T[], order: readonly string[]): T[] {
  const pos = new Map(order.map((id, i) => [id, i]));
  return [...people].sort((a, b) => {
    const x = pos.get(a.userId);
    const y = pos.get(b.userId);
    if (x !== undefined && y !== undefined) return x - y;
    if (x !== undefined) return -1;
    if (y !== undefined) return 1;
    return byNameAZ(a, b);
  });
}

/** True when `ids` is exactly the A-Z order of `people` (then the saved order is "Usual order", stored as empty). */
export function isAZ(ids: readonly string[], people: readonly { userId: string; name: string }[]): boolean {
  const az = [...people].sort(byNameAZ).map((p) => p.userId);
  return az.length === ids.length && az.every((id, i) => id === ids[i]);
}
