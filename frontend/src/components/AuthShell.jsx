import { SplitFlap } from "./SplitFlap";
import { Face, Mrz, Wordmark } from "./UI/kit";

/* Flight numbers are HTTP status codes. */
const FLIGHTS = [
  ["200", "PRODUCTION", "ON TIME"],
  ["301", "NEW HOME", "GATE MOVED"],
  ["401", "THE VAULT", "NO VISA"],
  ["404", "NOWHERE", "NOT FOUND"],
  ["418", "TEAPOT", "BREWING"],
  ["429", "TOO FAST", "SLOW DOWN"],
];
const TONE = { denied: "text-deny", boarding: "text-signal", cleared: "text-clear" };

/** Form on one side; on the other, a departures board whose last row is the visitor. */
export function AuthShell({ name, email, status = "CHECK IN", tone, onHome, children }) {
  const person = name || email?.split("@")[0] || "";
  return (
    <div className="grid min-h-svh bg-page text-ink lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
      <div className="flex flex-col px-5 py-5 sm:px-10">
        <button type="button" onClick={onHome} aria-label="Back to the home page" className="self-start rounded-lg"><Wordmark /></button>
        <main className="mx-auto flex w-full max-w-sm flex-1 animate-fade-in flex-col justify-center py-12">{children}</main>
      </div>
      <aside className="relative hidden flex-col justify-center overflow-hidden border-l border-line bg-floor px-8 lg:flex xl:px-14" aria-hidden="true">
        <div className="flex items-end justify-between pb-5 text-[clamp(11px,1.05vw,17px)]">
          <p className="text-[clamp(22px,2.4vw,38px)] leading-none heading text-signal">Departures</p>
          <p className="text-ink-3">All flights are requests</p>
        </div>
        <div className="space-y-2 text-[clamp(10px,1.08vw,18px)]">
          {FLIGHTS.map(([code, to, state], i) => (
            <div key={code} className="flex justify-between gap-3 text-ink-2">
              <SplitFlap text={code} length={3} delay={i * 0.12} />
              <SplitFlap text={to} length={12} delay={i * 0.12} />
              <SplitFlap text={state} length={10} delay={i * 0.12} />
            </div>
          ))}
          <div className={`flex justify-between gap-3 border-t border-line pt-3 ${TONE[tone] || "text-ink"}`}>
            <SplitFlap text="YOU" length={3} delay={0.8} />
            <SplitFlap text={person || "CONSOLE"} length={12} delay={0.05} />
            <SplitFlap text={status} length={10} delay={0.1} />
          </div>
        </div>
        <div className="mt-14 -mb-28 flex justify-end">
          <div className="w-[82%] max-w-[520px] rotate-3 overflow-hidden rounded-xl bg-paper text-floor">
            <div className="flex justify-between border-b border-floor/70 px-5 py-3 font-semibold"><span>Operator passport</span><span>AKR</span></div>
            <div className="relative flex gap-5 p-5">
              <Face seed={person || "operator"} className="size-24 bg-[#d7d3c5]" />
              <div className="min-w-0">
                <p className="text-xs text-[#625e50]">Bearer</p>
                <p className="h-6 truncate font-mono font-medium">{person || "Bearer who?"}</p>
                <p className="mt-2 h-5 truncate font-mono text-[13px] text-[#625e50]">{email}</p>
              </div>
              {tone === "denied" && <span className="absolute right-6 bottom-4 -rotate-12 animate-stamp rounded-md border-[3px] border-[#b3262b] px-3 py-1 text-xl font-semibold text-[#b3262b]">Not today</span>}
            </div>
            <Mrz name={person || "Operator"} id={person || "Operator"} className="bg-[#dedacc] px-5 py-3 text-[clamp(8px,1.18vw,16px)] font-medium" />
          </div>
        </div>
      </aside>
    </div>
  );
}
