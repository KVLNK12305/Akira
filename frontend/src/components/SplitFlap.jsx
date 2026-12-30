import { useEffect, useRef } from "react";
import gsap from "gsap";
import { cn } from "../lib/cn";

const DRUM = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-@.";
const fit = (text, length) => String(text).toUpperCase().replace(/[^A-Z0-9@. -]/g, "-").slice(0, length).padEnd(length);

/** One word on a departures board. Each flap turns through the drum until it reaches its letter. */
export function SplitFlap({ text, length, delay = 0, className }) {
  const root = useRef(null);
  const shown = useRef(" ".repeat(length));
  const target = fit(text, length);

  useEffect(() => {
    const flaps = [...root.current.children];
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const from = shown.current;
    const tweens = flaps.map((flap, i) => {
      const start = Math.max(DRUM.indexOf(from[i]), 0);
      const turns = (DRUM.indexOf(target[i]) - start + DRUM.length) % DRUM.length;
      if (!turns || still) { flap.textContent = target[i]; return null; }
      const drum = { at: 0 };
      let last = -1;
      return gsap.to(drum, {
        at: turns, duration: 0.25 + turns * 0.022, delay: delay + i * 0.025, ease: "none",
        onUpdate: () => {
          const at = Math.floor(drum.at);
          if (at === last) return;
          last = at;
          flap.textContent = DRUM[(start + at) % DRUM.length];
          gsap.fromTo(flap, { rotateX: -70 }, { rotateX: 0, duration: 0.06, overwrite: true });
        },
        onComplete: () => { flap.textContent = target[i]; },
      });
    });
    shown.current = target;
    return () => tweens.forEach((tween) => tween?.kill());
  }, [target, delay]);

  return (
    <span ref={root} className={cn("flex gap-[2px] font-mono font-medium", className)}>
      {Array.from({ length }, (_, i) => (
        <span key={i} className="flex h-[1.7em] w-[1.12em] items-center justify-center rounded-[3px] bg-raised bg-[linear-gradient(transparent_48%,var(--color-floor)_48%,var(--color-floor)_52%,transparent_52%)] whitespace-pre" />
      ))}
    </span>
  );
}
