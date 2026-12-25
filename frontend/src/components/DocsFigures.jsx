import { useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";
import { cn } from "../lib/cn";
import { signalLabel } from "../lib/passport";
import { Figure as Num } from "./UI/Figure";
import { Stamp } from "./UI/kit";

gsap.registerPlugin(useGSAP, MotionPathPlugin);

const STOPS = [["Present", "Root key"], ["Look up", "SHA-256"], ["Attest", "Rust"], ["Score", "Baseline"]];

function Figure({ caption, children }) {
  return <figure className="my-8 rounded-xl border border-line bg-card p-5"><div className="custom-scrollbar overflow-x-auto">{children}</div><figcaption className="mt-4 text-[13px] text-ink-3">{caption}</figcaption></figure>;
}

function Box({ x, y, title, sub, stroke = "var(--color-line-strong)" }) {
  return (
    <g>
      <rect x={x} y={y} width="104" height="56" rx="8" fill="var(--color-raised)" stroke={stroke} />
      <text x={x + 52} y={y + 24} textAnchor="middle" fill="var(--color-ink)" fontSize="14" fontWeight="500">{title}</text>
      <text x={x + 52} y={y + 42} textAnchor="middle" fill="var(--color-ink-2)" fontSize="12">{sub}</text>
    </g>
  );
}

/** The path a root-key request takes, with one cleared and one detained traveller. */
export function RequestFigure() {
  const root = useRef(null);
  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const run = (dot, path) => gsap.fromTo(dot, { autoAlpha: 1 }, { motionPath: { path, align: path, alignOrigin: [0.5, 0.5] }, duration: 4.5, ease: "none", immediateRender: false });
      gsap.timeline({ repeat: 2, repeatDelay: 0.6 })
        .add(run(".dot-clear", ".path-clear")).set(".dot-clear", { autoAlpha: 0 })
        .add(run(".dot-deny", ".path-deny"), "+=0.3").set(".dot-deny", { autoAlpha: 0 });
    });
  }, { scope: root });
  return (
    <Figure caption="A request made with a root key. Anything over the critical score takes the lower branch.">
      <svg ref={root} viewBox="0 0 700 200" className="w-full min-w-[620px]" role="img" aria-label="A key is presented, looked up, attested and scored, then admitted to the API or quarantined">
        <path className="path-clear" d="M10 100 H500 C530 100 530 44 560 44 H582" fill="none" />
        <path className="path-deny" d="M10 100 H500 C530 100 530 156 560 156 H582" fill="none" />
        <path d="M14 100 H500" fill="none" stroke="var(--color-ink-3)" strokeWidth="1.5" />
        <path d="M500 100 C530 100 530 44 560 44 H582" fill="none" stroke="var(--color-clear)" strokeWidth="1.5" />
        <path d="M500 100 C530 100 530 156 560 156 H582" fill="none" stroke="var(--color-deny)" strokeWidth="1.5" />
        {STOPS.map(([title, sub], i) => <Box key={title} x={14 + i * 122} y={72} title={title} sub={sub} />)}
        <Box x={582} y={16} title="Admit" sub="Reaches the API" stroke="var(--color-clear)" />
        <Box x={582} y={128} title="Detain" sub="Key locked" stroke="var(--color-deny)" />
        <circle className="dot-clear" r="6" fill="var(--color-clear)" visibility="hidden" />
        <circle className="dot-deny" r="6" fill="var(--color-deny)" visibility="hidden" />
      </svg>
    </Figure>
  );
}

const LANES = [["Your service", 90], ["AKIRA", 350], ["Protected route", 610]];
const MESSAGES = [
  [0, 1, "Root key, wanted scopes, lifetime"], [1, 0, "Token with only those scopes"],
  [0, 1, "Request with the token"], [1, 2, "Token live, scope held"], [2, 0, "Answer"],
];

/** Sequence of the key-for-token exchange. */
export function ExchangeFigure() {
  return (
    <Figure caption="The root key crosses the wire once per token. Everything after that uses the short-lived pass.">
      <svg viewBox="0 0 700 300" className="w-full min-w-[620px]" role="img" aria-label="Sequence: the service trades its root key for a token, then calls the API with the token">
        <defs><marker id="tip" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0 L8 4 L0 8z" fill="var(--color-ink-2)" /></marker></defs>
        {LANES.map(([name, x]) => (
          <g key={name}>
            <line x1={x} x2={x} y1="40" y2="290" stroke="var(--color-line-strong)" />
            <rect x={x - 70} y="8" width="140" height="32" rx="8" fill="var(--color-raised)" />
            <text x={x} y="29" textAnchor="middle" fill="var(--color-ink)" fontSize="14" fontWeight="500">{name}</text>
          </g>
        ))}
        {MESSAGES.map(([a, b, label], i) => {
          const y = 80 + i * 46;
          const [x1, x2] = [LANES[a][1], LANES[b][1]];
          const mid = a === 2 ? 480 : (x1 + x2) / 2;
          return (
            <g key={label}>
              <line x1={x1} x2={x2 + (x2 > x1 ? -3 : 3)} y1={y} y2={y} stroke={i === 0 ? "var(--color-signal)" : "var(--color-ink-2)"} strokeWidth="1.5" markerEnd="url(#tip)" />
              <text x={mid} y={y - 8} textAnchor="middle" fill="var(--color-ink-2)" fontSize="13">{label}</text>
            </g>
          );
        })}
      </svg>
    </Figure>
  );
}

