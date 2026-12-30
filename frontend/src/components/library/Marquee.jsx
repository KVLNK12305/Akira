import { cn } from "../../lib/cn";

/** From Magic UI (magicui.design, MIT). Pauses under the pointer, and stands still for reduced motion. */
export function Marquee({ children, reverse, repeat = 2, className }) {
  return (
    <div className={cn("group flex gap-(--gap) overflow-hidden [--duration:70s] [--gap:1rem]", className)}>
      {Array.from({ length: repeat }, (_, i) => (
        <div key={i} aria-hidden={i > 0 || undefined} className={cn("flex shrink-0 animate-marquee gap-(--gap) group-hover:[animation-play-state:paused] motion-reduce:animate-none", reverse && "[animation-direction:reverse]")}>
          {children}
        </div>
      ))}
    </div>
  );
}
