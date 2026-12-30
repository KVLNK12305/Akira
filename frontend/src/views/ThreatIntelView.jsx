import { useCallback, useEffect, useState } from "react";
import { Tabs } from "@base-ui/react/tabs";
import api from "../api/axios";
import { ChartPanel, ScoreScatter } from "../components/charts";
import { Figure } from "../components/UI/Figure";
import { Picker } from "../components/UI/Picker";
import { Modal } from "../components/UI/Modal";
import { Button, Face, Panel, Scope, Stamp, Status } from "../components/UI/kit";
import { cn } from "../lib/cn";
import { formatTime } from "../lib/audit";
import { signalLabel, verdictOf } from "../lib/passport";
import { BaselinesPanel, DrillPanel, PoliciesPanel, SignalLedger } from "./console/ThreatPanels";

const SECTIONS = [["events", "Inspections"], ["drill", "Attack drill"], ["baselines", "Baselines"], ["policies", "Policies"]];
const FIRST = 12;
const LEVELS = [["critical", "Critical", "bg-deny"], ["high", "High", "bg-hold"], ["medium", "Medium", "bg-ink-3"], ["low", "Low", "bg-slate-700"]];

export function ThreatIntelView({ user, isAdmin, keys, notify, confirm, onRefresh }) {
  const [section, setSection] = useState("events");
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const canAct = user?.role !== "Auditor";

  const load = useCallback(async () => {
    const [stats, events, profiles, policies] = await Promise.allSettled(
      ["/v1/risk/stats", "/v1/risk/events?limit=50", "/v1/risk/profiles", "/v1/policies"].map((url) => api.get(url))
    );
    const value = (r, fallback) => (r.status === "fulfilled" ? r.value.data : fallback);
    setData((now) => ({
      stats: value(stats, now?.stats),
      events: value(events, { events: now?.events || [] }).events,
      profiles: value(profiles, now?.profiles || []),
      policies: value(policies, now?.policies || []),
    }));
    setFailed([stats, events, profiles, policies].some((r) => r.status === "rejected"));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the requests settle
    load();
    const timer = setInterval(() => { if (!document.hidden) load(); }, 10000);
    return () => clearInterval(timer);
  }, [load]);

  const contain = (id, name, quarantined) => confirm({
    title: quarantined ? `Release ${name}` : `Quarantine ${name}`,
    message: quarantined
      ? "Its key works again and its risk score resets to zero."
      : "Its key stops working and its live tokens are revoked. Administrators are emailed.",
    confirmLabel: quarantined ? "Release" : "Quarantine",
    isDestructive: !quarantined,
    onConfirm: async () => {
      try {
        await api.post(`/v1/risk/containment/${id}/${quarantined ? "release" : "quarantine"}`, quarantined ? {} : { reason: "Quarantined from the console" });
        notify(quarantined ? `${name} released` : `${name} quarantined`);
      } catch (err) {
        notify(err.response?.data?.error || "The change could not be made", "error");
      }
      load();
      onRefresh();
    },
  });

  if (!data) return <p className="py-20 text-center text-sm text-ink-3">Loading inspections</p>;

  return (
    <div className="space-y-6">
      {failed && <p role="alert" className="rounded-xl border border-hold/40 bg-card px-4 py-3 text-sm">Some risk data could not be loaded. Retrying every ten seconds.</p>}
      {data.stats && <Summary stats={data.stats} />}
      <Tabs.Root value={section} onValueChange={setSection}>
        <div className="custom-scrollbar overflow-x-auto">
          <Tabs.List className="relative flex min-w-max gap-1 border-b border-line" aria-label="Threat sentinel sections">
            {SECTIONS.map(([id, label]) => <Tabs.Tab key={id} value={id} className="px-3 py-2.5 text-sm whitespace-nowrap text-ink-2 transition-colors hover:text-ink focus-visible:-outline-offset-2 data-active:text-ink">{label}</Tabs.Tab>)}
            <Tabs.Indicator className="absolute bottom-0 left-0 h-0.5 w-(--active-tab-width) translate-x-(--active-tab-left) bg-signal transition-[translate,width] duration-300 ease-gate" />
          </Tabs.List>
        </div>
        <Tabs.Panel value="events" className="mt-6 outline-none"><EventsPanel events={data.events} topSignals={data.stats?.topSignals || []} canAct={canAct} isAdmin={isAdmin} onContain={contain} /></Tabs.Panel>
        <Tabs.Panel value="drill" className="mt-6 outline-none"><DrillPanel keys={keys} canAct={canAct} confirm={confirm} notify={notify} onDone={() => { load(); onRefresh(); }} /></Tabs.Panel>
        <Tabs.Panel value="baselines" className="mt-6 outline-none"><BaselinesPanel profiles={data.profiles} canAct={canAct} isAdmin={isAdmin} onContain={contain} /></Tabs.Panel>
        <Tabs.Panel value="policies" className="mt-6 outline-none"><PoliciesPanel policies={data.policies} canAct={isAdmin} confirm={confirm} notify={notify} onChange={load} /></Tabs.Panel>
      </Tabs.Root>
    </div>
  );
}

