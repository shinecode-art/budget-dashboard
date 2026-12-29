"use client";

import { useRef, useState, useTransition } from "react";
import type { Category, Kind } from "../../lib/data.ts";
import { plainMoney } from "../../lib/money.ts";
import { deleteCategory, saveCategory, type Result } from "../actions.ts";

export function CategoryForm({ kind, category }: { kind: Kind; category?: Category }) {
  const form = useRef<HTMLFormElement>(null);
  const [message, setMessage] = useState<Result & { saved?: boolean }>({});
  const [sure, setSure] = useState(false);
  const [busy, start] = useTransition();
  const send = (work: () => Promise<Result>) =>
    start(async () => {
      const result = await work().catch(() => ({ problem: "The app could not be reached. Please try again." }));
      setMessage({ ...result, saved: !result.problem });
      if (!result.problem && !category) form.current?.reset();
    });
  const label = category ? category.name : "new category";

  return (
    <form ref={form} className="row category" onChange={() => setMessage({})}
      onSubmit={(e) => { e.preventDefault(); const data = new FormData(e.currentTarget); send(() => saveCategory(data)); }}>
      <input type="hidden" name="kind" value={kind} />
      {category && <input type="hidden" name="id" value={category.id} />}
      <input name="name" aria-label={`Name of ${label}`} defaultValue={category?.name} placeholder="New category" maxLength={40} required />
      {kind === "spending" && (
        <span className="money">RM <input name="budget" aria-label={`Monthly budget for ${label}`} inputMode="decimal" placeholder="No budget"
          defaultValue={category?.budget ? plainMoney(category.budget) : ""} /></span>
      )}
      <button disabled={busy}>{category ? "Save" : "Add"}</button>
      {category && !category.fallback && (
        <button type="button" disabled={busy} onClick={() => (sure ? send(() => deleteCategory(category.id)) : setSure(true))} onBlur={() => setSure(false)}>
          {sure ? `Move its transactions to “Other” and delete?` : "Delete"}
        </button>
      )}
      <span role="status" className={message.problem ? "bad" : ""}>{message.problem ?? (message.saved ? (category ? "Saved" : "Added") : "")}</span>
    </form>
  );
}
