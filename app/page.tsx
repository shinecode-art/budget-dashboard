import Link from "next/link";
import { listTransactions, overview, type Category } from "../lib/data.ts";
import { addMonths, daysIn, isMonth, monthName, shortMonth, today } from "../lib/dates.ts";
import { getDb } from "../lib/db.ts";
import { formatMoney, shortMoney } from "../lib/money.ts";
import { SampleButton } from "./sample-button.tsx";
import Transactions from "./transactions.tsx";
import Trend from "./trend.tsx";

export const dynamic = "force-dynamic";

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** Running total after each day. */
function running(month: string, last: number, daily: { day: string; spent: number }[]): number[] {
  const byDay = new Map(daily.map((d) => [d.day, d.spent]));
  let total = 0;
  return Array.from({ length: last }, (_, i) => (total += byDay.get(`${month}-${String(i + 1).padStart(2, "0")}`) ?? 0));
}

function Meter({ c }: { c: Category }) {
  const over = c.budget !== null && c.total > c.budget;
  const width = c.budget ? Math.min(100, Math.max(0, (c.total / c.budget) * 100)) : 0;
  return (
    <>
      <span className="meter-text">
        <b>{c.name}</b>
        <span>{formatMoney(c.total)}{c.budget !== null && <small> of {formatMoney(c.budget)}</small>}</span>
      </span>
      {c.budget !== null && (
        <>
          <span className={over ? "track over" : "track"}><i style={{ width: `${width}%` }} /></span>
          <small className={over ? "state bad" : "state"}>
            {over ? `⚠ Over by ${formatMoney(c.total - c.budget)}` : `${formatMoney(c.budget - c.total)} left`}
          </small>
        </>
      )}
    </>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const now = today();
  const month = isMonth(params.month) ? params.month : now.slice(0, 7);
  const words = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const db = await getDb();
  const wanted = Number(params.category);
  const chosen = Number.isInteger(wanted) && wanted > 0 && wanted < 2 ** 31 ? wanted : undefined;
  const [data, list] = await Promise.all([overview(db, month), listTransactions(db, month, chosen, words)]);

  if (!data.hasAny) {
    return (
      <section className="card welcome">
        <h1>See where your money goes</h1>
        <p>Import a file from your bank, or look around with made-up sample data first.</p>
        <div className="row">
          <Link className="button primary" href="/import">Import from bank</Link>
          <SampleButton />
        </div>
        <Transactions list={[]} categories={data.categories} day={now} onlyAdd />
      </section>
    );
  }

  const spending = data.categories.filter((c) => c.kind === "spending");
  const spent = sum(spending.map((c) => c.total));
  const income = sum(data.categories.filter((c) => c.kind === "income").map((c) => c.total));
  const budget = sum(spending.map((c) => c.budget ?? 0));
  const budgeted = sum(spending.filter((c) => c.budget !== null).map((c) => c.total));

  const previous = addMonths(month, -1);
  const current = month === now.slice(0, 7);
  const upTo = current ? Number(now.slice(8)) : daysIn(month);
  // Compared up to the same day, because a full month against half a month says nothing
  const before = running(previous, daysIn(previous), data.daily);
  const beforeSame = before[Math.min(upTo, before.length) - 1]!;
  const change = spent - beforeSame;
  const highest = Math.max(1, ...data.months.map((m) => m.spending));

  const link = (change: { month?: string; category?: number; q?: string }) => {
    const all = { month, category: chosen, q: words, ...change };
    const query = new URLSearchParams();
    if (all.month !== now.slice(0, 7)) query.set("month", all.month);
    if (all.category) query.set("category", String(all.category));
    if (all.q) query.set("q", all.q);
    return `/${query.size ? `?${query}` : ""}`;
  };
  const filter = data.categories.find((c) => c.id === chosen);

  return (
    <>
      {data.hasSample && !process.env.NEXT_PUBLIC_DEMO && <p className="notice">This includes made-up sample data. <SampleButton remove /></p>}
      <div className="month">
        <Link className="button" href={link({ month: previous, category: undefined, q: "" })} aria-label="Previous month">←</Link>
        <h1>{monthName(month)}</h1>
        <Link className="button" href={link({ month: addMonths(month, 1), category: undefined, q: "" })} aria-label="Next month">→</Link>
        {!current && <Link href="/">Go to this month</Link>}
      </div>

      <div className="tiles">
        <section className="card">
          <h2>Spent</h2>
          <p className="figure hero">{formatMoney(spent)}</p>
          {beforeSame > 0 && (
            <p className={change > 0 ? "delta bad" : "delta good"}>
              {change > 0 ? "↑" : "↓"} {formatMoney(Math.abs(change))} {change > 0 ? "more" : "less"} than {current ? `by this day in ${shortMonth(previous)}` : `in ${shortMonth(previous)}`}
            </p>
          )}
        </section>
        <section className="card">
          <h2>Money in</h2>
          <p className="figure">{formatMoney(income)}</p>
          <p className="delta">{income >= spent ? `${formatMoney(income - spent)} more than you spent` : `${formatMoney(spent - income)} less than you spent`}</p>
        </section>
        <section className="card">
          <h2>Left in budgets</h2>
          {budget ? (
            <><p className="figure">{formatMoney(budget - budgeted)}</p><p className="delta">of {formatMoney(budget)} for the month</p></>
          ) : <p><Link href="/budgets">Set a budget</Link> to see what is left to spend.</p>}
        </section>
      </div>

      <div className="columns">
        <section className="card">
          <h2>Spending through the month</h2>
          <Trend now={running(month, upTo, data.daily)} before={before} month={month} previous={previous} />
        </section>
        <section className="card">
          <h2>Spending in the last six months</h2>
          <ul className="bars">
            {data.months.map((m) => (
              <li key={m.month}>
                <Link href={link({ month: m.month, category: undefined, q: "" })} aria-current={m.month === month ? "true" : undefined}
                  aria-label={`${monthName(m.month)}: spent ${formatMoney(m.spending)}, money in ${formatMoney(m.income)}`}>
                  <span className="plot"><b>{shortMoney(m.spending)}</b><i style={{ height: `calc((100% - 28px) * ${Math.max(0, m.spending / highest)})` }} /></span>
                  <span>{shortMonth(m.month)}</span>
                  <span className="tip" aria-hidden="true"><b>{formatMoney(m.spending)}</b> spent<br /><b>{formatMoney(m.income)}</b> in</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="columns wide-right">
        <section className="card">
          <h2>Spending by category</h2>
          <ul className="meters">
            {spending.filter((c) => c.total !== 0 || c.budget !== null).map((c) => (
              <li key={c.id}>
                <Link href={link({ category: c.id === chosen ? undefined : c.id })} scroll={false} aria-current={c.id === chosen ? "true" : undefined}><Meter c={c} /></Link>
              </li>
            ))}
          </ul>
        </section>
        <section className="card">
          <h2>{filter ? `Transactions in ${filter.name}` : "Transactions"}</h2>
          <form className="row search" action="/">
            {!current && <input type="hidden" name="month" value={month} />}
            {chosen && <input type="hidden" name="category" value={chosen} />}
            <input key={words} type="search" name="q" defaultValue={words} aria-label="Search descriptions" placeholder="Search" maxLength={100} />
            <button>Search</button>
            {(filter || words) && <Link href={link({ category: undefined, q: "" })} scroll={false}>Show all</Link>}
          </form>
          <Transactions list={list} categories={data.categories} day={current ? now : `${month}-01`} />
        </section>
      </div>
    </>
  );
}
