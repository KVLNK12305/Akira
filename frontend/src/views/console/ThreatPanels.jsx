import { useState } from "react";
import api from "../../api/axios";
import { Figure } from "../../components/UI/Figure";
import { Picker } from "../../components/UI/Picker";
import { Modal } from "../../components/UI/Modal";
import { Button, Face, Field, Panel, Scope, Stamp, Status, inputClass } from "../../components/UI/kit";
import { cn } from "../../lib/cn";
import { formatTime } from "../../lib/audit";
import { signalLabel } from "../../lib/passport";

/* What each scenario sends. These mirror executeSimulationAttack() on the server; the verdict is never predicted here. */
const SCENARIOS = [
  { id: "PAYMENT_EXFILTRATION", name: "Bulk settlement", body: "120 settlements worth 85,000 from an unfamiliar address and client", sends: "POST /payment/settle-bulk from 198.51.100.77" },
  { id: "UNAUTHORIZED_REFUND", name: "Refund hijack", body: "An 89,000 refund sent from a Tor exit range", sends: "POST /payment/refund from 185.220.101.5" },
  { id: "IMPOSSIBLE_TRAVEL", name: "Impossible travel", body: "The same key appears in Tokyo straight after its usual location", sends: "POST /payment/charge from 203.0.113.88" },
  { id: "COMPROMISED_KEY_BREACH", name: "Leaked key", body: "The key turns up in a breach feed, then is used from Tor", sends: "POST /payment/settle from 185.220.101.45" },
];

export function SignalLedger({ signals }) {
  if (!signals.length) return <p className="mt-5 text-sm text-ink-2">Nothing deviated from this machine's baseline.</p>;
  return (
    <ul className="mt-5 divide-y divide-line border-y border-line text-sm">
      {signals.map((s) => (
        <li key={s.signal} className="grid grid-cols-[1fr_5rem_2.5rem] items-center gap-4 py-2.5">
          <span>{signalLabel(s.signal)}</span>
          <span className="h-1 rounded-full bg-raised"><span className="block h-full rounded-full bg-signal" style={{ width: `${Math.min(s.weight * 2, 100)}%` }} /></span>
          <span className="text-right tabular-nums">+{s.weight}</span>
        </li>
      ))}
    </ul>
  );
}

export function DrillPanel({ keys, canAct, confirm, notify, onDone }) {
  const targets = keys.filter((k) => k.status === "ACTIVE" && k.simulationEligible);
  const [chosen, setChosen] = useState("");
  const [scenarioId, setScenario] = useState(SCENARIOS[0].id);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const scenario = SCENARIOS.find((s) => s.id === scenarioId);
  const target = targets.find((k) => k.id === chosen);

  const run = () => confirm({
    title: `Run ${scenario.name.toLowerCase()} on ${target.name}`,
    message: "This is scored for real. If the verdict is critical, the machine is quarantined until an administrator releases it.",
    confirmLabel: "Run drill",
    isDestructive: true,
    onConfirm: async () => {
      setBusy(true);
      setResult(null);
      try {
        const { data } = await api.post("/v1/risk/simulate-attack", { keyId: target.id, attackScenario: scenario.id });
        setResult(data);
        onDone();
      } catch (err) {
        notify(err.response?.data?.error || "The drill could not run", "error");
      }
      setBusy(false);
    },
  });

  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Panel title="Stage an attack" note="The request is synthetic. The scoring and the quarantine are not">
        <div className="space-y-5 p-5">
          <Field label="Target machine">
            <Picker label="Target machine" placeholder="Choose a machine" value={target ? chosen : ""} onChange={setChosen} options={targets.map((k) => [k.id, k.name])} />
          </Field>
          {!targets.length && <p className="text-[13px] leading-5 text-ink-2">No active machine allows drills. Issue a key with drills allowed to get a target.</p>}
          <div role="radiogroup" aria-label="Scenario" className="space-y-2">
            {SCENARIOS.map((s) => (
              <button key={s.id} type="button" role="radio" aria-checked={s.id === scenarioId} onClick={() => setScenario(s.id)} className={cn("block w-full rounded-lg border px-4 py-3 text-left transition-colors", s.id === scenarioId ? "border-signal bg-raised" : "border-line hover:border-line-strong")}>
                <span className="block text-sm font-medium">{s.name}</span>
                <span className="mt-0.5 block text-[13px] leading-5 text-ink-2">{s.body}</span>
                <span className="mt-1.5 block font-mono text-xs break-words text-ink-3">{s.sends}</span>
              </button>
            ))}
          </div>
          <Button variant="primary" className="w-full" disabled={!target || !canAct || busy} onClick={run}>{busy ? "Scoring" : "Run drill"}</Button>
          {!canAct && <p className="text-[13px] text-ink-3">Auditors can read results but not run drills.</p>}
        </div>
      </Panel>
      <Panel title="Verdict" className="min-h-72">
        {result ? (
          <div className="animate-fade-in p-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="font-medium">{result.targetMachine}</p>
                <p className="mt-2 text-[40px] leading-none font-medium tabular-nums"><Figure value={result.assessment.riskScore} /><span className="text-base text-ink-3">/100</span></p>
              </div>
              <Stamp action={result.assessment.action} />
            </div>
            <SignalLedger signals={result.assessment.signals} />
            {result.assessment.action === "CONTAINED" && <p className="mt-4 text-sm text-ink-2">The machine is now in quarantine. An administrator can release it from Baselines.</p>}
          </div>
        ) : <p className="px-5 py-24 text-center text-sm text-ink-3">{busy ? "The engine is scoring the request" : "The engine's answer appears here"}</p>}
      </Panel>
    </div>
  );
}

