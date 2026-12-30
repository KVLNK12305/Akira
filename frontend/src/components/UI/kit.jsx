import { cn } from "../../lib/cn";
import { faceCells, mrz, verdictOf } from "../../lib/passport";

const BUTTONS = {
  primary: "bg-signal text-floor hover:bg-signal-hi font-semibold",
  secondary: "font-medium bg-raised text-ink border border-line hover:border-line-strong",
  quiet: "text-ink-2 hover:text-ink hover:bg-raised",
  danger: "text-deny border border-deny/30 hover:bg-deny/10",
};

export function Button({ variant = "secondary", size = "md", className, ...props }) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-lg whitespace-nowrap transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100",
        size === "sm" ? "h-8 px-3 text-[13px]" : size === "lg" ? "h-12 px-5 text-base" : "h-10 px-4 text-sm",
        BUTTONS[variant],
        className
      )}
      {...props}
    />
  );
}

export function Panel({ title, note, action, className, children }) {
  return (
    <section className={cn("rounded-xl border border-line bg-card", className)}>
      {(title || action) && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0 flex-1 basis-36">
            <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
            {note && <p className="mt-0.5 text-[13px] text-ink-2">{note}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

const TONES = { clear: "text-clear", hold: "text-hold", deny: "text-deny", muted: "text-ink-3" };

/** Status as a dot and a word, so it never relies on colour alone. */
export function Status({ tone = "muted", children }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-[13px]", TONES[tone])}>
      <span className="size-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}

export function Scope({ children }) {
  return <span className="rounded border border-line bg-raised px-1.5 py-0.5 font-mono text-xs text-ink-2">{children}</span>;
}

export function Face({ seed, className }) {
  return (
    <svg viewBox="-0.6 -0.6 6.2 6.2" className={cn("shrink-0 rounded bg-paper text-floor", className)} aria-hidden="true">
      {faceCells(seed).map(([x, y]) => (
        <rect key={`${x}${y}`} x={x} y={y} width="1.02" height="1.02" fill="currentColor" />
      ))}
    </svg>
  );
}

export function Mrz({ className, ...identity }) {
  const lines = mrz(identity);
  return (
    <div className={cn("overflow-hidden font-mono leading-relaxed whitespace-pre", className)} aria-hidden="true">
      {lines.map((line) => <div key={line}>{line}</div>)}
    </div>
  );
}

export function Stamp({ action, word, className }) {
  const verdict = verdictOf(action);
  return (
    <span
      key={action}
      className={cn("inline-block -rotate-6 animate-stamp rounded-md border-2 px-3 py-1 text-lg heading", className)}
      style={{ color: verdict.hex, borderColor: verdict.hex }}
    >
      {word || verdict.word}
    </span>
  );
}

export function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] text-ink-2">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-xs text-ink-3">{hint}</span>}
    </label>
  );
}

export const inputClass =
  "w-full rounded-lg border border-line bg-floor px-3 py-2.5 text-sm text-ink placeholder:text-ink-3 transition-colors hover:border-line-strong focus:border-signal focus:outline-none";

export function Wordmark({ className }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 text-[17px] heading tracking-normal text-ink", className)}>
      <img src="/akira.svg" alt="" width="24" height="24" />
      AKIRA
    </span>
  );
}
