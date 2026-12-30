import { useCallback, useEffect, useState } from "react";
import { Download } from "lucide-react";
import api from "../../api/axios";
import { Modal } from "../../components/UI/Modal";
import { Button, Panel, Status, inputClass } from "../../components/UI/kit";
import { cn } from "../../lib/cn";
import { actionLabel, describe, exportLedger, formatTime } from "../../lib/audit";

const FORMATS = [
  ["pdf", "PDF report", "Formatted for people, with the chain check on page one"],
  ["json", "JSON", "Every field, with a signature over the whole export"],
  ["base64", "Base64", "The same JSON, encoded for transport. Not encrypted"],
];
const REASONS = { SIGNATURE_MISMATCH: "its signature does not match its contents", CHAIN_BREAK: "it does not link to the entry before it", SEQUENCE_GAP: "an entry before it is missing", TRUNCATED: "newer entries have been removed", HEAD_MISSING: "the signed record of the newest entry is gone", HEAD_FORGED: "the signed record of the newest entry was altered" };
const isDenial = (action = "") => /DENIED|QUARANTINED|FAILED|BLOCKED/.test(action);

export function LedgerPanel({ logs, notify, onRefresh }) {
  const [search, setSearch] = useState("");
  const [chain, setChain] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [busy, setBusy] = useState("");

  const verify = useCallback(async () => {
    setChain(null);
    try {
      const { data } = await api.get("/v1/mcp/audit/verify-chain");
      setChain(data.error ? { failed: true } : data);
    } catch {
      setChain({ failed: true });
    }
  }, []);
  useEffect(() => { verify(); }, [verify]);

  const needle = search.toLowerCase();
  const shown = logs.filter((l) => `${actionLabel(l.action)} ${describe(l)}`.toLowerCase().includes(needle));
  const first = chain?.issues?.[0];

  const run = async (format) => {
    setBusy(format);
    try {
      await exportLedger(format);
      notify("Export saved");
      setExporting(false);
      onRefresh();
    } catch (err) {
      notify(err.response?.data?.error || "The export failed", "error");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="space-y-6">
      <section className={cn("flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card p-5", chain && !chain.failed && !chain.valid ? "border-deny/40" : "border-line")} aria-live="polite">
        <div>
          {!chain && <Status>Checking the chain</Status>}
          {chain?.failed && <Status tone="hold">The chain could not be checked</Status>}
          {chain?.valid && <Status tone="clear">Chain verified</Status>}
          {chain && !chain.failed && !chain.valid && <Status tone="deny">Chain check failed</Status>}
          <p className="mt-1.5 text-sm text-ink-2">
            {chain?.valid && `${chain.count.toLocaleString("en-US")} entries recomputed and matched, just now`}
            {first && `${chain.invalidCount} of ${chain.count} entries did not verify. The first is entry ${first.seq}: ${REASONS[first.reason] || first.reason}`}
            {(!chain || chain.failed) && "Recomputes every signature and link on the server"}
          </p>
        </div>
        <Button onClick={verify} disabled={!chain}>Verify again</Button>
      </section>

      <Panel>
        <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row">
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search events" aria-label="Search events" className={cn(inputClass, "sm:max-w-sm")} />
          <Button className="sm:ml-auto" onClick={() => setExporting(true)}><Download size={16} strokeWidth={1.5} />Export</Button>
        </div>
        {shown.length === 0 ? (
          <p className="px-5 py-16 text-center text-sm text-ink-2">{logs.length ? "No events match that search" : "Nothing recorded for your account yet"}</p>
        ) : (
          <ul className="divide-y divide-line">
            {shown.map((log, i) => (
              <li key={log._id} className="grid gap-x-6 gap-y-1 px-5 py-3 text-sm md:grid-cols-[3rem_13rem_15rem_1fr] md:items-baseline">
                <span className="relative hidden items-center gap-2.5 self-stretch font-mono text-xs text-ink-3 tabular-nums md:flex">
                  {/* The line stops when a search or filter hides neighbours, because then they are not adjacent links. */}
                  {shown[i + 1]?.sequenceNumber === log.sequenceNumber - 1 && <span className="absolute top-1/2 left-[3.5px] h-[calc(100%+1.5rem)] w-px bg-line-strong" />}
                  <span className={cn("relative size-2 shrink-0 rounded-full", isDenial(log.action) ? "bg-deny" : "bg-ink-3")} />{log.sequenceNumber}
                </span>
                <time className="text-[13px] text-ink-3 tabular-nums">{formatTime(log.timestamp)}</time>
                <span className={isDenial(log.action) ? "text-deny" : "text-ink"}>{actionLabel(log.action)}</span>
                <span className="min-w-0 break-words text-ink-2">{describe(log)}</span>
              </li>
            ))}
          </ul>
        )}
        {logs.length >= 50 && <p className="border-t border-line px-5 py-3 text-[13px] text-ink-3">Showing your latest 50 events. Export for the full history.</p>}
      </Panel>

      {exporting && (
        <Modal title="Export the ledger" note="Each export is signed and records its own chain check." onClose={() => setExporting(false)}>
          <div className="space-y-2">
            {FORMATS.map(([id, name, note]) => (
              <button key={id} type="button" disabled={!!busy} onClick={() => run(id)} className="flex w-full items-center justify-between gap-4 rounded-lg border border-line bg-raised px-4 py-3 text-left transition-colors hover:border-line-strong disabled:opacity-60">
                <span><span className="block text-sm font-medium">{name}</span><span className="mt-0.5 block text-[13px] text-ink-2">{note}</span></span>
                {busy === id ? <span className="text-[13px] text-ink-2">Preparing</span> : <Download size={16} strokeWidth={1.5} className="text-ink-3" />}
              </button>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}
