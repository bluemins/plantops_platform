/** "Mon 21 Dec" from an India date. */
export const weekDay = (ymd: string) => new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`)).replace(",", "");
