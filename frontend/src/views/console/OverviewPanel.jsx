import { useEffect, useMemo, useState } from "react";
import api from "../../api/axios";
import { ChartPanel, HourMap, RankedBars, ScopeMatrix, StackedColumns } from "../../components/charts";
import { AnimatedList } from "../../components/library/AnimatedList";
import { SegmentedControl } from "../../components/library/SegmentedControl";
import { Figure } from "../../components/UI/Figure";
import { Face, Panel } from "../../components/UI/kit";
import { signalLabel, verdictOf } from "../../lib/passport";

const VERDICTS = [["Cleared", "var(--color-ink-3)"], ["Flagged", "var(--color-hold)"], ["Detained", "var(--color-deny)"]];
const RANGES = [["24h", "24 hours", 24, 36e5], ["7d", "7 days", 28, 6 * 36e5], ["30d", "30 days", 30, 24 * 36e5]];
const LIMIT = 1000;

const slot = (action) => (action === "CONTAINED" || action === "BLOCKED" ? 2 : action === "FLAGGED" ? 1 : 0);

function bucket(events, count, size, now) {
  const daily = size >= 24 * 36e5;
  const end = Math.ceil(now / size) * size;
  const out = Array.from({ length: count }, (_, i) => {
    const at = new Date(end - (count - i) * size);
    const date = at.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    const time = at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    return { label: daily ? date : `${date}, from ${time}`, tick: size === 36e5 ? time : date, values: [0, 0, 0] };
  });
  for (const e of events) {
    const i = count - Math.ceil((end - new Date(e.timestamp).getTime()) / size);
    if (i >= 0 && i < count) out[i].values[slot(e.action)] += 1;
  }
  return out;
}

export function OverviewPanel({ keys, onTab }) {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [range, setRange] = useState("7d");

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const [events, profiles] = await Promise.allSettled([api.get(`/v1/risk/events?limit=${LIMIT}`), api.get("/v1/risk/profiles")]);
      if (!alive) return;
      setFailed(events.status === "rejected" || profiles.status === "rejected");
      setData((now) => ({
        events: events.value?.data.events || now?.events || [],
        total: events.value?.data.total ?? now?.total ?? 0,
        profiles: profiles.value?.data || now?.profiles || [],
        at: Date.now(),
      }));
    };
    load();
    const timer = setInterval(() => { if (!document.hidden) load(); }, 15000);
    return () => { alive = false; clearInterval(timer); };
  }, []);

  const view = useMemo(() => {
    if (!data) return null;
    const [, , count, size] = RANGES.find(([id]) => id === range);
    const since = Math.ceil(data.at / size) * size - count * size;
    const events = data.events.filter((e) => new Date(e.timestamp).getTime() >= since);
    const signals = {};
    const worst = {};
    for (const e of events) {
      for (const s of e.signals) signals[s.signal] = (signals[s.signal] || 0) + 1;
      if (!(worst[e.machineName] > e.riskScore)) worst[e.machineName] = e.riskScore;
    }
    const ranked = (o, n) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n);
    return {
      events,
      columns: bucket(events, count, size, data.at),
      signals: ranked(signals, 7).map(([id, value]) => ({ id, label: signalLabel(id), value })),
      worst: ranked(worst, 7).map(([id, value]) => ({ id, label: id, value, color: value >= 75 ? "var(--color-deny)" : value >= 50 ? "var(--color-hold)" : "var(--color-ink-3)" })),
    };
  }, [data, range]);

  if (!view) return <p className="py-20 text-center text-sm text-ink-3">Drawing the last few days</p>;

  const scopes = [...new Set(keys.flatMap((k) => k.scopes))].sort();
  const hours = data.profiles.map((p) => ({ id: p._id, label: p.machineName, hours: p.hourlyDistribution }));
  const detained = view.events.filter((e) => slot(e.action) === 2).length;
  const locked = keys.filter((k) => k.status === "QUARANTINED").length;
  const empty = <p className="py-14 text-center text-sm text-ink-3">Nothing in this period</p>;
  const stats = [["Machines", keys.length, "keys"], ["Inspections", view.events.length, "threat"], ["Detained", detained, "threat"], ["In quarantine now", locked, "keys"]];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl label="Period" options={RANGES.map(([id, label]) => [id, label])} value={range} onChange={setRange} />
        {data.total > LIMIT && <p className="text-[13px] text-ink-3">Drawn from the latest {LIMIT.toLocaleString("en-US")} of {data.total.toLocaleString("en-US")} inspections</p>}
        {failed && <p role="alert" className="text-[13px] text-hold">Some data could not be refreshed</p>}
      </div>

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line lg:grid-cols-4">
        {stats.map(([label, value, tab]) => (
          <button key={label} type="button" onClick={() => onTab(tab)} className="bg-card px-5 py-4 text-left transition-colors hover:bg-raised">
            <span className="block text-[13px] text-ink-2">{label}</span>
            <span className="mt-2 block text-[28px] leading-none heading tabular-nums"><Figure value={value} /></span>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
      <ChartPanel title="Inspections and their verdicts" note="Every scored request in the period" legend={VERDICTS} columns={["Period", "Cleared", "Flagged", "Detained"]} rows={view.columns.map((c) => [c.label, ...c.values])}>
        <StackedColumns key={range} data={view.columns} series={VERDICTS} />
      </ChartPanel>
        <Panel title="At the gate" note="The latest decisions, checked every 15 seconds">
          {data.events.length === 0 ? <p className="py-14 text-center text-sm text-ink-3">No machine has called yet</p> : (
            <AnimatedList className="overflow-hidden p-2" items={data.events.slice(0, 5).map((e) => ({ ...e, id: e._id }))}>
              {(e) => (
                <button type="button" onClick={() => onTab("threat")} className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-raised">
                  <Face seed={e.machineName} className="size-8 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{e.machineName}</span>
                    <span className="block text-xs text-ink-3">{new Date(e.timestamp).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                  </span>
                  <span className="text-right text-[13px]" style={{ color: verdictOf(e.action === "BLOCKED" ? "CONTAINED" : e.action).hex }}>{verdictOf(e.action === "BLOCKED" ? "CONTAINED" : e.action).word}<span className="block font-mono text-xs text-ink-3">{e.riskScore}</span></span>
                </button>
              )}
            </AnimatedList>
          )}
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <ChartPanel title="What gives machines away" note="Times each signal fired" columns={["Signal", "Count"]} rows={view.signals.map((s) => [s.label, s.value])}>
          {view.signals.length ? <RankedBars key={range} rows={view.signals} /> : empty}
        </ChartPanel>
        <ChartPanel title="Worst score by machine" note="Lines mark flagging at 50 and quarantine at 75" columns={["Machine", "Highest score"]} rows={view.worst.map((s) => [s.label, s.value])}>
          {view.worst.length ? <RankedBars key={range} rows={view.worst} max={100} marks={[50, 75]} /> : empty}
        </ChartPanel>
      </div>

      <ChartPanel title="When machines work" note="All learned requests by hour. Brighter means busier" columns={["Machine", ...Array.from({ length: 24 }, (_, h) => String(h).padStart(2, "0"))]} rows={hours.map((h) => [h.label, ...h.hours])}>
        {hours.length ? <HourMap rows={hours} /> : <p className="py-14 text-center text-sm text-ink-3">Baselines appear after a machine's first request</p>}
      </ChartPanel>

      {keys.length > 0 && (
        <Panel title="Who can do what" note="A long row is a machine holding more than it may need">
          <div className="p-5"><ScopeMatrix machines={keys} scopes={scopes} /></div>
        </Panel>
      )}
    </div>
  );
}
