/** Money is kept in whole sen, because decimals such as 0.1 + 0.2 don't add up exactly in JavaScript. */

export const MAX_AMOUNT = 100_000_000_00;

/** "RM 1,234.50" → 123450. Also reads bank styles for minus: "-5", "5-" and "(5)". Null if it isn't money. */
export function parseMoney(text: string): number | null {
  let t = text.replace(/RM|MYR|\s/gi, "").replace("−", "-");
  let sign = 1;
  const wrapped = /^\((.+)\)$/.exec(t);
  if (wrapped) [sign, t] = [-1, wrapped[1]!];
  else if (/^-|-$/.test(t)) [sign, t] = [-1, t.replace(/^-|-$/, "")];
  else t = t.replace(/^\+|\+$/, "");
  const found = /^(\d+|\d{1,3}(?:,\d{3})+)?(?:\.(\d{1,2}))?$/.exec(t);
  if (!found || (!found[1] && !found[2])) return null;
  const sen = Number((found[1] ?? "0").replaceAll(",", "")) * 100 + Number((found[2] ?? "").padEnd(2, "0"));
  return sen > MAX_AMOUNT ? null : sen && sign * sen;
}

const full = new Intl.NumberFormat("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat("en-MY", { notation: "compact", maximumFractionDigits: 1 });
const minus = (sen: number) => (sen < 0 ? "−" : "");

export const formatMoney = (sen: number) => `${minus(sen)}RM ${full.format(Math.abs(sen) / 100)}`;
export const shortMoney = (sen: number) => `${minus(sen)}RM ${compact.format(Math.abs(sen) / 100)}`;
/** For a form field: 123450 → "1234.50" */
export const plainMoney = (sen: number) => (sen / 100).toFixed(2);
