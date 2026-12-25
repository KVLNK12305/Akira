import { useEffect, useState } from "react";
import { Link2, Link2Off, Trash2 } from "lucide-react";
import { cn } from "../lib/cn";
import { newKey, seal, verify } from "../lib/chain";

const START = ["Key issued to Checkout-Worker", "Checkout-Worker cleared, risk 0", "Checkout-Worker detained, risk 100", "3 live tokens revoked", "Administrators emailed"]
  .map((text, seq) => ({ seq, text }));

/** Visitors edit or delete an entry and watch real signatures stop matching. */
export function ChainDemo({ insider }) {
  const [state, setState] = useState(null);

  const apply = async (key, entries) => setState({ key, entries, faults: await verify(key, entries) });
  const reset = async () => {
    const key = await newKey();
    await apply(key, await seal(key, START));
  };
  useEffect(() => {
    if (!window.crypto?.subtle) return;
    let alive = true;
    (async () => {
      const key = await newKey();
      const entries = await seal(key, START);
      if (alive) setState({ key, entries, faults: entries.map(() => "") });
    })();
    return () => { alive = false; };
  }, []);

  if (!state) return <p className="text-sm">Preparing the ledger</p>;
  const { key, entries, faults } = state;
  const broken = faults.some(Boolean);
  const button = "h-10 rounded-lg border border-floor/25 px-4 text-sm font-medium transition-colors hover:bg-floor/5";

  return (
    <div className="text-floor">
      <ol>
        {entries.map((e, i) => (
          <li key={e.seq}>
            {i > 0 && (
              <div className={cn("ml-6 flex h-7 items-center", faults[i] && !faults[i].startsWith("Signature") ? "text-[#b3262b]" : "text-floor/40")} aria-hidden="true">
                {faults[i] && !faults[i].startsWith("Signature") ? <Link2Off size={16} /> : <Link2 size={16} />}
              </div>
            )}
            <div className={cn("grid grid-cols-[2rem_1fr_auto] items-center gap-x-3 rounded-lg border bg-[#f4f1e8] px-4 py-3 transition-colors", faults[i] ? "border-[#b3262b]" : "border-floor/15")}>
              <span className="font-mono text-sm">{e.seq}</span>
              <div className="min-w-0">
                <input
                  value={e.text}
                  aria-label={`Text of entry ${e.seq}`}
                  onChange={(x) => apply(key, entries.map((y) => (y.seq === e.seq ? { ...y, text: x.target.value } : y)))}
                  className="w-full rounded bg-transparent text-[15px] focus-visible:outline-floor"
                />
                <p className={cn("truncate font-mono text-xs", faults[i] ? "text-[#b3262b]" : "text-[#625e50]")}>{faults[i] || e.signature}</p>
              </div>
              <button type="button" aria-label={`Delete entry ${e.seq}`} onClick={() => apply(key, entries.filter((y) => y.seq !== e.seq))} className="rounded-lg p-2 text-floor/60 transition-colors hover:bg-floor/10 hover:text-floor">
                <Trash2 size={16} strokeWidth={1.5} />
              </button>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <p role="status" className={cn("mr-auto text-[15px] font-medium", broken ? "text-[#b3262b]" : "text-[#1f7a50]")}>
          {broken ? "Tampering found" : entries.length < START.length ? `${entries.length} entries verified. Trimming an end leaves no gap to find` : `${entries.length} entries verified`}
        </p>
        {insider && <button type="button" className={button} onClick={async () => apply(key, await seal(key, entries.map(({ text }, seq) => ({ seq, text }))))}>Sign it all again with the key</button>}
        <button type="button" className={button} onClick={reset}>Start over</button>
      </div>
    </div>
  );
}
