/** Days are "2026-12-25" and months "2026-12". Plain text has no time zone, so a day can never shift. */

const two = (n: number) => String(n).padStart(2, "0");

export function today(now = new Date()): string {
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

export const isMonth = (text: unknown): text is string => typeof text === "string" && /^20\d\d-(0[1-9]|1[0-2])$/.test(text);

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const at = y * 12 + (m - 1) + n;
  return `${Math.floor(at / 12)}-${two((at % 12) + 1)}`;
}

export function daysIn(month: string): number {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** A real day between 2000 and 2099, or null. */
export function makeDay(y: number, m: number, d: number): string | null {
  if (y < 2000 || y > 2099 || m < 1 || m > 12 || d < 1) return null;
  const month = `${y}-${two(m)}`;
  return d <= daysIn(month) ? `${month}-${two(d)}` : null;
}

export function isDay(text: unknown): text is string {
  const found = typeof text === "string" && /^(\d{4})-(\d\d)-(\d\d)$/.exec(text);
  return !!found && makeDay(+found[1]!, +found[2]!, +found[3]!) !== null;
}

const say = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`)).replace("Sept ", "Sep ").replace(/Sept$/, "Sep");

export const monthName = (month: string) => say(`${month}-01`, { month: "long", year: "numeric" });
export const shortMonth = (month: string) => say(`${month}-01`, { month: "short" });
export const dayName = (day: string) => say(day, { day: "numeric", month: "short" });
