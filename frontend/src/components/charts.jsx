import { useState } from "react";
import { cn } from "../lib/cn";
import { Panel } from "./UI/kit";

/** A chart card. Every chart can also be read as a table. */
export function ChartPanel({ title, note, legend, columns, rows, action, className, children }) {
  const [table, setTable] = useState(false);
  return (
    <Panel
      title={title}
      note={note}
      className={cn("min-w-0", className)}
      action={<div className="flex items-center gap-2">{action}<button type="button" aria-pressed={table} onClick={() => setTable(!table)} className="rounded-lg px-2 py-1 text-[13px] text-ink-3 transition-colors hover:text-ink">{table ? "Show chart" : "Show table"}</button></div>}
    >
      <div className="p-5">
        {table ? (
          <div className="custom-scrollbar max-h-72 overflow-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="text-ink-3"><tr>{columns.map((c) => <th key={c} className="py-1.5 pr-4 font-normal">{c}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">{rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className="py-1.5 pr-4 tabular-nums">{v}</td>)}</tr>)}</tbody>
            </table>
          </div>
        ) : children}
        {!table && legend && (
          <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-ink-2">
            {legend.map(([label, color]) => <li key={label} className="flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: color }} />{label}</li>)}
          </ul>
        )}
      </div>
    </Panel>
  );
}

/** Wraps a mark so hover and keyboard focus show the same readout. */
export function Tip({ label, value, className, style, children, align = "center" }) {
  return (
    <span tabIndex={0} aria-label={`${label}: ${value}`} className={cn("group relative", className)} style={style}>
      {children}
      <span className={cn("pointer-events-none absolute bottom-full z-20 mb-2 hidden rounded-lg border border-line-strong bg-raised px-3 py-2 text-left whitespace-nowrap group-hover:block group-focus-visible:block", align === "start" ? "left-0" : align === "end" ? "right-0" : "left-1/2 -translate-x-1/2")}>
        <span className="block text-sm font-medium text-ink">{value}</span>
        <span className="block text-xs text-ink-2">{label}</span>
      </span>
    </span>
  );
}

const niceMax = (n) => {
  if (n <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(n));
  return [1, 2, 4, 5, 8, 10].map((m) => m * step).find((m) => m >= n);
};
const edge = (i, n) => (i < n * 0.15 ? "start" : i > n * 0.85 ? "end" : "center");

/** Stacked columns on one axis. `data`: [{ label, tick, values: number[] }] */
export function StackedColumns({ data, series }) {
  const max = niceMax(Math.max(...data.map((d) => d.values.reduce((a, b) => a + b, 0))));
  const every = Math.ceil(data.length / 7);
  return (
    <div className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-2">
      <div className="flex h-56 flex-col justify-between text-right text-xs text-ink-3 tabular-nums">{[max, max / 2, 0].map((v) => <span key={v} className="-my-2">{v}</span>)}</div>
      <div className="relative h-56">
        {[0, 50, 100].map((y) => <span key={y} className="absolute inset-x-0 h-px bg-line" style={{ top: `${y}%` }} />)}
        <div className="absolute inset-0 flex items-end gap-0.5">
          {data.map((d, i) => {
            const total = d.values.reduce((a, b) => a + b, 0);
            const text = total ? series.map(([name], j) => d.values[j] && `${d.values[j]} ${name.toLowerCase()}`).filter(Boolean).join(", ") : "No inspections";
            return (
              <Tip key={d.label} label={d.label} value={text} align={edge(i, data.length)} className="flex h-full flex-1 items-end justify-center rounded-sm hover:bg-raised/50">
                <span className="flex w-full max-w-6 origin-bottom animate-grow flex-col-reverse gap-0.5 overflow-hidden rounded-t" style={{ height: `${(total / max) * 100}%`, animationDelay: `${i * 12}ms` }}>
                  {series.map(([name, color], j) => d.values[j] > 0 && <span key={name} className="min-h-[3px] w-full" style={{ flex: `${d.values[j]} 0 0`, background: color }} />)}
                </span>
              </Tip>
            );
          })}
        </div>
      </div>
      <span />
      <div className="mt-2 flex gap-0.5 text-xs text-ink-3">{data.map((d, i) => <span key={d.label} className={cn("flex-1 overflow-visible whitespace-nowrap", (i / every) % 2 === 0 && "max-sm:invisible max-sm:overflow-hidden")}>{i % every === 0 ? d.tick : ""}</span>)}</div>
    </div>
  );
}

/** Ranked horizontal bars, one hue unless a row sets its own status colour. */
export function RankedBars({ rows, max, marks = [], onSelect, selected }) {
  const top = max || Math.max(...rows.map((r) => r.value), 1);
  return (
    <div className="relative">
      <ul className="space-y-1">
        {rows.map((r) => {
          const body = (
            <>
              <span className="truncate text-left">{r.label}</span>
              <span className="relative h-3">
                {marks.map((m) => <span key={m} className="absolute -inset-y-2 w-px bg-line-strong" style={{ left: `${(m / top) * 100}%` }} />)}
                <span className="absolute inset-y-0 left-0 origin-left animate-extend rounded-r" style={{ width: `${Math.max((r.value / top) * 100, r.value ? 1 : 0)}%`, background: r.color || "var(--color-signal)" }} />
              </span>
              <span className="text-right tabular-nums">{r.value}</span>
            </>
          );
          const cls = cn("grid w-full grid-cols-[minmax(0,9rem)_1fr_2.5rem] items-center gap-3 rounded-lg px-2 py-2 text-sm", selected === r.id && "bg-raised");
          return <li key={r.id}>{onSelect ? <button type="button" aria-pressed={selected === r.id} onClick={() => onSelect(r.id)} className={cn(cls, "transition-colors hover:bg-raised/60")}>{body}</button> : <div className={cls}>{body}</div>}</li>;
        })}
      </ul>
    </div>
  );
}

