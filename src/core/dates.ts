export function localDate(
  now = new Date(),
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const v = (key: string) => parts.find((p) => p.type === key)!.value;
  return `${v("year")}-${v("month")}-${v("day")}`;
}
export function validDate(date: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) &&
    new Date(date + "T12:00:00Z").toISOString().slice(0, 10) === date
  );
}
export function addDays(date: string, n: number): string {
  if (!validDate(date)) throw Error("无效日期");
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function assertPast(date: string, today: string) {
  if (!validDate(date) || date > today) throw Error("日期无效或位于未来");
}
