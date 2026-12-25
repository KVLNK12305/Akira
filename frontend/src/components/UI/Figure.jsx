import NumberFlow from "@number-flow/react";

/** A number that rolls to its next value. Holds still under reduced motion. */
export function Figure({ value }) {
  return <NumberFlow value={value} locales="en-US" willChange />;
}
