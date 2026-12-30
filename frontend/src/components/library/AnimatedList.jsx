import { AnimatePresence, MotionConfig } from "motion/react";

import * as M from "motion/react-client";

/** From Magic UI (magicui.design, MIT). New rows push in at the top; `items` need a stable `id`. */
export function AnimatedList({ items, children, className }) {
  return (
    <MotionConfig reducedMotion="user">
      <ul className={className}>
        <AnimatePresence initial={false} mode="popLayout">
          {items.map((item) => (
            <M.li key={item.id} layout initial={{ opacity: 0, y: -24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 350, damping: 40 }}>
              {children(item)}
            </M.li>
          ))}
        </AnimatePresence>
      </ul>
    </MotionConfig>
  );
}
