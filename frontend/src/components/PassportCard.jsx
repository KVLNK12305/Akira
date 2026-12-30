import { cn } from "../lib/cn";
import { verdictOf } from "../lib/passport";
import { Face, Mrz } from "./UI/kit";

/** A machine passport on paper. `facts`: [label, value][]. Size its text with the container it sits in. */
export function PassportCard({ name, seed, id, issued, facts, stamp, stampNote, className }) {
  const verdict = stamp && verdictOf(stamp);
  return (
    <div className={cn("@container overflow-hidden rounded-xl bg-paper text-left text-floor", className)}>
      <div className="flex justify-between border-b border-floor/70 px-[5cqw] py-[3cqw] text-[max(12px,3.4cqw)] font-semibold"><span>Machine passport</span><span>AKR</span></div>
      <div className="relative flex gap-[5cqw] p-[5cqw]">
        <Face seed={seed} className="size-[27cqw] bg-[#d7d3c5]" />
        <dl className="min-w-0 flex-1 space-y-[2cqw]">
          {[["Name", name], ...facts].map(([label, value]) => (
            <div key={label}>
              <dt className="text-[max(11px,2.5cqw)] leading-tight text-[#625e50]">{label}</dt>
              <dd className="truncate font-mono text-[max(12px,3.5cqw)] leading-snug font-medium">{value}</dd>
            </div>
          ))}
        </dl>
        {verdict && (
          <span className="absolute right-[5cqw] bottom-[4cqw] -rotate-12 animate-stamp rounded-md border-[3px] bg-paper/70 px-[3cqw] py-[1cqw] text-center text-[max(14px,5.4cqw)] leading-tight font-semibold" style={{ color: verdict.ink, borderColor: verdict.ink }}>
            {verdict.word}
            {stampNote && <span className="block font-mono text-[max(10px,2.4cqw)] font-medium">{stampNote}</span>}
          </span>
        )}
      </div>
      <Mrz name={name} id={id} issued={issued} className="bg-[#dedacc] px-[5cqw] py-[3cqw] text-[3.35cqw] font-medium" />
    </div>
  );
}
