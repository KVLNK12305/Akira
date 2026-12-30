import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { signalLabel, verdictOf } from "../lib/passport";
import { PassportCard } from "./PassportCard";
import { TiltCard } from "./library/TiltCard";
import { Button } from "./UI/kit";

/** The visitor plays border officer. Each answer is checked against the verdict recorded from the real engine. */
export function Desk({ queue, issued }) {
  const [at, setAt] = useState(0);
  const [calls, setCalls] = useState([]);
  const top = useRef(null);

  const subject = queue[at];
  const call = calls[at];
  const right = calls.filter((c, i) => c === queue[i].action).length;
  const done = at === queue.length;

  const next = () => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!still && at + 1 === queue.length && right === queue.length) {
      import("canvas-confetti").then(({ default: confetti }) => confetti({ particleCount: 90, spread: 75, origin: { x: 0.7, y: 0.6 }, shapes: ["square"], colors: ["#f4c430", "#e9e6dc", "#4cc38a"] }));
    }
    const advance = () => { gsap.set(top.current, { clearProps: "all" }); setAt((now) => now + 1); };
    if (still || !top.current) return advance();
    const out = subject.action === "CONTAINED" ? 1 : -1;
    return gsap.to(top.current, { x: out * 420, y: 40, rotate: out * 18, autoAlpha: 0, duration: 0.4, ease: "power2.in", onComplete: advance });
  };

  useEffect(() => { const card = top.current; return () => gsap.killTweensOf(card); }, []);

  if (done) {
    return (
      <div className="animate-fade-in rounded-2xl border border-line bg-card p-8 sm:p-10">
        <p className="text-[72px] leading-none heading tabular-nums">{right}<span className="font-sans text-2xl font-medium text-ink-3"> of {queue.length}</span></p>
        <p className="mt-5 text-xl heading">{right === queue.length ? "Hired. You start at 02:14" : right === 0 ? "The thieves send their thanks" : "The engine would like a word"}</p>
        <p className="mt-2 max-w-md text-[15px] leading-6 text-ink-2">{right === queue.length ? "You matched the engine on every request." : "You and the engine disagreed at least once. It adds up points and only detains at 75, or 65 when the scope moves money."}</p>
        <Button className="mt-7" onClick={() => { setAt(0); setCalls([]); }}>Take another shift</Button>
      </div>
    );
  }

  const agreed = call === subject.action;
  return (
    <div>
      <div className="relative mx-auto max-w-[30rem]">
        {queue.slice(at + 1, at + 3).map((s, i) => (
          <div key={s.id} aria-hidden="true" className="absolute inset-0 rounded-xl bg-paper transition-transform duration-300 ease-gate" style={{ transform: `translateY(${(i + 1) * 12}px) rotate(${i ? -2.5 : 2}deg)`, filter: `brightness(${i ? 0.45 : 0.65})`, zIndex: -i }} />
        ))}
        <div ref={top} className="relative z-10">
          <TiltCard key={subject.id}><PassportCard
            name={subject.name}
            seed={subject.keyId}
            id={subject.keyId}
            issued={issued}
            facts={[["Scope", subject.scopes.join(" ")], ["Presented from", subject.ip]]}
            stamp={call && subject.action}
            stampNote={`Risk ${subject.score}/100`}
          /></TiltCard>
        </div>
      </div>

      <div className="mx-auto mt-12 min-h-48 max-w-[30rem]" aria-live="polite">
        {!call ? (
          <>
            <p className="text-[13px] text-ink-3">Request {at + 1} of {queue.length}</p>
            <p className="mt-1 text-lg">{subject.story}</p>
            <div className="mt-6 grid grid-cols-2 gap-3">
              {["ALLOWED", "CONTAINED"].map((action) => (
                <button key={action} type="button" onClick={() => setCalls([...calls, action])} className="h-14 rounded-lg border-2 bg-page text-lg font-semibold transition-[background-color,scale] duration-150 hover:bg-raised active:scale-[0.97]" style={{ color: verdictOf(action).hex, borderColor: verdictOf(action).hex }}>
                  {action === "ALLOWED" ? "Clear" : "Detain"}
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="animate-fade-in">
            <p className="text-lg font-medium">{agreed ? "The engine agrees" : `The engine ${subject.action === "CONTAINED" ? "detained this one" : "let this one through"}`}</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {subject.signals.length === 0 && <li className="text-sm text-ink-2">Nothing deviated from its baseline</li>}
              {subject.signals.map((s) => <li key={s.signal} className="rounded-md border border-line bg-raised px-2.5 py-1.5 text-[13px]">{signalLabel(s.signal)} <span className="text-signal tabular-nums">+{s.weight}</span></li>)}
            </ul>
            <Button variant="primary" size="lg" className="mt-6 w-full" onClick={next}>{at + 1 === queue.length ? "See how you did" : "Next in line"}</Button>
          </div>
        )}
      </div>
    </div>
  );
}
