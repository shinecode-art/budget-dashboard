/** Reads the CSV files banks export. Every bank lays them out differently, so the layout is guessed, then shown for checking. */

import { makeDay } from "./dates.ts";
import { parseMoney } from "./money.ts";

export type DateOrder = "dmy" | "mdy";
/** Column positions, or -1 for none. Either `amount` is used, or `out` and `in`. */
export type Layout = {
  header: number; date: number; description: number; amount: number; out: number; in: number;
  order: DateOrder;
  /** Card statements often show spending as a positive number. */
  flip: boolean;
};
/** Money out is negative. */
export type ImportRow = { day: string; description: string; amount: number };

export function parseCsv(text: string): string[][] {
  const start = text.replace(/^\uFEFF/, "");
  const sample = start.slice(0, 5000).replace(/"[^"]*"/g, "");
  const mark = [",", ";", "\t", "|"].map((c) => [sample.split(c).length, c] as const).sort((a, b) => b[0] - a[0])[0]![1];

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const endRow = () => {
    row.push(cell.trim());
    if (row.some(Boolean)) rows.push(row);
    row = [];
    cell = "";
  };
  for (let i = 0; i < start.length; i++) {
    const c = start[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (start[i + 1] === '"') cell += start[++i];
      else quoted = false;
    } else if (c === '"' && !cell.trim()) [quoted, cell] = [true, ""];
    else if (c === mark) {
      row.push(cell.trim());
      cell = "";
    } else if (c === "\n") endRow();
    else if (c !== "\r") cell += c;
  }
  endRow();
  return rows;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MALAY: Record<string, number> = { mac: 3, mei: 5, ogo: 8, ogos: 8, okt: 10, dis: 12, julai: 7 };

export function parseDate(text: string, order: DateOrder): string | null {
  const t = text.trim();
  const year = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));
  let f = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/.exec(t) ?? /^(\d{4})(\d\d)(\d\d)$/.exec(t);
  if (f) return makeDay(+f[1]!, +f[2]!, +f[3]!);
  f = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d\d)(?:[ ,].*)?$/.exec(t);
  if (f) return order === "dmy" ? makeDay(year(f[3]!), +f[2]!, +f[1]!) : makeDay(year(f[3]!), +f[1]!, +f[2]!);
  f = /^(\d{1,2})[-/ ]([a-z]{3,9})\.?[-/ ,]+(\d{4}|\d\d)(?:[ ,].*)?$/i.exec(t);
  if (f) {
    const name = f[2]!.toLowerCase();
    return makeDay(year(f[3]!), MALAY[name] ?? MONTHS.indexOf(name.slice(0, 3)) + 1, +f[1]!);
  }
  return null;
}

const NAMES = {
  date: /\b(date|tarikh)\b/i,
  description: /descri|detail|narrat|particular|merchant|payee|reference|keterangan|butiran/i,
  out: /debit|withdraw|money out|paid out|keluar/i,
  in: /credit(?! card)|deposit|money in|paid in|masuk/i,
  amount: /amount|amaun|jumlah|value/i,
};

/** Finds the heading row, since banks often put account details above it. */
export function guessLayout(rows: string[][]): Layout {
  const find = (row: string[], name: RegExp, skip: number[] = []) => row.findIndex((c, i) => name.test(c) && !skip.includes(i));
  const header = rows.slice(0, 40).findIndex((r) => {
    const date = find(r, NAMES.date);
    return date >= 0 && [NAMES.amount, NAMES.out, NAMES.in].some((n) => find(r, n, [date]) >= 0);
  });
  const names = rows[header] ?? [];
  const date = find(names, NAMES.date);
  let [out, into] = [find(names, NAMES.out, [date]), find(names, NAMES.in, [date])];
  // "Debit/Credit" in one heading is a single signed column, or a marker. It isn't a pair of columns.
  if (out === into || out < 0 || into < 0) [out, into] = [-1, -1];
  // "Value Date" is a date, although "Value" alone is an amount
  const amount = out >= 0 ? -1 : names.findIndex((c) => NAMES.amount.test(c) && !NAMES.date.test(c));
  const layout: Layout = {
    header, date, description: find(names, NAMES.description, [date, out, into, amount]),
    amount, out, in: into, order: "dmy", flip: false,
  };
  // Month first only if the dates can't be read the usual way round
  const dates = rows.slice(header + 1).map((r) => r[date] ?? "").filter(Boolean);
  const readable = (order: DateOrder) => dates.filter((d) => parseDate(d, order)).length;
  if (readable("mdy") > readable("dmy")) layout.order = "mdy";
  return layout;
}

export function readRows(rows: string[][], layout: Layout): { rows: ImportRow[]; skipped: string[][] } {
  const good: ImportRow[] = [];
  const skipped: string[][] = [];
  for (const row of rows.slice(layout.header + 1)) {
    const cell = (i: number) => (i >= 0 ? (row[i] ?? "") : "");
    const day = parseDate(cell(layout.date), layout.order);
    let amount: number | null;
    if (layout.out >= 0 || layout.in >= 0) {
      const [out, into] = [parseMoney(cell(layout.out)), parseMoney(cell(layout.in))];
      amount = out || into ? Math.abs(into ?? 0) - Math.abs(out ?? 0) : null;
    } else {
      amount = parseMoney(cell(layout.amount));
      if (amount && layout.flip) amount = -amount;
    }
    if (day && amount) good.push({ day, amount, description: cell(layout.description).replace(/\s+/g, " ").slice(0, 200) || "No description" });
    else skipped.push(row);
  }
  return { rows: good, skipped };
}

/** The same key for the same line in a later export, so nothing is added twice.
 *  The number at the end tells apart two equal purchases on one day. */
export function importKeys(rows: ImportRow[]): string[] {
  const seen = new Map<string, number>();
  return rows.map((r) => {
    const key = `${r.day}|${r.amount}|${r.description.toLowerCase()}`;
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    return `${key}|${n}`;
  });
}
