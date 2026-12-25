import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "../../lib/cn";
import { PASSWORD_RULES } from "../../lib/password";
import { inputClass } from "./kit";

export function PasswordInput({ value, onChange, ...props }) {
  const [shown, setShown] = useState(false);
  return (
    <span className="relative block">
      <input {...props} type={shown ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} className={cn(inputClass, "pr-11")} />
      <button type="button" onClick={() => setShown(!shown)} aria-label={shown ? "Hide password" : "Show password"} className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-lg text-ink-3 transition-colors hover:text-ink">
        {shown ? <EyeOff size={18} strokeWidth={1.5} /> : <Eye size={18} strokeWidth={1.5} />}
      </button>
    </span>
  );
}

export function PasswordRules({ value }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-[13px]">
      {PASSWORD_RULES.map(([label, test]) => {
        const ok = test(value);
        return (
          <li key={label} className={cn("flex items-center gap-1.5", ok ? "text-clear" : "text-ink-3")}>
            <span className={cn("size-1.5 rounded-full border border-current", ok && "bg-current")} />
            {label}
            <span className="sr-only">{ok ? "met" : "not met"}</span>
          </li>
        );
      })}
    </ul>
  );
}
