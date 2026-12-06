// The plant's place list (G4 step 2, owner 2026-11-28 / 2026-12-06; mock-up https://claude.ai/artifact/9RfF9VNFJT6m1KMYAvh51G
// screen 3): what the place box suggests while typing, and what it says on Save for a name not on the list. Pure: used
// by the browser's place box and tested on its own. Never refuses a name (G4-b): it only asks once.
import { oneEditApart, placeKey } from "./shop-map";

export type ListPlace = { name: string; count: number };

export type PlaceCheck =
  /** nothing to ask: empty box, or the list isn't started */
  | { kind: "skip" }
  /** on the list (any capital letters): saved with the list's spelling */
  | { kind: "on_list"; name: string }
  /** not on the list: ask "Did you mean …?" (suggestion may be null) / Add as a new place */
  | { kind: "new"; typed: string; suggestion: ListPlace | null };

const most = (xs: ListPlace[]) => xs.reduce<ListPlace | null>((best, x) => (!best || x.count > best.count ? x : best), null);

/** The closest place on the list to a name that isn't on it, or null. Same letters (spaces, brackets and case ignored) →
 * one letter apart → the list's name at the start of the typed one ("Bijepur near police station" → Bijepur). */
export function closestPlace(list: ListPlace[], typed: string): ListPlace | null {
  const k = placeKey(typed);
  if (!k) return null;
  const same = list.filter((p) => placeKey(p.name) === k);
  if (same.length) return most(same);
  const near = list.filter((p) => {
    const pk = placeKey(p.name);
    return pk.length >= 4 && k.length >= 4 && oneEditApart(pk, k);
  });
  if (near.length) return most(near);
  const start = list.filter((p) => {
    const pk = placeKey(p.name);
    return pk.length >= 4 && k.startsWith(pk);
  });
  if (start.length) return start.reduce((best, x) => (placeKey(x.name).length > placeKey(best.name).length ? x : best));
  return null;
}

/** What Save does with the typed place. `list` = the switched-on places; an empty list = the list isn't started yet. */
export function checkPlace(list: ListPlace[], typed: string): PlaceCheck {
  const t = typed.trim();
  if (!t || !list.length) return { kind: "skip" };
  const exact = list.find((p) => p.name.toLowerCase() === t.toLowerCase());
  if (exact) return { kind: "on_list", name: exact.name };
  return { kind: "new", typed: t, suggestion: closestPlace(list, t) };
}

/** Suggestions while typing: names containing what's typed, those starting with it first, then by customers. */
export function suggestPlaces(list: ListPlace[], typed: string, max = 5): ListPlace[] {
  const t = typed.trim().toLowerCase();
  if (!t) return [];
  return list
    .filter((p) => p.name.toLowerCase().includes(t) && p.name.toLowerCase() !== t)
    .sort((a, b) => Number(b.name.toLowerCase().startsWith(t)) - Number(a.name.toLowerCase().startsWith(t)) || b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, max);
}
