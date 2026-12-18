// The delivery day a shop asked for in Bluemins Connect (0.7, migration 0038), in words for staff screens, the CSV,
// the WhatsApp copy and the new-order alert: "Fri 19 Dec, morning".
export type WantedHalf = "morning" | "afternoon" | "any";

const HALF: Record<WantedHalf, string> = { morning: "morning", afternoon: "afternoon", any: "any time" };

/** "Fri 19 Dec" for a YYYY-MM-DD date (a calendar day, no time zone shift). */
export function dayText(ymd: string) {
  const [y, m, d] = ymd.split("-").map(Number) as [number, number, number];
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(new Date(Date.UTC(y, m - 1, d))).replace(",", "");
}

export function wantedText(date: string | null | undefined, half: WantedHalf | null | undefined) {
  if (!date || !half) return null;
  return `${dayText(date)}, ${HALF[half]}`;
}
