/** For the public demo: a private database in memory for each visitor, filled with sample data. */

import { cookies } from "next/headers";
import { addSample } from "./data.ts";
import { today } from "./dates.ts";
import { connect, type Db } from "./db.ts";

const MAX_VISITORS = 25;
const IDLE = 30 * 60_000;

type Visitor = { db: Promise<Db>; used: number };
const store = globalThis as { demoVisitors?: Map<string, Visitor> };

async function create(): Promise<Db> {
  const db = await connect();
  await addSample(db, today());
  return db;
}

export async function demoDb(): Promise<Db> {
  const visitors: Map<string, Visitor> = (store.demoVisitors ??= new Map());
  const id = (await cookies()).get("demo")?.value ?? "none";
  let visitor = visitors.get(id);
  if (!visitor) {
    visitor = { db: create(), used: 0 };
    visitor.db.catch(() => visitors.delete(id));
  }
  visitor.used = Date.now();
  // Put back at the end, so the first in the map is always the one unused for longest
  visitors.delete(id);
  visitors.set(id, visitor);
  for (const [key, old] of visitors) {
    if (visitors.size <= MAX_VISITORS && Date.now() - old.used < IDLE) break;
    visitors.delete(key);
    old.db.then((db) => db.close()).catch(() => {});
  }
  return visitor.db;
}