export function BaselinesPanel({ profiles, canAct, isAdmin, onContain }) {
  const [openId, setOpenId] = useState(null);
  const open = profiles.find((p) => p._id === openId);
  if (!profiles.length) return <Panel><p className="px-5 py-16 text-center text-sm text-ink-2">A baseline starts with a machine's first request</p></Panel>;
  return (
    <Panel title="Learned behaviour" note="Deviation from these is what costs a machine points">
      <ul className="divide-y divide-line">
        {profiles.map((p) => {
          const quarantined = p.apiKey?.status === "QUARANTINED";
          return (
            <li key={p._id} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-3">
              <button type="button" onClick={() => setOpenId(p._id)} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left">
                <Face seed={p.apiKey?._id || p.machineName} className="size-9" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{p.machineName}</span>
                  <span className="block truncate text-[13px] text-ink-3">
                    {p.baselineEstablished ? `${p.totalRequests} requests from ${p.knownIPs.length} ${p.knownIPs.length === 1 ? "address" : "addresses"}` : `Learning, ${p.learningWindowRequests} of ${p.learningThreshold} requests`}
                  </span>
                </span>
              </button>
              {p.apiKey ? <Status tone={quarantined ? "deny" : "clear"}>{quarantined ? "Quarantined" : "Active"}</Status> : <Status>Key deleted</Status>}
              {p.apiKey && (quarantined ? isAdmin : canAct) && <Button size="sm" className="w-28" variant={quarantined ? "primary" : "secondary"} onClick={() => onContain(p.apiKey._id, p.machineName, quarantined)}>{quarantined ? "Release" : "Quarantine"}</Button>}
            </li>
          );
        })}
      </ul>
      {open && <BaselineModal profile={open} onClose={() => setOpenId(null)} />}
    </Panel>
  );
}

function BaselineModal({ profile: p, onClose }) {
  const peak = Math.max(...p.hourlyDistribution, 1);
  const list = (items) => (items?.length ? items.map((i) => <Scope key={i}>{i}</Scope>) : <span className="text-ink-3">None yet</span>);
  const places = [...new Set(p.knownLocations.map((l) => [l.city, l.country].filter(Boolean).join(", ")))];
  const rows = [["Addresses", p.knownIPs], ["Places", places], ["Routes", p.knownEndpoints], ["Scopes", p.typicalScopes]];
  return (
    <Modal title={p.machineName} note={`Last seen ${formatTime(p.lastSeen)}`} onClose={onClose} className="max-w-xl">
      <p className="mb-3 text-[13px] text-ink-2">Requests by hour, UTC</p>
      <div className="flex h-24 items-end gap-1" role="img" aria-label={`Busiest hour has ${peak} requests`}>
        {p.hourlyDistribution.map((n, h) => <span key={h} title={`${h}:00, ${n} requests`} className={cn("flex-1 rounded-t-sm", n ? "bg-signal" : "bg-raised")} style={{ height: n ? `${Math.max((n / peak) * 100, 6)}%` : "2px" }} />)}
      </div>
      <div className="mt-2 flex justify-between font-mono text-xs text-ink-3"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div>
      <dl className="mt-6 space-y-3 border-t border-line pt-5 text-sm">
        {rows.map(([label, items]) => <div key={label} className="grid grid-cols-[5.5rem_1fr] gap-3"><dt className="text-ink-3">{label}</dt><dd className="flex min-w-0 flex-wrap gap-1 break-all">{list(items)}</dd></div>)}
        <div className="grid grid-cols-[5.5rem_1fr] gap-3"><dt className="text-ink-3">Violations</dt><dd className="tabular-nums">{p.violationCount}</dd></div>
      </dl>
    </Modal>
  );
}

