import { useRef } from "react";
import { cn } from "../../lib/cn";

/** After Aceternity UI's 3D Card (ui.aceternity.com). Leans toward a mouse; ignores touch and reduced motion. */
export function TiltCard({ children, className, strength = 22 }) {
  const card = useRef(null);
  const lean = (e) => {
    if (e.pointerType !== "mouse" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const { left, top, width, height } = e.currentTarget.getBoundingClientRect();
    card.current.style.transform = `rotateY(${(e.clientX - left - width / 2) / strength}deg) rotateX(${-(e.clientY - top - height / 2) / strength}deg)`;
  };
  return (
    <div className={cn("[perspective:1000px]", className)} onPointerMove={lean} onPointerLeave={() => { card.current.style.transform = ""; }}>
      <div ref={card} className="transition-transform duration-200 ease-gate">{children}</div>
    </div>
  );
}
