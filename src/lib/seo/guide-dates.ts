/**
 * "2026-09-01" → "1 Eylül 2026". A calendar date, not an instant: it is read
 * as UTC midnight and printed in UTC, so no zone can move it a day.
 */
export function guideDayLabel(
  iso: string,
  { weekday = false }: { weekday?: boolean } = {},
): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  return new Intl.DateTimeFormat("tr-TR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    ...(weekday ? { weekday: "long" as const } : {}),
    timeZone: "UTC",
  }).format(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])));
}