const POLICY_SCOPES = ["payment:initiate", "payment:authorize", "payment:settle", "refund:process", "ledger:read", "ledger:write", "read:data", "write:data", "delete:data"];
const POLICY_SIGNALS = ["IP_DEVIATION", "SCOPE_ESCALATION", "VELOCITY_SPIKE", "TIME_ANOMALY", "NEW_IDENTITY", "FAILED_ATTESTATION", "EXPIRED_CREDENTIAL", "HIGH_VALUE_SCOPE"];

export function PoliciesPanel({ policies, canAct, confirm, notify, onChange }) {
  const [creating, setCreating] = useState(false);
  const act = async (call, done) => {
    try { await call(); notify(done); return true; }
    catch (err) { notify(err.response?.data?.error || "The policy could not be changed", "error"); return false; }
    finally { onChange(); }
  };
  const remove = (p) => confirm({
    title: `Delete ${p.name}`,
    message: "Requests it would have contained fall back to the standard score threshold.",
    confirmLabel: "Delete policy",
    isDestructive: true,
    onConfirm: () => act(() => api.delete(`/v1/policies/${p._id}`), "Policy deleted"),
  });
  const describe = ({ scopes, signals, riskThreshold }) => [
    `Score ${riskThreshold} or more`,
    scopes?.length && `with ${scopes.join(" or ")}`,
    signals?.length && `showing ${signals.map((s) => signalLabel(s).toLowerCase()).join(" or ")}`,
  ].filter(Boolean).join(", ");

  return (
    <Panel title="Containment policies" note="A match contains the machine even below the critical score" action={canAct && <Button variant="primary" onClick={() => setCreating(true)}>New policy</Button>}>
      {policies.length === 0 ? <p className="px-5 py-16 text-center text-sm text-ink-2">No policies yet. Only the standard thresholds apply</p> : (
        <ul className="divide-y divide-line">
          {policies.map((p) => (
            <li key={p._id} className="flex flex-wrap items-center gap-4 px-5 py-4">
              <div className="min-w-0 flex-1 basis-64">
                <p className="text-sm font-medium">{p.name}</p>
                <p className="mt-1 text-[13px] leading-5 text-ink-2">{describe(p.conditions)}</p>
              </div>
              <Status tone={p.enabled ? "clear" : "muted"}>{p.enabled ? "On" : "Off"}</Status>
              {canAct && (
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => act(() => api.put(`/v1/policies/${p._id}`, { enabled: !p.enabled }), p.enabled ? "Policy turned off" : "Policy turned on")}>{p.enabled ? "Turn off" : "Turn on"}</Button>
                  <Button size="sm" variant="danger" onClick={() => remove(p)}>Delete</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {creating && <PolicyModal onClose={() => setCreating(false)} onCreate={async (body) => { if (await act(() => api.post("/v1/policies", body), "Policy created")) setCreating(false); }} />}
    </Panel>
  );
}

function PolicyModal({ onCreate, onClose }) {
  const [name, setName] = useState("");
  const [riskThreshold, setThreshold] = useState(50);
  const [scopes, setScopes] = useState([]);
  const [signals, setSignals] = useState([]);
  const [busy, setBusy] = useState(false);
  const chips = (label, all, picked, setPicked, text = (x) => x) => (
    <fieldset>
      <legend className="mb-2 text-[13px] text-ink-2">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {all.map((x) => {
          const on = picked.includes(x);
          return <button key={x} type="button" aria-pressed={on} onClick={() => setPicked(on ? picked.filter((y) => y !== x) : [...picked, x])} className={cn("rounded-md border px-2.5 py-1.5 text-xs transition-colors", on ? "border-signal bg-signal/10 text-signal" : "border-line bg-raised text-ink-2 hover:border-line-strong")}>{text(x)}</button>;
        })}
      </div>
    </fieldset>
  );
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    await onCreate({ name: name.trim(), conditions: { scopes, signals, riskThreshold } });
    setBusy(false);
  };
  return (
    <Modal title="New policy" note="Leave scopes or signals empty to match any." onClose={onClose} className="max-w-lg">
      <form onSubmit={submit} className="space-y-5">
        <Field label="Name"><input autoFocus required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Settlements from new addresses" className={inputClass} /></Field>
        <Field label={`Contain at a score of ${riskThreshold} or more`}><input type="range" min="0" max="100" step="5" value={riskThreshold} onChange={(e) => setThreshold(Number(e.target.value))} className="w-full accent-signal" /></Field>
        {riskThreshold === 0 && !scopes.length && !signals.length && <p className="text-sm text-deny">This would contain every machine on its next request.</p>}
        {chips("Scopes", POLICY_SCOPES, scopes, setScopes)}
        {chips("Signals", POLICY_SIGNALS, signals, setSignals, signalLabel)}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy || !name.trim()}>Create policy</Button>
        </div>
      </form>
    </Modal>
  );
}
