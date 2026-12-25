import { useRef } from "react";
import { MotionConfig, useInView } from "motion/react";

import * as M from "motion/react-client";

/** After Magic UI's Terminal (magicui.design, MIT). Prints a script line by line the first time it is seen. */
export function Terminal({ text }) {
  const root = useRef(null);
  const seen = useInView(root, { amount: 0.3, once: true });
  return (
    <MotionConfig reducedMotion="user">
      <code ref={root} className="block">
        {text.split("\n").map((line, i) => (
          <M.span key={i} className={`block min-h-6 ${/^\s*(#|\/\/)/.test(line) ? "text-ink-3" : "text-ink"}`} initial={{ opacity: 0, y: -5 }} animate={seen ? { opacity: 1, y: 0 } : undefined} transition={{ duration: 0.25, delay: i * 0.09 }}>
            {line}
          </M.span>
        ))}
      </code>
    </MotionConfig>
  );
}
