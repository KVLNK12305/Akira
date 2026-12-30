import { useState } from "react";
import { Check, Copy, LayoutGrid, Rows3 } from "lucide-react";
import api from "../../api/axios";
import { Figure } from "../../components/UI/Figure";
import { Modal } from "../../components/UI/Modal";
import { Button, Face, Field, Mrz, Panel, Scope, Status, inputClass } from "../../components/UI/kit";
import { SegmentedControl } from "../../components/library/SegmentedControl";
import { TiltCard } from "../../components/library/TiltCard";
import { PassportCard } from "../../components/PassportCard";
import { cn } from "../../lib/cn";
import { formatTime } from "../../lib/audit";

const SCOPE_GROUPS = [
  ["Payments", ["payment:initiate", "payment:authorize", "payment:settle", "refund:process"]],
  ["Ledger and data", ["ledger:read", "ledger:write", "read:data", "write:data", "delete:data"]],
  ["AI agents over MCP", ["mcp:nhi:read", "mcp:risk:read", "mcp:audit:read", "mcp:baseline:read", "mcp:forensics:read", "mcp:simulation:execute"]],
];

const toneOf = (key) => (key.status === "QUARANTINED" ? "deny" : key.riskScore >= 50 ? "hold" : key.status === "ACTIVE" ? "clear" : "muted");
const statusOf = (key) => ({ ACTIVE: "Active", QUARANTINED: "Quarantined", SUSPENDED: "Suspended", REVOKED: "Revoked" })[key.status] || key.status;

