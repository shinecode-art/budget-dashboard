import { overview } from "../../lib/data.ts";
import { today } from "../../lib/dates.ts";
import { getDb } from "../../lib/db.ts";
import { CategoryForm } from "./category-form.tsx";

export const dynamic = "force-dynamic";
export const metadata = { title: "Budgets" };

export default async function Page() {
  const { categories } = await overview(await getDb(), today().slice(0, 7));
  return (
    <>
      <h1>Budgets</h1>
      <p className="lead">Set how much you want to spend each month. Leave a budget empty if you only want to track it.</p>
      {(["spending", "income"] as const).map((kind) => (
        <section className="card forms" key={kind}>
          <h2>{kind === "spending" ? "Spending" : "Money in"}</h2>
          {categories.filter((c) => c.kind === kind).map((c) => <CategoryForm key={c.id} kind={kind} category={c} />)}
          <CategoryForm kind={kind} />
        </section>
      ))}
    </>
  );
}
