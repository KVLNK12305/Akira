
import * as M from "motion/react-client";

/** From Magic UI (magicui.design, MIT). A light that runs around its parent's border. The parent needs `relative`. */
export function BorderBeam({ size = 90, duration = 2.4, color = "var(--color-signal)" }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[inherit] border border-transparent mask-[linear-gradient(transparent,transparent),linear-gradient(#000,#000)] mask-intersect [mask-clip:padding-box,border-box]">
      <M.div
        className="absolute aspect-square bg-linear-to-l from-(--beam) to-transparent motion-reduce:hidden"
        style={{ width: size, offsetPath: `rect(0 auto auto 0 round ${size}px)`, "--beam": color }}
        initial={{ offsetDistance: "0%" }}
        animate={{ offsetDistance: "100%" }}
        transition={{ repeat: Infinity, ease: "linear", duration }}
      />
    </div>
  );
}
