import { useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { cn } from "../lib/cn";
import { Face } from "./UI/kit";

gsap.registerPlugin(useGSAP, ScrollTrigger);

/**
 * The story as a line with stops. Each stop owns a stretch of track that fills while its chapter is read,
 * and the passport being followed rides the line. `riderOf(index)` gives its seed and tone.
 * Below 1024px only the track shows, along the bottom of the bar.
 */
export function RouteBar({ stops, riderOf, onTravel, onArrive }) {
  const root = useRef(null);
  const rider = useRef(null);
  const [here, setHere] = useState(-1);

  useGSAP(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const items = [...root.current.children].filter((el) => el.tagName === "LI");
    const fills = items.map((el) => el.querySelector("i"));
    const shown = { at: 0 }; // 2.5 means halfway through the third chapter
    let marks = [];
    let last = -1;

    const paint = () => {
      const i = Math.min(Math.floor(shown.at), items.length - 1);
      fills.forEach((el, n) => { el.style.transform = `scaleX(${gsap.utils.clamp(0, 1, shown.at - n)})`; });
      rider.current.style.transform = `translateX(${items[i].offsetLeft + (shown.at - i) * items[i].offsetWidth}px)`;
    };
    const measure = () => {
      const end = ScrollTrigger.maxScroll(window);
      const lead = window.innerHeight * 0.45; // A chapter begins once it fills most of the screen.
      marks = stops.map(([id]) => Math.min(document.getElementById(id).getBoundingClientRect().top + window.scrollY - lead, end - 1));
      marks.push(end);
    };
    const update = () => {
      const y = window.scrollY;
      const now = marks.findLastIndex((mark, n) => n < stops.length && y >= mark);
      const at = now < 0 ? 0 : now + gsap.utils.clamp(0, 1, (y - marks[now]) / (marks[now + 1] - marks[now]));
      gsap.to(shown, { at, duration: still ? 0 : 0.35, ease: "power2.out", overwrite: true, onUpdate: paint, onComplete: paint });
      if (now === last) return;
      last = now;
      setHere(now);
      onArrive(now < 0 ? "" : stops[now][1]);
    };
    ScrollTrigger.create({ start: 0, end: "max", onUpdate: update, onRefresh: () => { measure(); update(); paint(); } });
  }, { scope: root });

  const { seed, tone } = riderOf(here);
  return (
    <nav aria-label="Story" className="absolute inset-x-4 bottom-0 lg:static lg:self-stretch">
      <ol ref={root} className="relative flex h-full gap-1">
        {stops.map(([id, label], i) => (
          <li key={id} className="relative flex-1 lg:flex-none">
            <button type="button" aria-current={here === i ? "true" : undefined} onClick={() => onTravel(id)} className={cn("hidden h-full px-3 pb-1.5 text-sm whitespace-nowrap transition-colors duration-200 lg:block", here === i ? "font-semibold text-signal" : i < here ? "font-medium text-ink" : "font-medium text-ink-3 hover:text-ink")}>{label}</button>
            <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[3px] overflow-hidden rounded-full bg-line-strong lg:bottom-2.5"><i className="block h-full origin-left rounded-full bg-signal" style={{ transform: "scaleX(0)" }} /></span>
          </li>
        ))}
        <span ref={rider} aria-hidden="true" className="absolute bottom-0 left-0 size-0 lg:bottom-2.5">
          <span className={cn("absolute -top-[11px] -left-[9px] grid size-[18px] place-items-center rounded-[5px] border-2 border-card transition-[background-color,scale] duration-300 ease-gate", tone === "deny" ? "bg-deny" : tone === "clear" ? "bg-clear" : "bg-paper", here < 0 && "scale-0")}>
            <Face seed={seed} className="size-3 rounded-none bg-transparent p-0" />
          </span>
        </span>
      </ol>
    </nav>
  );
}