function Summary({ stats }) {
  const { summary, distribution } = stats;
  const total = LEVELS.reduce((sum, [id]) => sum + distribution[id], 0);
  const figures = [["Inspected", summary.totalEvaluations], ["Contained", summary.containedCount], ["In quarantine", summary.quarantinedIdentities], ["Average risk", summary.avgRiskScore]];
  return (
    <section className="rounded-xl border border-line bg-card">
      <dl className="grid grid-cols-2 gap-y-5 p-5 lg:grid-cols-4">
        {figures.map(([label, value]) => (
          <div key={label}>
            <dt className="text-[13px] text-ink-2">{label}</dt>
            <dd className="mt-2 text-[28px] leading-none heading tabular-nums"><Figure value={value} /></dd>
          </div>
        ))}
      </dl>
      <div className="border-t border-line p-5">
        <div className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-raised">
          {LEVELS.map(([id, , fill]) => distribution[id] > 0 && <span key={id} className={cn("h-full min-w-1", fill)} style={{ width: `${(distribution[id] / total) * 100}%` }} />)}
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[13px] text-ink-2">
          {LEVELS.map(([id, label, fill]) => (
            <li key={id} className="flex items-center gap-2"><span className={cn("size-2 rounded-sm", fill)} />{label} <span className="text-ink tabular-nums">{distribution[id]}</span></li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function EventsPanel({ events, topSignals, canAct, isAdmin, onContain }) {
  const [level, setLevel] = useState("ALL");
  const [signal, setSignal] = useState("");
  const [open, setOpen] = useState(null);
  const [all, setAll] = useState(false);
  const shown = events.filter((e) => (level === "ALL" || e.riskLevel === level) && (!signal || e.signals.some((s) => s.signal === signal)));
  const most = topSignals[0]?.count || 1;

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[1fr_20rem]">
      {shown.length > 1 && (
        <ChartPanel
          className="xl:col-span-2"
          title="Score of each inspection"
          note="Select a dot to open it"
          legend={[["Cleared", "var(--color-ink-3)"], ["Flagged", "var(--color-hold)"], ["Detained", "var(--color-deny)"]]}
          columns={["Time", "Machine", "Score"]}
          rows={shown.map((e) => [formatTime(e.timestamp), e.machineName, e.riskScore])}
        >
          <ScoreScatter events={shown} onSelect={setOpen} />
        </ChartPanel>
      )}
      <Panel
        title="Recent inspections"
        note="The latest 50, refreshed every ten seconds"
        action={
          <Picker size="sm" label="Risk level" value={level} onChange={setLevel} options={[["ALL", "Every level"], ...LEVELS.map(([id, label]) => [id.toUpperCase(), label])]} />
        }
      >
        {shown.length === 0 ? (
          <p className="px-5 py-16 text-center text-sm text-ink-2">{events.length ? "No inspections match these filters" : "No machine has presented a key yet"}</p>
        ) : (
          <ul className="divide-y divide-line">
            {(all ? shown : shown.slice(0, FIRST)).map((e) => {
              const verdict = verdictOf(e.action);
              return (
                <li key={e._id}>
                  <button type="button" onClick={() => setOpen(e)} className="grid w-full grid-cols-[1fr_auto] items-center gap-x-5 gap-y-1 px-5 py-3 text-left text-sm transition-colors hover:bg-raised/50 md:grid-cols-[13rem_1fr_6rem_3rem]">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{e.machineName}</span>
                      <time className="block text-[13px] text-ink-3 tabular-nums">{formatTime(e.timestamp)}</time>
                    </span>
                    <span className="order-last col-span-2 min-w-0 truncate text-[13px] text-ink-2 md:order-none md:col-span-1">
                      {e.signals.length ? e.signals.map((s) => signalLabel(s.signal)).join(", ") : "Within its baseline"}
                    </span>
                    <span className="hidden md:block"><Status tone={verdict.tone}>{verdict.word}</Status></span>
                    <span className={cn("text-right text-[15px] tabular-nums", e.riskScore >= 50 ? "text-ink" : "text-ink-3")}>{e.riskScore}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {shown.length > FIRST && <div className="border-t border-line p-2"><Button variant="quiet" className="w-full" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${shown.length}`}</Button></div>}
      </Panel>

      <Panel title="Most frequent signals" note="Select one to filter the list">
        {topSignals.length === 0 ? <p className="px-5 py-8 text-sm text-ink-3">No signal has fired yet</p> : (
          <ul className="p-3">
            {topSignals.map((s) => (
              <li key={s.signal}>
                <button type="button" aria-pressed={signal === s.signal} onClick={() => setSignal(signal === s.signal ? "" : s.signal)} className={cn("w-full rounded-lg px-2 py-2 text-left text-sm transition-colors hover:bg-raised/60", signal === s.signal && "bg-raised")}>
                  <span className="flex justify-between gap-3"><span className="truncate">{signalLabel(s.signal)}</span><span className="text-ink-2 tabular-nums">{s.count}</span></span>
                  <span className="mt-2 block h-1 rounded-full bg-raised"><span className={cn("block h-full rounded-full", signal === s.signal ? "bg-signal" : "bg-ink-3")} style={{ width: `${(s.count / most) * 100}%` }} /></span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {open && <EventModal event={open} canAct={canAct} isAdmin={isAdmin} onContain={onContain} onClose={() => setOpen(null)} />}
    </div>
  );
}

function EventModal({ event: e, canAct, isAdmin, onContain, onClose }) {
  const added = e.signals.reduce((sum, s) => sum + s.weight, 0);
  const key = e.apiKey;
  const quarantined = key?.status === "QUARANTINED";
  const facts = [["Time", formatTime(e.timestamp)], ["Request", `${e.requestMethod || ""} ${e.requestPath || "not recorded"}`], ["Address", e.clientIP || "not recorded"], ["Client", e.userAgent || "not recorded"]];
  return (
    <Modal title={e.machineName} onClose={onClose} className="max-w-xl">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Face seed={key?._id || e.machineName} className="size-14" />
          <p className="text-[40px] leading-none font-medium tabular-nums">{e.riskScore}<span className="text-base text-ink-3">/100</span></p>
        </div>
        <Stamp action={e.action} />
      </div>
      <SignalLedger signals={e.signals} />
      {added > 100 && <p className="mt-3 text-[13px] text-ink-3">The signals add up to {added}. Scores stop at 100.</p>}
      <dl className="mt-5 space-y-2 border-t border-line pt-5 text-sm">
        {facts.map(([label, value]) => <div key={label} className="grid grid-cols-[5rem_1fr] gap-3"><dt className="text-ink-3">{label}</dt><dd className="min-w-0 break-words">{value}</dd></div>)}
        <div className="grid grid-cols-[5rem_1fr] gap-3"><dt className="text-ink-3">Scopes</dt><dd className="flex flex-wrap gap-1">{e.requestedScopes?.map((s) => <Scope key={s}>{s}</Scope>)}</dd></div>
      </dl>
      {key && (quarantined ? isAdmin : canAct) && (
        <div className="mt-6 flex justify-end">
          <Button variant={quarantined ? "primary" : "danger"} onClick={() => { onClose(); onContain(key._id, e.machineName, quarantined); }}>{quarantined ? "Release machine" : "Quarantine machine"}</Button>
        </div>
      )}
    </Modal>
  );
}
