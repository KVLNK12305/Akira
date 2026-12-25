import { faceCells } from "../lib/passport";

/** Between screens: a face being read, row by row. Stays hidden for quick loads so nothing flashes. */
export function Loading() {
  return (
    <div role="status" aria-label="Loading" className="grid min-h-svh place-items-center bg-page">
      <svg viewBox="0 0 5 5" className="size-12 animate-fade-in [animation-delay:200ms]" aria-hidden="true">
        {faceCells("akira").map(([x, y]) => <rect key={`${x}${y}`} x={x + 0.04} y={y + 0.04} width="0.92" height="0.92" className="animate-read fill-paper motion-reduce:animate-none" style={{ animationDelay: `${y * 120}ms` }} />)}
      </svg>
    </div>
  );
}
