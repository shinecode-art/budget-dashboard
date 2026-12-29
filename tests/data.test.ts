/** Runs everything twice: on the PostgreSQL inside Node, and over a network connection as with a real server. */

import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import * as data from "../lib/data.ts";
import { connect, type Db } from "../lib/db.ts";

for (const way of ["inside Node", "over the network"]) {
  describe(way, () => {
    let db: Db;
    let stop = async () => {};
    let ids: Record<string, number>;

    before(async () => {
      if (way === "inside Node") db = await connect();
      else {
        const lite = await PGlite.create();
        const server = new PGLiteSocketServer({ db: lite, port: 54329, host: "127.0.0.1", maxConnections: 10 });
        await server.start();
        db = await connect("postgres://postgres:postgres@127.0.0.1:54329/postgres?sslmode=disable");
        stop = async () => {
          await server.stop();
          await lite.close();
        };
      }
    });
    after(async () => {
      await db.close();
      await stop();
    });
    beforeEach(async () => {
      await db.exec("DELETE FROM transactions; UPDATE categories SET budget = NULL");
      ids = Object.fromEntries((await data.overview(db, "2026-12")).categories.map((c) => [c.name, c.id]));
    });

    const add = (day: string, amount: number, category = "Food", description = "Lunch") =>
      data.saveTransaction(db, null, { day, description, amount, categoryId: ids[category]! });
    const list = (month = "2026-12", category?: number, words?: string) => data.listTransactions(db, month, category, words);
    const total = async (name: string, month = "2026-12") => (await data.overview(db, month)).categories.find((c) => c.name === name)!.total;

    test("totals cover exactly one month, and refunds reduce them", async () => {
      await add("2026-11-30", 100);
      await add("2026-12-01", 1000);
      await add("2026-12-31", 2000);
      await add("2026-12-31", -500);
      await add("2027-01-01", 9999);
      await add("2026-12-05", 520000, "Salary", "Pay");
      const o = await data.overview(db, "2026-12");
      assert.equal(o.categories.find((c) => c.name === "Food")!.total, 2500);
      assert.deepEqual(o.daily, [{ day: "2026-11-30", spent: 100 }, { day: "2026-12-01", spent: 1000 }, { day: "2026-12-31", spent: 1500 }]);
      assert.deepEqual(o.months.map((m) => m.month), ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
      assert.deepEqual(o.months.at(-1), { month: "2026-12", spending: 2500, income: 520000 });
    });

    test("edit, filter and delete", async () => {
      await add("2026-12-01", 1000);
      await add("2026-12-02", 700, "Transport", "Train 100%");
      const [train] = await list("2026-12", undefined, "100%");
      assert.equal(train!.day, "2026-12-02");
      assert.equal((await list("2026-12", ids.Food)).length, 1);
      await data.saveTransaction(db, train!.id, { ...train!, amount: 800, day: "2026-12-03" });
      assert.deepEqual((await list()).map((t) => [t.day, t.amount]), [["2026-12-03", 800], ["2026-12-01", 1000]]);
      await data.deleteTransaction(db, train!.id);
      assert.equal((await list()).length, 1);
      await assert.rejects(data.saveTransaction(db, train!.id, train!), /already deleted/);
    });

    test("bad values are refused with a message", async () => {
      await assert.rejects(add("2026-02-30", 100), data.Invalid);
      await assert.rejects(add("2026-12-01", 0), data.Invalid);
      await assert.rejects(add("2026-12-01", 1.5), data.Invalid);
      await assert.rejects(add("2026-12-01", 100, "Food", "  "), data.Invalid);
      await assert.rejects(data.saveTransaction(db, null, { day: "2026-12-01", description: "x", amount: 1, categoryId: 999999 }), /Choose another/);
      await assert.rejects(data.saveCategory(db, null, { name: "food", kind: "spending", budget: null }), /already/);
      await assert.rejects(data.saveCategory(db, null, { name: "New", kind: "spending", budget: 0 }), data.Invalid);
    });

    test("a deleted category hands over its transactions", async () => {
      await data.saveCategory(db, null, { name: "Pets", kind: "spending", budget: 5000 });
      const pets = (await data.overview(db, "2026-12")).categories.find((c) => c.name === "Pets")!;
      assert.equal(pets.budget, 5000);
      ids.Pets = pets.id;
      await add("2026-12-01", 1000, "Pets");
      await data.deleteCategory(db, pets.id);
      assert.equal((await list())[0]!.category, "Other spending");
      await data.deleteCategory(db, ids["Other spending"]!);
      assert.equal(await total("Other spending"), 1000);
    });

    test("importing twice adds nothing twice, and learns categories", async () => {
      await add("2026-11-01", 900, "Transport", "GRAB*8812 KL");
      await add("2026-11-02", 900, "Food", "8888");
      const rows = [
        { day: "2026-12-01", description: "Grab*9034 KL", amount: -1500 },
        { day: "2026-12-01", description: "Coffee", amount: -800 },
        { day: "2026-12-01", description: "Coffee", amount: -800 },
        { day: "2026-12-02", description: "9999", amount: -100 },
        { day: "2026-12-02", description: "Grab*1 KL", amount: 200 },
      ];
      assert.equal(await data.importRows(db, rows), 5);
      assert.deepEqual((await list()).reverse().map((t) => t.category), ["Transport", "Other spending", "Other spending", "Other spending", "Other income"]);
      assert.equal(await data.importRows(db, [...rows, { day: "2026-12-03", description: "New", amount: -5 }]), 1);
      const coffee = (await list("2026-12", undefined, "coffee"))[0]!;
      await data.saveTransaction(db, coffee.id, { ...coffee, categoryId: ids.Food! });
      assert.equal(await data.importRows(db, rows), 0);
      await assert.rejects(data.importRows(db, [{ day: "nope", description: "x", amount: 1 }]), data.Invalid);
    });

    test("a full import of 5,000 rows is quick", async () => {
      const rows = Array.from({ length: 5000 }, (_, i) => ({ day: `2026-12-${String((i % 28) + 1).padStart(2, "0")}`, description: `Shop ${i % 300}`, amount: -i - 1 }));
      const start = performance.now();
      assert.equal(await data.importRows(db, rows), 5000);
      assert.ok(performance.now() - start < 10_000);
      assert.equal(await total("Other spending"), 12_502_500);
    });

    test("sample data can be added once and removed completely", async () => {
      await data.addSample(db, "2026-12-25");
      const o = await data.overview(db, "2026-12");
      assert.ok(o.hasSample && o.months.every((m) => m.spending > 0 && m.income > 0));
      assert.ok((await list()).every((t) => t.day <= "2026-12-25"));
      const before = (await list()).length;
      await data.addSample(db, "2026-12-25");
      assert.equal((await list()).length, before);
      await data.saveCategory(db, ids.Food!, { name: "Food", kind: "spending", budget: 1000 });
      await add("2026-12-01", 5);
      await data.removeSample(db);
      const left = await data.overview(db, "2026-12");
      assert.equal(left.hasSample, false);
      assert.deepEqual(left.categories.filter((c) => c.budget).map((c) => [c.name, c.total]), [["Food", 5]]);
    });
  });
}

test("data is still there after a restart", async () => {
  const folder = mkdtempSync(join(tmpdir(), "budget-"));
  try {
    let db = await connect(undefined, folder);
    const food = (await data.overview(db, "2026-12")).categories.find((c) => c.name === "Food")!;
    await data.saveTransaction(db, null, { day: "2026-12-01", description: "Lunch", amount: 1250, categoryId: food.id });
    await db.close();
    db = await connect(undefined, folder);
    const o = await data.overview(db, "2026-12");
    assert.equal(o.categories.length, 10);
    assert.equal(o.categories.find((c) => c.name === "Food")!.total, 1250);
    await db.close();
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