/** Rows of 24 hourly cells, one hue from dim to bright. */
export function HourMap({ rows }) {
  const peak = Math.max(...rows.flatMap((r) => r.hours), 1);
  return (
    <div className="custom-scrollbar overflow-x-auto pt-12 -mt-12">
      <div className="min-w-[560px]">
        {rows.map((r) => (
          <div key={r.id} className="mb-0.5 grid grid-cols-[9rem_1fr] items-center gap-3">
            <span className="truncate text-sm">{r.label}</span>
            <span className="flex gap-0.5">
              {r.hours.map((n, h) => (
                <Tip key={h} label={`${r.label}, ${String(h).padStart(2, "0")}:00 UTC`} value={`${n} ${n === 1 ? "request" : "requests"}`} align={edge(h, 24)} className="h-7 flex-1 rounded-[3px] bg-raised hover:outline hover:outline-ink">
                  {n > 0 && <span className="block h-full rounded-[3px] bg-signal" style={{ opacity: 0.25 + 0.75 * (n / peak) }} />}
                </Tip>
              ))}
            </span>
          </div>
        ))}
        <div className="mt-2 grid grid-cols-[9rem_1fr] gap-3 text-xs text-ink-3"><span>Hour, UTC</span><span className="flex justify-between"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></span></div>
      </div>
    </div>
  );
}

/** Which machine holds which scope. */
export function ScopeMatrix({ machines, scopes }) {
  return (
    <div className="custom-scrollbar overflow-x-auto">
      <table className="text-sm">
        <thead>
          <tr><th className="sr-only">Machine</th>{scopes.map((s) => <th key={s} className="h-32 min-w-9 align-bottom font-normal"><span className="inline-block font-mono text-xs text-ink-2 [writing-mode:vertical-rl] rotate-180">{s}</span></th>)}</tr>
        </thead>
        <tbody>
          {machines.map((m) => (
            <tr key={m.id} className="border-t border-line">
              <td className="max-w-40 truncate py-2 pr-4">{m.name}</td>
              {scopes.map((s) => <td key={s} className="text-center" aria-label={m.scopes.includes(s) ? "Granted" : "Not granted"}><span className={cn("inline-block size-3 rounded-full", m.scopes.includes(s) ? "bg-signal" : "bg-raised")} /></td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Every inspection as a dot: time across, score up, thresholds as lines. */
export function ScoreScatter({ events, onSelect }) {
  const times = events.map((e) => new Date(e.timestamp).getTime());
  const from = Math.min(...times);
  const span = Math.max(Math.max(...times) - from, 1);
  const tone = { CONTAINED: "var(--color-deny)", FLAGGED: "var(--color-hold)" };
  const day = (t) => new Date(t).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  return (
    <div className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-2">
      <div className="relative h-52 text-right text-xs text-ink-3 tabular-nums">{[0, 25, 50, 75, 100].map((v) => <span key={v} className="absolute right-0 translate-y-1/2" style={{ bottom: `${v}%` }}>{v}</span>)}</div>
      <div className="relative mx-3 h-52">
        {[0, 25, 50, 100].map((v) => <span key={v} className="absolute -inset-x-3 h-px bg-line" style={{ bottom: `${v}%` }} />)}
        <span className="absolute -inset-x-3 border-t-[1.5px] border-dashed border-ink-2" style={{ bottom: "75%" }}><span className="absolute right-0 bottom-1 text-xs text-ink-2">Quarantine at 75</span></span>
        {events.map((e, i) => {
          const x = ((times[i] - from) / span) * 100;
          return (
            <button key={e._id} type="button" onClick={() => onSelect(e)} aria-label={`${e.machineName}, risk ${e.riskScore}`} className="group absolute z-10 flex size-6 -translate-x-1/2 translate-y-1/2 items-center justify-center rounded-full hover:z-20" style={{ left: `${x}%`, bottom: `${e.riskScore}%` }}>
              <span className="size-2.5 rounded-full ring-2 ring-card transition-transform group-hover:scale-150" style={{ background: tone[e.action] || "var(--color-ink-3)" }} />
              <span className={cn("pointer-events-none absolute hidden rounded-lg border border-line-strong bg-raised px-3 py-2 text-left whitespace-nowrap group-hover:block group-focus-visible:block", e.riskScore > 60 ? "top-full" : "bottom-full", x > 80 ? "right-0" : x < 20 ? "left-0" : "")}>
                <span className="block text-sm font-medium">Risk {e.riskScore}</span><span className="block text-xs text-ink-2">{e.machineName}, {day(e.timestamp)}</span>
              </span>
            </button>
          );
        })}
      </div>
      <span />
      <div className="mt-3 flex justify-between text-xs text-ink-3"><span>{day(from)}</span><span>{day(from + span)}</span></div>
    </div>
  );
}
