import { cn } from "../../lib/cn";

/** From Beautiful UI (beautifului.dev, MIT). `options`: [value, label, Icon?][]. With an icon, the label is for screen readers. */
export function SegmentedControl({ options, value, onChange, label, className }) {
  const index = options.findIndex(([id]) => id === value);
  return (
    <div role="group" aria-label={label} className={cn("relative inline-grid h-10 rounded-lg border border-line bg-floor p-1 select-none", className)} style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
      <span aria-hidden="true" className="absolute inset-y-1 left-1 rounded-md bg-raised transition-transform duration-200 ease-gate motion-reduce:transition-none" style={{ width: `calc((100% - 8px) / ${options.length})`, transform: `translateX(${index * 100}%)` }} />
      {options.map(([id, text, icon]) => {
        const Icon = icon;
        return (
          <button key={id} type="button" title={Icon ? text : undefined} aria-label={Icon ? text : undefined} aria-pressed={id === value} onClick={() => onChange(id)} className={cn("relative z-10 flex items-center justify-center rounded-md px-3 text-[13px] font-medium whitespace-nowrap transition-colors duration-150", id === value ? "text-ink" : "text-ink-3 hover:text-ink")}>
            {Icon ? <Icon size={18} strokeWidth={1.5} /> : text}
          </button>
        );
      })}
    </div>
  );
}