export function KeysPanel({ user, isAdmin, keys, notify, confirm, intent, onRequestAccess, onGenerateKey, onRefresh }) {
  const [issuing, setIssuing] = useState(intent?.type === "issue");
  const [secret, setSecret] = useState(null);
  const [openId, setOpenId] = useState(intent?.type === "machine" ? intent.id : null);
  const [view, setView] = useState(keys.length > 12 ? "table" : "cards");
  const canWrite = user?.role !== "Auditor";
  const open = keys.find((k) => k.id === openId);

  const quarantined = keys.filter((k) => k.status === "QUARANTINED").length;
  const highest = keys.reduce((max, k) => Math.max(max, k.riskScore || 0), 0);
  const fail = (err, fallback) => notify(err.response?.data?.error || fallback, "error");

  const issue = async (name, scopes, drills) => {
    try {
      const value = await onGenerateKey(name, scopes, drills);
      setIssuing(false);
      setSecret({ value, name });
    } catch (err) {
      fail(err, "The key could not be issued");
    }
  };

  const rotate = (key) => {
    setOpenId(null);
    confirm({
      title: `Rotate ${key.name}`,
      message: "The current key stops working immediately. You will see the new one once.",
      confirmLabel: "Rotate key",
      isDestructive: true,
      onConfirm: async () => {
        try {
          const { data } = await api.post(`/keys/${key.id}/rotate`);
          setSecret({ value: data.newApiKey, name: key.name });
          onRefresh();
        } catch (err) {
          fail(err, "The key could not be rotated");
        }
      },
    });
  };

  const remove = (key) => {
    setOpenId(null);
    confirm({
      title: `Delete ${key.name}`,
      message: "The credential is removed from the vault. This cannot be undone.",
      confirmLabel: "Delete key",
      isDestructive: true,
      onConfirm: async () => {
        try {
          await api.delete(`/keys/${key.id}`);
          notify(`${key.name} deleted`);
          onRefresh();
        } catch (err) {
          fail(err, "The key could not be deleted");
        }
      },
    });
  };

  return (
    <div className="space-y-6">
      <dl className="grid grid-cols-3 divide-x divide-line rounded-xl border border-line bg-card">
        {[["Identities", keys.length], ["Quarantined", quarantined], ["Highest risk", highest]].map(([label, value]) => (
          <div key={label} className="px-4 py-4 sm:px-5">
            <dt className="text-[13px] text-ink-2">{label}</dt>
            <dd className="mt-2 text-[28px] leading-none heading tabular-nums"><Figure value={value} /></dd>
          </div>
        ))}
      </dl>

      {secret && <SecretCard {...secret} onDone={() => setSecret(null)} />}

      <Panel
        title="Credentials"
        note="Select a machine to open its passport"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl label="View" options={[["cards", "Passports", LayoutGrid], ["table", "Table", Rows3]]} value={view} onChange={setView} />
            {!isAdmin && <Button onClick={onRequestAccess}>Request access</Button>}
            {canWrite && <Button variant="primary" onClick={() => setIssuing(true)}>Issue key</Button>}
          </div>
        }
      >
        {keys.length === 0 ? (
          <div className="px-5 py-16 text-center">
            <p className="font-medium">No machines yet</p>
            <p className="mt-1 text-sm text-ink-2">Issue a key to give your first service an identity.</p>
          </div>
        ) : view === "cards" ? (
          <ul className="grid gap-5 p-5 sm:grid-cols-2 xl:grid-cols-3">
            {keys.map((k) => (
              <li key={k.id}>
                <button type="button" data-key={k.name} onClick={() => setOpenId(k.id)} className="block w-full rounded-xl text-left">
                  <TiltCard><PassportCard
                    name={k.name}
                    seed={k.fingerprint}
                    id={k.id}
                    issued={k.createdAt}
                    facts={[["Scopes", k.scopes.join(" ")], ["Issued", formatTime(k.createdAt)]]}
                    stamp={k.status === "QUARANTINED" ? "CONTAINED" : undefined}
                  /></TiltCard>
                  <span className="mt-3 flex items-center justify-between gap-3 px-1">
                    <Status tone={toneOf(k)}>{statusOf(k)}</Status>
                    <span className="flex items-center gap-2.5 text-[13px] text-ink-2">Risk <RiskBar score={k.riskScore || 0} /></span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="custom-scrollbar overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="text-[13px] text-ink-3">
                <tr>{["Machine", "Status", "Risk", "Scopes", "Issued"].map((h) => <th key={h} className="px-5 py-3 font-normal">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-line border-t border-line">
                {keys.map((k) => (
                  <tr key={k.id} onClick={() => setOpenId(k.id)} className="cursor-pointer transition-colors hover:bg-raised/50">
                    <td className="px-5 py-3">
                      <button type="button" className="flex items-center gap-3 text-left" onClick={(e) => { e.stopPropagation(); setOpenId(k.id); }}>
                        <Face seed={k.fingerprint} className="size-9" />
                        <span>
                          <span className="block font-medium whitespace-nowrap">{k.name}</span>
                          <span className="block font-mono text-xs text-ink-3">{k.fingerprint?.slice(0, 12)}</span>
                        </span>
                      </button>
                    </td>
                    <td className="px-5 py-3"><Status tone={toneOf(k)}>{statusOf(k)}</Status></td>
                    <td className="px-5 py-3"><RiskBar score={k.riskScore || 0} /></td>
                    <td className="px-5 py-3"><span className="flex flex-wrap gap-1">{k.scopes.map((s) => <Scope key={s}>{s}</Scope>)}</span></td>
                    <td className="px-5 py-3 text-[13px] whitespace-nowrap text-ink-2 tabular-nums">{formatTime(k.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {issuing && <IssueModal onIssue={issue} onClose={() => setIssuing(false)} />}
      {open && (
        <Modal title="Machine passport" onClose={() => setOpenId(null)} className="max-w-2xl">
          <Passport identity={open} />
          {open.quarantineReason && <p className="mt-4 rounded-lg border border-deny/30 px-3 py-2.5 text-sm text-ink-2"><span className="text-deny">Quarantined. </span>{open.quarantineReason}</p>}
          {canWrite && (
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="danger" onClick={() => remove(open)}>Delete key</Button>
              <Button onClick={() => rotate(open)}>Rotate key</Button>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

function RiskBar({ score }) {
  return (
    <span className="inline-flex items-center gap-2.5 tabular-nums">
      <span className="h-1.5 w-16 overflow-hidden rounded-full bg-raised"><span className="block h-full rounded-full" style={{ width: `${score}%`, background: score >= 75 ? "var(--color-deny)" : score >= 50 ? "var(--color-hold)" : "var(--color-ink-3)" }} /></span>
      <span className="w-7 text-right text-ink">{score}</span>
    </span>
  );
}

function Passport({ identity: k }) {
  const rows = [["Name", k.name], ["Status", statusOf(k)], ["Risk", `${k.riskScore}/100`], ["Issued", formatTime(k.createdAt)], ["Owner", k.owner?.username || "You"]];
  return (
    <div className="overflow-hidden rounded-lg bg-paper text-floor">
      <div className="flex justify-between border-b border-floor/70 px-5 py-3 text-sm font-semibold"><span>Machine passport</span><span>AKR</span></div>
      <div className="grid gap-5 p-5 sm:grid-cols-[8.5rem_1fr]">
        <Face seed={k.fingerprint} className="size-[8.5rem] bg-[#d7d3c5]" />
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
          {rows.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-[#625e50]">{label}</dt>
              <dd className="truncate font-mono text-[13px] font-medium" title={value}>{value}</dd>
            </div>
          ))}
          <div className="col-span-2">
            <dt className="text-xs text-[#625e50]">Scopes</dt>
            <dd className="font-mono text-[13px] font-medium">{k.scopes.join(" ")}</dd>
          </div>
        </dl>
      </div>
      <Mrz name={k.name} id={k.id} issued={k.createdAt} className="bg-[#dedacc] px-5 py-3 text-[clamp(8px,2.15vw,20px)] font-medium" />
    </div>
  );
}

function SecretCard({ value, name, onDone }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setCopied(true); } catch { setCopied(false); }
  };
  return (
    <section className="animate-fade-in rounded-xl border border-signal/60 bg-card p-5">
      <h3 className="font-medium">Copy the key for {name}</h3>
      <p className="mt-1 text-sm text-ink-2">This is the only time it is shown. AKIRA keeps an encrypted copy and a fingerprint.</p>
      <code className="mt-4 block rounded-lg border border-line bg-floor p-3 font-mono text-sm break-all select-all">{value}</code>
      <div className="mt-4 flex gap-2">
        <Button variant="primary" onClick={copy}>{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? "Copied" : "Copy key"}</Button>
        <Button variant="quiet" onClick={onDone}>I have stored it</Button>
      </div>
    </section>
  );
}

function IssueModal({ onIssue, onClose }) {
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState([]);
  const [drills, setDrills] = useState(false);
  const [busy, setBusy] = useState(false);
  const toggle = (s) => setScopes((now) => (now.includes(s) ? now.filter((x) => x !== s) : [...now, s]));
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    await onIssue(name.trim(), scopes, drills);
    setBusy(false);
  };
  return (
    <Modal title="Issue a key" note="Grant only what this machine needs. The key lasts 30 days." onClose={onClose} className="max-w-lg">
      <form onSubmit={submit} className="space-y-5">
        <Field label="Machine name">
          <input autoFocus required maxLength={60} pattern="[A-Za-z0-9_][A-Za-z0-9_ .:\-]*" title="Letters, numbers, spaces, dots, colons, dashes and underscores" value={name} onChange={(e) => setName(e.target.value)} placeholder="Settlement-Worker" className={inputClass} />
        </Field>
        {SCOPE_GROUPS.map(([label, items]) => (
          <fieldset key={label}>
            <legend className="mb-2 text-[13px] text-ink-2">{label}</legend>
            <div className="flex flex-wrap gap-2">
              {items.map((s) => {
                const on = scopes.includes(s);
                return (
                  <button key={s} type="button" aria-pressed={on} onClick={() => toggle(s)} className={cn("rounded-md border px-2.5 py-1.5 font-mono text-xs transition-colors", on ? "border-signal bg-signal/10 text-signal" : "border-line bg-raised text-ink-2 hover:border-line-strong")}>
                    {s}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))}
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" checked={drills} onChange={(e) => setDrills(e.target.checked)} className="mt-0.5 size-4 accent-signal" />
          <span>Allow attack drills<span className="mt-0.5 block text-[13px] leading-5 text-ink-2">A drill can quarantine the machine, so leave this off for real services</span></span>
        </label>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy || !name.trim() || !scopes.length}>Issue key</Button>
        </div>
      </form>
    </Modal>
  );
}
