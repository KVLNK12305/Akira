import { useCallback, useEffect, useState } from "react";

const read = () => window.location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);

/** Hash routing, so refresh, the back button and shared links keep their place on a static host. */
export function useRoute() {
  const [path, setPath] = useState(read);
  useEffect(() => {
    const sync = () => setPath(read());
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const go = useCallback((next, { replace = false } = {}) => {
    const url = next ? `#/${next}` : window.location.pathname;
    window.history[replace ? "replaceState" : "pushState"](null, "", url);
    setPath(read());
    window.scrollTo(0, 0);
  }, []);
  return [path, go];
}
