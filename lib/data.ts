import { importKeys, type ImportRow } from "./csv.ts";
import { addMonths, isDay } from "./dates.ts";
import type { Db } from "./db.ts";
import { MAX_AMOUNT } from "./money.ts";
import { SAMPLE_BUDGETS, sampleRows } from "./sample.ts";

export type Kind = "spending" | "income";
export type Category = { id: number; name: string; kind: Kind; budget: number | null; fallback: boolean; total: number };
export type Transaction = { id: number; day: string; description: string; amount: number; categoryId: number; category: string; kind: Kind };
export type NewTransaction = { day: string; description: string; amount: number; categoryId: number };
export type Overview = {
  categories: Category[];
  /** Spending per day, for this month and the one before. */
  daily: { day: string; spent: number }[];
  /** Six months, oldest first. */
  months: { month: string; spending: number; income: number }[];
  hasAny: boolean;
  hasSample: boolean;
};

/** A message meant for the person using the app. */
export class Invalid extends Error {}

const start = (month: string) => `${month}-01`;
// Sums come back from PostgreSQL as text or numbers depending on the driver. float8 is always a number, exact to 90 trillion ringgit.

export async function overview(db: Db, month: string): Promise<Overview> {
  const [from, to] = [start(month), start(addMonths(month, 1))];
  const first = addMonths(month, -5);
  const [categories, daily, months, any] = await Promise.all([
    db.query<Category>(
      `SELECT c.id, c.name, c.kind, c.budget::float8 AS budget, c.fallback, coalesce(sum(t.amount), 0)::float8 AS total
       FROM categories c LEFT JOIN transactions t ON t.category_id = c.id AND t.day >= $1::date AND t.day < $2::date
       GROUP BY c.id ORDER BY c.kind DESC, c.fallback, lower(c.name)`, [from, to]),
    db.query<Overview["daily"][number]>(
      `SELECT t.day::text AS day, sum(t.amount)::float8 AS spent
       FROM transactions t JOIN categories c ON c.id = t.category_id AND c.kind = 'spending'
       WHERE t.day >= $1::date AND t.day < $2::date GROUP BY t.day ORDER BY t.day`, [start(addMonths(month, -1)), to]),
    db.query<Overview["months"][number]>(
      `SELECT to_char(t.day, 'YYYY-MM') AS month,
              coalesce(sum(t.amount) FILTER (WHERE c.kind = 'spending'), 0)::float8 AS spending,
              coalesce(sum(t.amount) FILTER (WHERE c.kind = 'income'), 0)::float8 AS income
       FROM transactions t JOIN categories c ON c.id = t.category_id
       WHERE t.day >= $1::date AND t.day < $2::date GROUP BY 1`, [start(first), to]),
    db.query<{ any: boolean; sample: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM transactions) AS any,
              EXISTS (SELECT 1 FROM transactions WHERE import_key LIKE 'sample:%') AS sample`),
  ]);
  return {
    categories, daily, hasAny: any[0]!.any, hasSample: any[0]!.sample,
    months: Array.from({ length: 6 }, (_, i) => addMonths(first, i)).map(
      (m) => months.find((r) => r.month === m) ?? { month: m, spending: 0, income: 0 }),
  };
}

export function listTransactions(db: Db, month: string, category?: number, words = ""): Promise<Transaction[]> {
  return db.query<Transaction>(
    `SELECT t.id::float8 AS id, t.day::text AS day, t.description, t.amount::float8 AS amount,
            c.id AS "categoryId", c.name AS category, c.kind
     FROM transactions t JOIN categories c ON c.id = t.category_id
     WHERE t.day >= $1::date AND t.day < $2::date AND ($3::int IS NULL OR c.id = $3::int)
       AND strpos(lower(t.description), lower($4::text)) > 0
     ORDER BY t.day DESC, t.id DESC`,
    [start(month), start(addMonths(month, 1)), category ?? null, words]);
}

function check(t: { day: string; description: string; amount: number }) {
  if (!isDay(t.day)) throw new Invalid("Choose a date.");
  if (typeof t.description !== "string" || !t.description.trim()) throw new Invalid("Add a description.");
  if (t.description.length > 200) throw new Invalid("Keep the description under 200 characters.");
  if (!Number.isSafeInteger(t.amount) || !t.amount || Math.abs(t.amount) > MAX_AMOUNT) throw new Invalid("Enter an amount, like 12.50.");
}

/** Turns the database's own checks into messages. */
async function explain<T>(work: Promise<T>, messages: Record<string, string>): Promise<T> {
  try {
    return await work;
  } catch (e) {
    const message = messages[(e as { code?: string }).code ?? ""];
    throw message ? new Invalid(message) : e;
  }
}

export async function saveTransaction(db: Db, id: number | null, t: NewTransaction) {
  check(t);
  if (!Number.isInteger(t.categoryId)) throw new Invalid("Choose a category.");
  const values = [t.day, t.description.trim(), t.amount, t.categoryId];
  const saved = await explain(
    id === null
      ? db.query("INSERT INTO transactions (day, description, amount, category_id) VALUES ($1::date, $2, $3, $4) RETURNING id", values)
      : db.query("UPDATE transactions SET day = $1::date, description = $2, amount = $3, category_id = $4 WHERE id = $5 RETURNING id", [...values, id]),
    { "23503": "That category was deleted. Choose another." });
  if (!saved.length) throw new Invalid("This transaction was already deleted.");
}

export const deleteTransaction = (db: Db, id: number) => db.query("DELETE FROM transactions WHERE id = $1", [id]);

export async function saveCategory(db: Db, id: number | null, c: { name: string; kind: Kind; budget: number | null }) {
  const name = c.name.trim();
  if (!name || name.length > 40) throw new Invalid("Give the category a name of up to 40 characters.");
  if (c.kind !== "spending" && c.kind !== "income") throw new Invalid("Choose spending or income.");
  if (c.budget !== null && !(Number.isSafeInteger(c.budget) && c.budget > 0)) throw new Invalid("Enter a budget above zero, or leave it empty.");
  // The kind never changes later, because that would turn past spending into income
  await explain(
    id === null
      ? db.query("INSERT INTO categories (name, kind, budget) VALUES ($1, $2, $3)", [name, c.kind, c.budget])
      : db.query("UPDATE categories SET name = $1, budget = $2 WHERE id = $3", [name, c.budget, id]),
    { "23505": `There is already a category called ${name}.` });
}

/** Its transactions move to "Other". One statement, so it happens completely or not at all. */
export const deleteCategory = (db: Db, id: number) =>
  db.query(
    `WITH gone AS (SELECT id, kind FROM categories WHERE id = $1 AND NOT fallback),
          moved AS (UPDATE transactions t SET category_id = o.id FROM gone g JOIN categories o ON o.kind = g.kind AND o.fallback
                    WHERE t.category_id = g.id)
     DELETE FROM categories WHERE id IN (SELECT id FROM gone)`, [id]);

/** Adds the rows that aren't here yet. Each takes the category last used for the same shop, or "Other". */
export async function importRows(db: Db, rows: ImportRow[]): Promise<number> {
  if (!Array.isArray(rows) || !rows.length) throw new Invalid("There is nothing to import.");
  if (rows.length > 5000) throw new Invalid("Import up to 5,000 transactions at a time.");
  rows.forEach(check);
  const keys = importKeys(rows);
  const added = await db.query(
    `INSERT INTO transactions (day, description, amount, category_id, import_key)
     SELECT r.day, r.description, abs(r.amount), coalesce(past.category_id, other.id), r.key
     FROM jsonb_to_recordset($1::jsonb) AS r (day date, description text, amount bigint, key text, place int)
     JOIN categories other ON other.fallback AND other.kind = CASE WHEN r.amount < 0 THEN 'spending' ELSE 'income' END
     LEFT JOIN LATERAL (
       SELECT t.category_id FROM transactions t JOIN categories c ON c.id = t.category_id AND c.kind = other.kind
       WHERE t.merchant <> '' AND t.merchant = btrim(regexp_replace(lower(r.description), '[[:digit:][:space:][:punct:]]+', ' ', 'g'))
       ORDER BY t.id DESC LIMIT 1) past ON true
     ORDER BY r.place
     ON CONFLICT (import_key) DO NOTHING RETURNING id`,
    [JSON.stringify(rows.map((r, place) => ({ day: r.day, description: r.description.trim(), amount: r.amount, key: keys[place], place })))]);
  return added.length;
}

export async function addSample(db: Db, day: string) {
  await db.query(
    `INSERT INTO transactions (day, description, amount, category_id, import_key)
     SELECT r.day, r.description, r.amount, coalesce(c.id, other.id), 'sample:' || r.place
     FROM jsonb_to_recordset($1::jsonb) AS r (day date, description text, amount bigint, category text, kind text, place int)
     JOIN categories other ON other.fallback AND other.kind = r.kind
     LEFT JOIN categories c ON c.kind = r.kind AND c.name = r.category
     WHERE NOT EXISTS (SELECT 1 FROM transactions) ORDER BY r.place`,
    [JSON.stringify(sampleRows(day))]);
  await db.query(
    `UPDATE categories c SET budget = b.value::bigint FROM jsonb_each_text($1::jsonb) b
     WHERE c.name = b.key AND c.kind = 'spending' AND c.budget IS NULL`, [JSON.stringify(SAMPLE_BUDGETS)]);
}

/** Budgets go too, unless they were changed. */
export async function removeSample(db: Db) {
  await db.query("DELETE FROM transactions WHERE import_key LIKE 'sample:%'");
  await db.query(
    `UPDATE categories c SET budget = NULL FROM jsonb_each_text($1::jsonb) b
     WHERE c.name = b.key AND c.kind = 'spending' AND c.budget = b.value::bigint`, [JSON.stringify(SAMPLE_BUDGETS)]);
}
