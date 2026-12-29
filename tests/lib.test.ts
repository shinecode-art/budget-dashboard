import assert from "node:assert/strict";
import { test } from "node:test";
import { guessLayout, importKeys, parseCsv, parseDate, readRows } from "../lib/csv.ts";
import { addMonths, dayName, daysIn, isDay, monthName, shortMonth, today } from "../lib/dates.ts";
import { formatMoney, parseMoney, shortMoney } from "../lib/money.ts";

test("money is read exactly", () => {
  const cases: [string, number | null][] = [
    ["12.50", 1250], ["RM 1,234.5", 123450], ["0.29", 29], [".5", 50], ["-5", -500], ["5.00-", -500], ["(1,000.00)", -100000],
    ["+7", 700], ["1.005", null], ["1,23", null], ["12,34.00", null], ["", null], ["-", null], ["abc", null], ["1e5", null], ["0", 0], ["-0", 0],
    ["99999999999", null],
  ];
  for (const [text, sen] of cases) assert.equal(parseMoney(text), sen, text);
});

test("money is written clearly", () => {
  assert.equal(formatMoney(123456), "RM 1,234.56");
  assert.equal(formatMoney(-5), "−RM 0.05");
  assert.equal(shortMoney(1250000), "RM 12.5K");
});

test("months and days", () => {
  assert.equal(addMonths("2026-01", -1), "2025-12");
  assert.equal(addMonths("2026-12", 1), "2027-01");
  assert.equal(addMonths("2026-03", -14), "2025-01");
  assert.equal(daysIn("2028-02"), 29);
  assert.equal(isDay("2026-02-29"), false);
  assert.equal(isDay("2028-02-29"), true);
  assert.equal(monthName("2026-12"), "December 2026");
  assert.deepEqual([monthName("2026-09"), shortMonth("2026-09"), dayName("2026-09-05")], ["September 2026", "Sep", "5 Sep"]);
  assert.equal(today(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
});

test("dates in many styles", () => {
  for (const t of ["25/12/2026", "25-12-26", "2026-12-25", "2026-12-25T10:00:00", "25 Dec 2026", "25-DEC-26", "25 Dis 2026", "20261225", "25.12.2026 14:05"])
    assert.equal(parseDate(t, "dmy"), "2026-12-25", t);
  assert.equal(parseDate("03/04/2026", "dmy"), "2026-04-03");
  assert.equal(parseDate("03/04/2026", "mdy"), "2026-03-04");
  for (const t of ["31/02/2026", "13/13/2026", "Balance", "", "25 Foo 2026"]) assert.equal(parseDate(t, "dmy"), null, t);
});

test("quotes, line breaks and other separators", () => {
  assert.deepEqual(parseCsv('\uFEFFa,b\r\n"x, ""y""","line 1\nline 2"\r\n\r\n,\r\n'), [["a", "b"], ['x, "y"', "line 1\nline 2"]]);
  assert.deepEqual(parseCsv("a;b\n1,5;2"), [["a", "b"], ["1,5", "2"]]);
});

test("a statement with separate columns and lines above the headings", () => {
  const rows = parseCsv(`Account Name,TEST PERSON
Account Number,0000
Transaction Date,Posting Date,Transaction Description,Debit Amount,Credit Amount,Balance
01/12/2026,02/12/2026,"GROCER, KL","1,120.50",,900.00
03/12/2026,03/12/2026,SALARY,,5200.00,6100.00
,,Closing balance,,,6100.00`);
  const layout = guessLayout(rows);
  assert.deepEqual(layout, { header: 2, date: 0, description: 2, amount: -1, out: 3, in: 4, order: "dmy", flip: false });
  const read = readRows(rows, layout);
  assert.deepEqual(read.rows, [
    { day: "2026-12-01", description: "GROCER, KL", amount: -112050 },
    { day: "2026-12-03", description: "SALARY", amount: 520000 },
  ]);
  assert.equal(read.skipped.length, 1);
});

test("a signed amount, month first, and a card statement", () => {
  const rows = parseCsv("Date;Details;Amount\n12/25/2026;Cafe;-8.00\n12/26/2026;Refund;3.00");
  const layout = guessLayout(rows);
  assert.equal(layout.order, "mdy");
  assert.deepEqual(readRows(rows, layout).rows.map((r) => r.amount), [-800, 300]);
  assert.deepEqual(readRows(rows, { ...layout, flip: true }).rows.map((r) => r.amount), [800, -300]);
});

test("a second date column is not taken for the amount", () => {
  for (const [text, amount] of [
    ["Transaction Date,Value Date,Description,Amount\n05/12/2026,06/12/2026,Cafe,-8.00", 3],
    ["Date,Description,Value\n05/12/2026,Cafe,-8.00", 2],
  ] as const) {
    const rows = parseCsv(text);
    const layout = guessLayout(rows);
    assert.equal(layout.amount, amount);
    assert.deepEqual(readRows(rows, layout).rows, [{ day: "2026-12-05", description: "Cafe", amount: -800 }]);
  }
});

test("an unknown file gives no layout rather than a wrong one", () => {
  const layout = guessLayout(parseCsv("hello,world\n1,2"));
  assert.equal(layout.date, -1);
  assert.equal(readRows([["hello", "world"]], layout).rows.length, 0);
});

test("two equal purchases on one day stay separate", () => {
  const coffee = { day: "2026-12-01", description: "Coffee", amount: -800 };
  const keys = importKeys([coffee, { ...coffee, description: "COFFEE" }, { ...coffee, day: "2026-12-02" }]);
  assert.equal(new Set(keys).size, 3);
  assert.equal(importKeys([coffee])[0], keys[0]);
});
