"use client";

import { useEffect, useRef, useState } from "react";
import { shortMonth } from "../lib/dates.ts";
import { formatMoney, shortMoney } from "../lib/money.ts";

const HEIGHT = 240;
const EDGE = { top: 12, right: 12, bottom: 26, left: 62 };

/** Round steps: 1, 2 or 5 times a power of ten. */
function step(range: number): number {
  const rough = range / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  return power * ([1, 2, 5, 10].find((n) => n * power >= rough) ?? 10);
}

type Props = { now: number[]; before: number[]; month: string; previous: string };

export default function Trend({ now, before, month, previous }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(560);
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => setWidth(Math.max(240, entry!.contentRect.width)));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);

  const days = Math.max(now.length, before.length);
  const high = Math.max(100_00, ...now, ...before);
  const low = Math.min(0, ...now, ...before);
  const gap = step(high - low);
  const [bottom, top] = [Math.floor(low / gap) * gap, Math.ceil(high / gap) * gap];
  const x = (day: number) => EDGE.left + (day / (days - 1)) * (width - EDGE.left - EDGE.right);
  const y = (value: number) => EDGE.top + (1 - (value - bottom) / (top - bottom)) * (HEIGHT - EDGE.top - EDGE.bottom);
  const line = (values: number[]) => values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  const ticks = Array.from({ length: Math.round((top - bottom) / gap) + 1 }, (_, i) => bottom + i * gap);
  const series = [{ name: shortMonth(month), values: now, style: "now" }, { name: shortMonth(previous), values: before, style: "before" }];

  const move = (day: number) => setAt(Math.min(days - 1, Math.max(0, day)));
  return (
    <div ref={box} className="trend">
      <ul className="legend">{series.map((s) => <li key={s.style}><i className={s.style} />{s.name}</li>)}</ul>
      <div className="stage">
        <svg width={width} height={HEIGHT} tabIndex={0} role="img"
          aria-label={`Spending so far, day by day. ${series.map((s) => `${s.name}: ${formatMoney(s.values.at(-1) ?? 0)}`).join(", ")}. Use the arrow keys to read each day.`}
          onPointerMove={(e) => move(Math.round(((e.clientX - e.currentTarget.getBoundingClientRect().left - EDGE.left) / (width - EDGE.left - EDGE.right)) * (days - 1)))}
          onPointerLeave={() => setAt(null)} onFocus={(e) => e.currentTarget.matches(":focus-visible") && move(now.length - 1)} onBlur={() => setAt(null)}
          onKeyDown={(e) => {
            const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
            if (by) { e.preventDefault(); move((at ?? now.length - 1) + by); }
          }}>
          {ticks.map((t) => (
            <g key={t}>
              <line className={t === 0 ? "axis" : "grid"} x1={EDGE.left} x2={width - EDGE.right} y1={y(t)} y2={y(t)} />
              <text x={EDGE.left - 8} y={y(t) + 4} textAnchor="end">{shortMoney(t)}</text>
            </g>
          ))}
          {[1, 8, 15, 22, 29].filter((d) => d <= days).map((d) => <text key={d} x={x(d - 1)} y={HEIGHT - 6} textAnchor="middle">{d}</text>)}
          {at !== null && <line className="cross" x1={x(at)} x2={x(at)} y1={EDGE.top} y2={HEIGHT - EDGE.bottom} />}
          <path className="before" d={line(before)} />
          <path className="now" d={line(now)} />
          <circle className="now" cx={x(now.length - 1)} cy={y(now.at(-1)!)} r={4.5} />
          {at !== null && series.map((s) => s.values[at] !== undefined && <circle key={s.style} className={s.style} cx={x(at)} cy={y(s.values[at]!)} r={4.5} />)}
        </svg>
        {at !== null && (
          <div className="tip" role="status" style={{ left: x(at), transform: `translateX(${at > days / 2 ? "calc(-100% - 12px)" : "12px"})` }}>
            Day {at + 1}
            {series.map((s) => s.values[at] !== undefined && <div key={s.style}><i className={s.style} /><b>{formatMoney(s.values[at]!)}</b> {s.name}</div>)}
          </div>
        )}
      </div>
      <details>
        <summary>Show as a table</summary>
        <table>
          <thead><tr><th>Day</th>{series.map((s) => <th key={s.style} className="number">{s.name}</th>)}</tr></thead>
          <tbody>
            {Array.from({ length: days }, (_, i) => (
              <tr key={i}><td>{i + 1}</td>{series.map((s) => <td key={s.style} className="number">{s.values[i] === undefined ? "" : formatMoney(s.values[i]!)}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
