"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { Category, Transaction } from "../lib/data.ts";
import { dayName } from "../lib/dates.ts";
import { formatMoney, plainMoney } from "../lib/money.ts";
import { deleteTransaction, saveTransaction, type Result } from "./actions.ts";

type Props = { categories: Category[]; day: string };

function Editor({ item, categories, day, onClose }: Props & { item: Transaction | null; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [problem, setProblem] = useState("");
  const [busy, start] = useTransition();
  useEffect(() => {
    const box = dialog.current!;
    box.showModal();
    return () => box.close();
  }, []);
  const send = (work: () => Promise<Result>) =>
    start(async () => {
      const result = await work().catch(() => ({ problem: "The app could not be reached. Please try again." }));
      if (result.problem) setProblem(result.problem);
      else onClose();
    });
  const options = (kind: string) => categories.filter((c) => c.kind === kind).map((c) => <option key={c.id} value={c.id}>{c.name}</option>);

  return (
    <dialog ref={dialog} aria-labelledby="editor-title" onCancel={(e) => { e.preventDefault(); onClose(); }}>
      {/* onSubmit rather than action, so a refused form keeps what was typed */}
      <form onSubmit={(e) => { e.preventDefault(); const form = new FormData(e.currentTarget); send(() => saveTransaction(form)); }}>
        <h2 id="editor-title">{item ? "Edit transaction" : "Add transaction"}</h2>
        {item && <input type="hidden" name="id" value={item.id} />}
        <label>Description<input name="description" defaultValue={item?.description} maxLength={200} required autoFocus /></label>
        <label>Amount in RM<input name="amount" defaultValue={item ? plainMoney(item.amount) : ""} inputMode="text" required />
          <small>For a refund, put a minus in front.</small></label>
        <label>Category
          <select name="category" defaultValue={item?.categoryId ?? categories.find((c) => c.kind === "spending")?.id}>
            <optgroup label="Spending">{options("spending")}</optgroup>
            <optgroup label="Money in">{options("income")}</optgroup>
          </select>
        </label>
        <label>Date<input type="date" name="day" defaultValue={item?.day ?? day} min="2000-01-01" max="2099-12-31" required /></label>
        {problem && <p role="alert" className="bad">{problem}</p>}
        <div className="row">
          <button className="primary" disabled={busy}>Save</button>
          <button type="button" onClick={onClose}>Cancel</button>
          {item && <button type="button" className="end" disabled={busy} onClick={() => send(() => deleteTransaction(item.id))}>Delete</button>}
        </div>
      </form>
    </dialog>
  );
}

export default function Transactions({ list, onlyAdd = false, ...props }: Props & { list: Transaction[]; onlyAdd?: boolean }) {
  const [open, setOpen] = useState<Transaction | "new" | null>(null);
  const [shown, setShown] = useState(25);
  return (
    <>
      <button className={onlyAdd ? "" : "primary add"} onClick={() => setOpen("new")}>Add {onlyAdd ? "a transaction by hand" : "transaction"}</button>
      {!onlyAdd && (list.length ? (
        <table>
          <thead><tr><th>Date</th><th>Description</th><th>Category</th><th className="number">Amount</th></tr></thead>
          <tbody>
            {list.slice(0, shown).map((t) => (
              <tr key={t.id}>
                <td>{dayName(t.day)}</td>
                <td><button className="link" onClick={() => setOpen(t)}>{t.description}</button></td>
                <td>{t.category}</td>
                <td className="number">{t.kind === "income" ? `+${formatMoney(t.amount)}` : formatMoney(t.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <p>No transactions here.</p>)}
      {!onlyAdd && list.length > shown && <button onClick={() => setShown(shown + 100)}>Show more ({list.length - shown})</button>}
      {open && <Editor {...props} item={open === "new" ? null : open} onClose={() => setOpen(null)} />}
    </>
  );
}
