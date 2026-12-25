import { useEffect, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import api from "../../api/axios";
import { BorderBeam } from "../../components/library/BorderBeam";
import { Button, Face, Field, Mrz, Panel, Scope, Stamp, inputClass } from "../../components/UI/kit";
import { cn } from "../../lib/cn";

const STAGES = { TRANSPORT: "Received", PROTOCOL: "Format", SECURITY: "Fingerprint", IDENTITY: "Lookup", SUCCESS: "Result", DENIED: "Result" };
const GATES = [["TRANSPORT", "Received", "Did it arrive intact"], ["PROTOCOL", "Format", "Does it start with akira_"], ["SECURITY", "Fingerprint", "SHA-256 of the key"], ["IDENTITY", "Lookup", "Is it in the vault"], ["RESULT", "Result", "Cleared or refused"]];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function HandshakePanel() {
  const [key, setKey] = useState("");
  const [encoded, setEncoded] = useState(false);
  const [steps, setSteps] = useState([]);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const run = async (e) => {
    e.preventDefault();
    setBusy(true);
    setSteps([]);
    setResult(null);
    let trail = [];
    let outcome;
    try {
      const payload = encoded ? btoa(key.trim()) : key.trim();
      const { data } = await api.post("/v1/nhi-validate", { key: payload, isBase64: encoded });
      trail = data.steps;
      outcome = { identity: data.identity };
    } catch (err) {
      trail = err.response?.data?.steps || [];
      outcome = { error: err.response?.data?.error || (err.name === "InvalidCharacterError" ? "The key contains characters that cannot be encoded" : "The gateway did not respond") };
    }
    for (const step of trail) {
      if (!alive.current) return;
      setSteps((now) => [...now, step]);
      await wait(280);
    }
    if (!alive.current) return;
    setResult(outcome);
    setBusy(false);
  };

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1fr_1.3fr]">
      <Panel title="Present a key" note="It is checked and then discarded">
        <form onSubmit={run} className="space-y-5 p-5">
          <Field label="Machine key" hint="Paste a key you saved when it was issued">
            <input type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} placeholder="akira_" className={cn(inputClass, "font-mono")} />
          </Field>
          <label className="flex items-center gap-3 text-sm text-ink-2">
            <input type="checkbox" checked={encoded} onChange={(e) => setEncoded(e.target.checked)} className="size-4 accent-signal" />
            Send it Base64 encoded
          </label>
          <Button type="submit" variant="primary" className="w-full" disabled={!key.trim() || busy}>{busy ? "Checking" : "Check this key"}</Button>
        </form>
      </Panel>

      <Panel title="Inspection" className="relative min-h-80">
        {busy && <BorderBeam />}
        <div aria-live="polite">
          <GateRail steps={steps} result={result} />
          {steps.length === 0 && !result && <p className="border-t border-line px-5 py-10 text-center text-sm text-ink-3">{busy ? "Contacting the gateway" : "Present a key and watch it walk through"}</p>}
          <ol className="divide-y divide-line border-t border-line empty:border-0">
            {steps.map((s, i) => (
              <li key={i} className="grid animate-fade-in gap-x-6 px-5 py-3 text-sm sm:grid-cols-[7rem_1fr]">
                <span className="text-ink-3">{STAGES[s.stage] || s.stage}</span>
                <span className={s.stage === "DENIED" ? "text-deny" : "text-ink"}>{s.msg.replace(/\.+$/, "")}</span>
              </li>
            ))}
          </ol>
          {result?.error && <p className="border-t border-line px-5 py-4 text-sm text-deny">{result.error}</p>}
          {result?.identity && (
            <div className="m-5 animate-fade-in overflow-hidden rounded-lg bg-paper text-floor">
              <div className="flex items-center gap-4 p-5">
                <Face seed={result.identity.id} className="size-16 bg-[#d7d3c5]" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-mono text-[15px] font-medium">{result.identity.name}</p>
                  <p className="mt-2 flex flex-wrap gap-1">{result.identity.scopes.map((s) => <Scope key={s}>{s}</Scope>)}</p>
                </div>
                <Stamp action="ALLOWED" className="hidden border-[#1f7a50]! text-[#1f7a50]! sm:inline-block" />
              </div>
              <Mrz name={result.identity.name} id={result.identity.id} issued={result.identity.createdAt} className="bg-[#dedacc] px-5 py-3 text-[clamp(8px,1.15vw,16px)] font-medium" />
            </div>
          )}
        </div>
      </Panel>
    </div>
  );
}

/** Five gates in a row. The line fills to the furthest gate the key has reached. */
function GateRail({ steps, result }) {
  const seen = steps.map((s) => GATES.findIndex(([id]) => id === s.stage || (id === "RESULT" && /SUCCESS|DENIED/.test(s.stage))));
  const at = result?.identity ? GATES.length - 1 : Math.max(-1, ...seen);
  const refused = !!result?.error;
  return (
    <ol className="relative grid grid-cols-5 px-2 py-8 sm:px-5">
      <span className="absolute top-[3.2rem] right-[10%] left-[10%] h-0.5 bg-raised" aria-hidden="true">
        <span className={cn("block h-full origin-left transition-transform duration-300 ease-gate", refused ? "bg-deny" : "bg-signal")} style={{ transform: `scaleX(${Math.max(at, 0) / (GATES.length - 1)})` }} />
      </span>
      {GATES.map(([id, label, note], i) => {
        const stopped = refused && i === Math.max(at, 0);
        const passed = i <= at && !stopped;
        return (
          <li key={id} className="relative flex flex-col items-center px-1 text-center">
            <span className={cn("flex size-10 items-center justify-center rounded-lg border-2 font-mono text-sm transition-colors duration-300", stopped ? "border-deny bg-deny text-floor" : passed ? "border-signal bg-signal text-floor" : "border-raised bg-card text-ink-3")}>
              {stopped ? <X size={18} strokeWidth={2} /> : passed ? <Check size={18} strokeWidth={2} /> : i + 1}
            </span>
            <span className={cn("mt-3 text-[11px] sm:text-sm", passed || stopped ? "text-ink" : "text-ink-2")}>{label}</span>
            <span className="mt-1 hidden text-xs leading-4 text-ink-3 sm:block">{note}</span>
          </li>
        );
      })}
    </ol>
  );
}
