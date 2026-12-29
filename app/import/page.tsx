"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { guessLayout, parseCsv, readRows, type Layout } from "../../lib/csv.ts";
import { dayName } from "../../lib/dates.ts";
import { formatMoney } from "../../lib/money.ts";
import { importRows, type Result } from "../actions.ts";

type Opened = { name: string; rows: string[][]; layout: Layout };

export default function Page() {
  const [file, setFile] = useState<Opened | null>(null);
  const [problem, setProblem] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [busy, start] = useTransition();
  const read = useMemo(() => (file ? readRows(file.rows, file.layout) : null), [file]);

  async function open(chosen: File) {
    setProblem("");
    setResult(null);
    setFile(null);
    if (chosen.size > 5_000_000) return setProblem("This file is too large. Export a shorter period.");
    const bytes = await chosen.arrayBuffer();
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      text = new TextDecoder("windows-1252").decode(bytes); // older bank systems
    }
    if (text.includes("\0")) return setProblem("This isn’t a CSV file. In your bank’s export options, choose CSV.");
    const rows = parseCsv(text);
    if (rows.length < 2) return setProblem("This file has no transactions in it.");
    setFile({ name: chosen.name, rows, layout: guessLayout(rows) });
  }

  const set = (change: Partial<Layout>) => file && setFile({ ...file, layout: { ...file.layout, ...change } });
  const width = file ? Math.max(...file.rows.slice(0, 200).map((r) => r.length)) : 0;
  const pick = (label: string, key: "date" | "description" | "amount" | "out" | "in", none = false) => (
    <label>{label}
      <select value={file!.layout[key]} onChange={(e) => set({ [key]: Number(e.target.value) })}>
        <option value={-1}>{none ? "None" : "Choose"}</option>
        {Array.from({ length: width }, (_, i) => <option key={i} value={i}>{file!.rows[file!.layout.header]?.[i] || `Column ${i + 1}`}</option>)}
      </select>
    </label>
  );
  const pair = !!file && (file.layout.out >= 0 || file.layout.in >= 0);

  return (
    <>
      <h1>Import from bank</h1>
      <p className="lead">Download your transactions from your bank as a CSV file, then choose it here. {process.env.NEXT_PUBLIC_DEMO ? "" : "The file stays on this computer. "}Importing it twice adds nothing twice.</p>
      <label className="button primary file">Choose CSV file
        <input type="file" accept=".csv,text/csv,text/plain" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void open(f); }} />
      </label>
      {problem && <p role="alert" className="bad">{problem}</p>}

      {result?.added !== undefined && (
        <section className="card" role="status">
          <h2>{result.added === 1 ? "1 transaction added" : `${result.added.toLocaleString("en-MY")} transactions added`}</h2>
          <p>{result.added === 0 ? "Everything in this file was already here." : "New shops go in “Other” until you choose a category. After that, the same shop is filed for you."}</p>
          <Link href="/">See your dashboard</Link>
        </section>
      )}

      {file && read && (
        <section className="card">
          <h2>Check {file.name}</h2>
          <div className="layout">
            {pick("Date", "date")}
            {pick("Description", "description")}
            {!pair && pick("Amount", "amount")}
            {pick("Money out", "out", true)}
            {pick("Money in", "in", true)}
            <label>Date style
              <select value={file.layout.order} onChange={(e) => set({ order: e.target.value as Layout["order"] })}>
                <option value="dmy">Day first (25/12)</option>
                <option value="mdy">Month first (12/25)</option>
              </select>
            </label>
            {!pair && <label className="tick"><input type="checkbox" checked={file.layout.flip} onChange={(e) => set({ flip: e.target.checked })} />Positive numbers are spending (card statements)</label>}
          </div>
          {read.rows.length ? (
            <>
              <table>
                <thead><tr><th>Date</th><th>Description</th><th className="number">Money out</th><th className="number">Money in</th></tr></thead>
                <tbody>
                  {read.rows.slice(0, 8).map((r, i) => (
                    <tr key={i}><td>{dayName(r.day)} {r.day.slice(0, 4)}</td><td>{r.description}</td>
                      <td className="number">{r.amount < 0 && formatMoney(-r.amount)}</td><td className="number">{r.amount > 0 && formatMoney(r.amount)}</td></tr>
                  ))}
                </tbody>
              </table>
              {read.rows.length > 8 && <p>And {(read.rows.length - 8).toLocaleString("en-MY")} more.</p>}
            </>
          ) : <p>No transactions can be read yet. Choose the columns that hold the date and the amount.</p>}
          {read.skipped.length > 0 && (
            <details><summary>{read.skipped.length} {read.skipped.length === 1 ? "line" : "lines"} without a date and amount will be left out</summary>
              <ul className="skipped">{read.skipped.slice(0, 20).map((r, i) => <li key={i}>{r.filter(Boolean).join(", ")}</li>)}</ul></details>
          )}
          {result?.problem && <p role="alert" className="bad">{result.problem}</p>}
          <button className="primary" disabled={busy || !read.rows.length} onClick={() => start(async () => {
            const done = await importRows(read.rows).catch(() => ({ problem: "The app could not be reached. Please try again." }));
            setResult(done);
            if (!done.problem) setFile(null);
          })}>{busy ? "Importing…" : `Import ${read.rows.length.toLocaleString("en-MY")} ${read.rows.length === 1 ? "transaction" : "transactions"}`}</button>
        </section>
      )}
    </>
  );
}
