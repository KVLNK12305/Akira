import { Select } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "../../lib/cn";

/** A select. `options`: [value, label][] */
export function Picker({ value, onChange, options, label, placeholder, size = "md", className }) {
  return (
    <Select.Root value={value || null} onValueChange={onChange} items={options.map(([id, text]) => ({ value: id, label: text }))}>
      <Select.Trigger
        aria-label={label}
        className={cn(
          "inline-flex items-center justify-between gap-3 rounded-lg border border-line text-left transition-colors hover:border-line-strong data-popup-open:border-signal",
          size === "sm" ? "h-8 min-w-28 bg-raised px-2.5 text-[13px]" : "h-[42px] w-full bg-floor px-3 text-sm",
          className
        )}
      >
        <Select.Value placeholder={placeholder} className="truncate data-placeholder:text-ink-3" />
        <Select.Icon className="text-ink-3"><ChevronDown size={16} strokeWidth={1.5} /></Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner sideOffset={6} alignItemWithTrigger={false} className="z-[120] outline-none">
          <Select.Popup className="max-h-(--available-height) min-w-(--anchor-width) origin-(--transform-origin) overflow-y-auto rounded-xl border border-line-strong bg-raised p-1 text-ink transition-[opacity,scale] duration-150 ease-gate outline-none data-ending-style:scale-[0.97] data-ending-style:opacity-0 data-starting-style:scale-[0.97] data-starting-style:opacity-0">
            {options.map(([id, text]) => (
              <Select.Item key={id} value={id} className="flex cursor-default items-center justify-between gap-6 rounded-lg px-2.5 py-2 text-sm outline-none select-none data-highlighted:bg-slate-700">
                <Select.ItemText>{text}</Select.ItemText>
                <Select.ItemIndicator><Check size={16} strokeWidth={1.5} className="text-signal" /></Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}
