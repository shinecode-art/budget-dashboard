"use client";

import { useState, useTransition } from "react";
import { addSample, removeSample } from "./actions.ts";

export function SampleButton({ remove = false }: { remove?: boolean }) {
  const [busy, start] = useTransition();
  const [problem, setProblem] = useState("");
  return (
    <>
      <button disabled={busy} onClick={() => start(async () => setProblem((await (remove ? removeSample() : addSample())).problem ?? ""))}>
        {remove ? "Remove it" : "Try with sample data"}
      </button>
      {problem && <span role="alert" className="bad">{problem}</span>}
    </>
  );
}
