import { useState } from "react";
import recording from "../data/verdicts.json";
import { Scope, Stamp } from "./UI/kit";
import { cn } from "../lib/cn";

const cases = recording.mcp;

/** The gateway currently serialises ObjectIds as {"0":"6","1":"b",...}. Rejoin them so the reply stays readable. */
const isSplitId = (v) => v && typeof v === "object" && Object.keys(v).length === 24 && Object.keys(v).every((k, i) => k === String(i));
const rejoin = (v) => {
  if (isSplitId(v)) return Object.values(v).join("");
  if (Array.isArray(v)) return v.map(rejoin);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, rejoin(x)]));
  return v;
};

const readable = (response) => {
  if (response.error) return { error: response.error };
  try { return rejoin(JSON.parse(response.result.content[0].text)); } catch { return response.result; }
};

export function McpLab() {
  const [id, setId] = useState(cases[0].id);
  const c = cases.find((x) => x.id === id);
  const denied = !!c.response.error;
  const block = "custom-scrollbar max-h-96 overflow-auto rounded-lg border border-line bg-floor p-4 font-mono text-[13px] leading-6 text-ink-2";
  return (
    <div className="rounded-xl border border-line bg-card">
      <div className="custom-scrollbar flex gap-1 overflow-x-auto border-b border-line p-2" role="tablist" aria-label="Recorded calls">
        {cases.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={x.id === id} onClick={() => setId(x.id)} className={cn("rounded-lg px-3 py-1.5 text-[13px] whitespace-nowrap transition-colors", x.id === id ? "bg-raised text-ink" : "text-ink-3 hover:text-ink")}>{x.title}</button>
        ))}
      </div>
      <div className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-md">
            <p className="text-[15px] leading-6">{c.summary}</p>
            <p className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-ink-3">Agent holds {c.scopes.map((s) => <Scope key={s}>{s}</Scope>)}</p>
          </div>
          <Stamp key={c.id} action={denied ? "CONTAINED" : "ALLOWED"} word={denied ? "Refused" : "Cleared"} />
        </div>
        <div className="mt-6 grid gap-5 xl:grid-cols-2">
          <div className="min-w-0"><h4 className="mb-2 text-[13px] text-ink-3">Request</h4><pre className={block} tabIndex={0}>{JSON.stringify(c.request, null, 2)}</pre></div>
          <div className="min-w-0"><h4 className="mb-2 text-[13px] text-ink-3">Reply</h4><pre className={block} tabIndex={0}>{JSON.stringify(readable(c.response), null, 2)}</pre></div>
        </div>
        <p className="mt-4 text-[13px] text-ink-2 tabular-nums">
          {c.callerRiskAfter > c.callerRiskBefore
            ? `The refusal raised the agent's own risk from ${c.callerRiskBefore} to ${c.callerRiskAfter}`
            : `The agent's own risk stayed at ${c.callerRiskAfter}`}
        </p>
      </div>
    </div>
  );
}
