"use server";

import { revalidatePath } from "next/cache";
import type { ImportRow } from "../lib/csv.ts";
import * as data from "../lib/data.ts";
import { today } from "../lib/dates.ts";
import { getDb, type Db } from "../lib/db.ts";
import { parseMoney } from "../lib/money.ts";

export type Result = { problem?: string; added?: number };

async function run(work: (db: Db) => Promise<unknown>): Promise<Result> {
  try {
    const added = await work(await getDb());
    revalidatePath("/", "layout");
    return typeof added === "number" ? { added } : {};
  } catch (e) {
    if (e instanceof data.Invalid) return { problem: e.message };
    console.error(e);
    return { problem: "That couldn’t be saved. Please try again." };
  }
}

const text = (form: FormData, name: string) => String(form.get(name) ?? "");
const id = (form: FormData) => (form.get("id") ? Number(form.get("id")) : null);

export async function saveTransaction(form: FormData) {
  return run((db) =>
    data.saveTransaction(db, id(form), {
      day: text(form, "day"),
      description: text(form, "description"),
      amount: parseMoney(text(form, "amount")) ?? NaN,
      categoryId: Number(text(form, "category") || NaN),
    }));
}

export async function deleteTransaction(key: number) {
  return run(async (db) => void (await data.deleteTransaction(db, Number(key))));
}

export async function saveCategory(form: FormData) {
  const budget = text(form, "budget").trim();
  return run((db) =>
    data.saveCategory(db, id(form), {
      name: text(form, "name"),
      kind: text(form, "kind") as data.Kind,
      budget: budget ? (parseMoney(budget) ?? NaN) : null,
    }));
}

export async function deleteCategory(key: number) {
  return run(async (db) => void (await data.deleteCategory(db, Number(key))));
}

export async function importRows(rows: ImportRow[]) {
  return run((db) => data.importRows(db, rows));
}

export async function addSample() {
  return run((db) => data.addSample(db, today()));
}

export async function removeSample() {
  return run((db) => data.removeSample(db));
}
