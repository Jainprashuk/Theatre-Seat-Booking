// All show times are displayed in India Standard Time, whatever the viewer's
// own time zone, because that is where the theatres are.
const TZ = "Asia/Kolkata";

const timeFmt = new Intl.DateTimeFormat("en-IN", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true });
const dayFmt = new Intl.DateTimeFormat("en-IN", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" });
const longFmt = new Intl.DateTimeFormat("en-IN", {
  timeZone: TZ,
  weekday: "long",
  day: "numeric",
  month: "long",
});
const keyFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });

/** "6:30 PM" */
export const formatTime = (iso: string) => timeFmt.format(new Date(iso)).toUpperCase();

/** "Wed, 9 Dec" */
export const formatDay = (iso: string) => dayFmt.format(new Date(iso));

/** "Wednesday, 9 December" */
export const formatLongDay = (iso: string) => longFmt.format(new Date(iso));

/** "2026-12-09": the IST calendar date, used to group shows by day. */
export const dateKey = (iso: string) => keyFmt.format(new Date(iso));

/** "2h 15m" */
export function formatDuration(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h}h${m ? ` ${m}m` : ""}` : `${m}m`;
}

/** Today / Tomorrow / "Fri, 11 Dec" for a date strip chip. */
export function relativeDay(iso: string) {
  const key = dateKey(iso);
  const today = dateKey(new Date().toISOString());
  const tomorrow = dateKey(new Date(Date.now() + 86_400_000).toISOString());
  if (key === today) return "Today";
  if (key === tomorrow) return "Tomorrow";
  return formatDay(iso);
}