const CHECKS = [["Token", "Signature, expiry, revocation, key status"], ["Rate", "Calls per minute for this tool class"], ["Scope", "Does the agent hold it"], ["Risk", "The agent's own score"], ["Owner", "Is the target in its tenant"], ["Run", "Then the result is cleaned and logged"]];

export function McpFigure() {
  return (
    <Figure caption="The checks a tool call passes. A failure at any step ends the call, and repeated probing raises the agent's own risk.">
      <ol className="flex min-w-[640px] gap-0.5">
        {CHECKS.map(([name, body], i) => (
          <li key={name} className={cn("flex-1 p-3 first:rounded-l-lg last:rounded-r-lg", i === CHECKS.length - 1 ? "bg-signal text-floor" : "bg-raised")}>
            <span className="block text-sm font-medium">{name}</span>
            <span className={cn("mt-1 block text-xs leading-4", i === CHECKS.length - 1 ? "text-floor" : "text-ink-2")}>{body}</span>
          </li>
        ))}
      </ol>
    </Figure>
  );
}

/** Pick signals and see the score and verdict the engine's arithmetic gives. */
export function ScoreFigure({ signals }) {
  const [on, setOn] = useState(["IP_DEVIATION", "DEVICE_ANOMALY"]);
  const [repeat, setRepeat] = useState(false);
  const sum = signals.filter(([id]) => on.includes(id)).reduce((n, [, w]) => n + w, 0);
  const score = Math.min(sum, 100);
  const line = repeat ? 60 : on.includes("HIGH_VALUE_SCOPE") ? 65 : 75;
  const action = score >= line ? "CONTAINED" : score >= 50 ? "FLAGGED" : "ALLOWED";
  const fill = { CONTAINED: "var(--color-deny)", FLAGGED: "var(--color-hold)", ALLOWED: "var(--color-clear)" }[action];
  return (
    <div className="my-8 rounded-xl border border-line bg-card p-5">
      <div className="flex items-center justify-between gap-4">
        <p className="text-[48px] leading-none font-medium tabular-nums"><Num value={score} /><span className="text-base text-ink-3">/100</span></p>
        <Stamp action={action} />
      </div>
      <div className="relative mt-6 h-3 rounded bg-raised" role="img" aria-label={`Score ${score}. Quarantine at ${line}`}>
        <span className="block h-full rounded-r transition-[width] duration-300 ease-gate" style={{ width: `${score}%`, background: fill }} />
        {[25, 50].map((m) => <span key={m} className="absolute -inset-y-1 w-px bg-ink-3" style={{ left: `${m}%` }} />)}
        <span className="absolute -inset-y-2 w-0.5 bg-ink transition-[left] duration-300 ease-gate" style={{ left: `${line}%` }} />
      </div>
      <div className="relative mt-3 h-5 text-xs text-ink-3">
        <span className="absolute -translate-x-1/2" style={{ left: "25%" }}>Medium</span>
        <span className="absolute -translate-x-1/2" style={{ left: "46%" }}>Flag</span>
        <span className="absolute -translate-x-1/2 whitespace-nowrap text-ink transition-[left] duration-300 ease-gate" style={{ left: `${line + 4}%` }}>Quarantine {line}</span>
      </div>
      <p className="mt-5 mb-3 text-[13px] text-ink-2">Switch signals on and off</p>
      <div className="flex flex-wrap gap-2">
        {signals.map(([id, w]) => {
          const active = on.includes(id);
          return <button key={id} type="button" aria-pressed={active} onClick={() => setOn(active ? on.filter((x) => x !== id) : [...on, id])} className={cn("rounded-md border px-2.5 py-1.5 text-xs transition-colors", active ? "border-signal bg-signal/10 text-signal" : "border-line bg-raised text-ink-2 hover:border-line-strong")}>{signalLabel(id)} +{w}</button>;
        })}
      </div>
      <label className="mt-5 flex items-center gap-3 text-sm text-ink-2"><input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} className="size-4 accent-signal" />This machine already has two violations</label>
      {sum > 100 && <p className="mt-3 text-[13px] text-ink-3">These add up to {sum}. Scores stop at 100.</p>}
    </div>
  );
}
