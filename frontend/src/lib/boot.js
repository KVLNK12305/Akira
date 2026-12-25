/** Drives the loading page in index.html. Its progress is these real steps, not a timer. */
const STEPS = ["code", "session", "view"];
const LONGEST_VIEW_WAIT = 4000; // A slow 3D scene must not keep anyone out.
const FIRST_VISIT_MIN = 1500; // Long enough to read once. Later loads in the tab leave as soon as they can.

const screen = document.getElementById("boot");
const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const reached = new Set();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let open;
/** Resolves when the loading page starts to part, so entrances are not played behind it. */
export const opened = new Promise((r) => { open = r; });

const beenHere = () => {
  try {
    const seen = sessionStorage.getItem("boot-seen");
    sessionStorage.setItem("boot-seen", "1");
    return !!seen;
  } catch { return true; }
};

async function leave() {
  const min = still || beenHere() ? 0 : FIRST_VISIT_MIN;
  await wait(Math.max(0, min - performance.now()));
  screen.dataset.state = "stamped";
  await wait(still ? 0 : 520);
  screen.dataset.state = "open";
  open();
  await wait(700);
  screen.remove();
}

export function arrive(step) {
  if (reached.has(step)) return;
  reached.add(step);
  if (!screen) { open(); return; }
  screen.style.setProperty("--read", reached.size / STEPS.length);
  if (step === "session") wait(LONGEST_VIEW_WAIT * 2).then(() => arrive("view"));
  if (reached.size === STEPS.length) leave();
}

/** The view is on the page. The landing page also waits a moment for its 3D scene. */
export const arriveAtView = (hasScene) => (hasScene ? wait(LONGEST_VIEW_WAIT).then(() => arrive("view")) : arrive("view"));
