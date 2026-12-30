import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { Menu, Pause, Play, X } from "lucide-react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ScrollToPlugin } from "gsap/ScrollToPlugin";
import { ScrambleTextPlugin } from "gsap/ScrambleTextPlugin";
import { SplitText } from "gsap/SplitText";
import { ChainDemo } from "../components/ChainDemo";
import { Desk } from "../components/Desk";
import { RouteBar } from "../components/RouteBar";
import { Optional } from "../components/Optional";
import { Marquee } from "../components/library/Marquee";
import { SegmentedControl } from "../components/library/SegmentedControl";
import { WorldMap } from "../components/library/WorldMap";
import { Button, Mrz, Scope, Stamp, Wordmark } from "../components/UI/kit";
import { SIGNALS } from "../data/signals";
import recording from "../data/verdicts.json";
import { opened } from "../lib/boot";
import { cn } from "../lib/cn";
import { signalLabel, verdictOf } from "../lib/passport";

gsap.registerPlugin(useGSAP, ScrollTrigger, ScrollToPlugin, ScrambleTextPlugin, SplitText);

const Terminal = lazy(() => import("../components/library/Terminal").then((m) => ({ default: m.Terminal })));
const Checkpoint = lazy(() => import("../components/Checkpoint"));
const { crossings, latency, recordedAt } = recording;
const suspect = crossings.find((c) => c.id === "travel");
const regular = crossings.find((c) => c.id === "ledger");

const ROUTE = [["arrivals", "Arrivals"], ["inspection", "Inspection"], ["verdict", "Verdict"], ["daypass", "Day pass"], ["desk", "Your turn"], ["record", "The record"], ["build", "Build"]];
// The theft is told in the story above, so its passport is not in the queue.
const QUEUE = ["device", "refund", "ledger", "settlement"].map((id) => crossings.find((c) => c.id === id));
/** Who the line is following: the thief until the verdict, then an honest machine. */
const riderOf = (stop) => (stop < 3 ? { seed: suspect.keyId, tone: stop === 2 ? "deny" : "" } : { seed: regular.keyId, tone: "clear" });
const STORY = 5; // hero plus four chapters, each two screens tall

/** What the camera and the two lead passports are doing. The scroll timeline writes here. */
const newDirector = () => ({
  solo: 0, scan: 0, shiftX: 0.17, shiftY: 0,
  cam: { x: -0.6, y: 2.35, z: 12 },
  look: { x: 0, y: 1.2, z: 0 },
  travel: { x: 0, y: 1.15, z: -6, rx: 0, ry: -0.75, stamp: 0 },
  ledger: { x: 0, y: -2, z: -7, rx: 0, ry: -0.2, stamp: 0 },
});

const SHOTS = {
  wide: {
    hero: { cam: [-0.6, 2.35, 12], look: [0, 1.2, 0], shift: [0.17, 0] },
    arrivals: { cam: [0.7, 1.45, -1.3], look: [0, 1.15, -6], shift: [0.22, 0] },
    inspection: { cam: [2.3, 1.9, 7], look: [0, 1.3, 0], shift: [0.22, 0] },
    verdict: { cam: [2.0, 1.35, 5.6], look: [2.4, 0.8, 0.9], shift: [0.22, 0] },
    daypass: { cam: [-0.8, 3.6, 8.4], look: [0, 0.5, 2], shift: [0.22, 0] },
  },
  tall: {
    hero: { cam: [-0.4, 2.3, 15], look: [0.8, 1.2, 0], shift: [0, 0.16] },
    arrivals: { cam: [0.6, 1.45, 3], look: [0, 1.15, -6], shift: [0, 0.23] },
    inspection: { cam: [2.2, 1.9, 13], look: [0, 1.3, 0], shift: [0, 0.23] },
    verdict: { cam: [2.0, 1.35, 9.8], look: [2.4, 0.8, 0.9], shift: [0, 0.23] },
    daypass: { cam: [-0.8, 5, 12.5], look: [0, 0.5, 2], shift: [0, 0.25] },
  },
};

const SAMPLES = {
  curl: `# Trade the root key for a five minute token
curl -X POST http://localhost:5001/api/v1/token/issue \\
  -H "Authorization: Bearer $AKIRA_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"scopes": ["ledger:read"], "ttl": 300}'

# Use the token, not the key
curl http://localhost:5001/api/v1/ledger/transactions \\
  -H "Authorization: Bearer $TOKEN"`,
  node: `const api = "http://localhost:5001/api/v1";

const { token } = await fetch(\`\${api}/token/issue\`, {
  method: "POST",
  headers: {
    Authorization: \`Bearer \${process.env.AKIRA_KEY}\`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ scopes: ["ledger:read"], ttl: 300 }),
}).then((r) => r.json());

const ledger = await fetch(\`\${api}/ledger/transactions\`, {
  headers: { Authorization: \`Bearer \${token}\` },
}).then((r) => r.json());`,
};

export function HeroView({ onStart, onDocs }) {
  const root = useRef(null);
  const [director] = useState(newDirector);
  const [subject, setSubject] = useState(crossings[0]);
  const [paused, setPaused] = useState(false);
  const [here, setHere] = useState("");
  const [menu, setMenu] = useState(false);
  const trip = useRef(null); // The scroll a menu link started. Any scroll by hand takes over from it.
  useEffect(() => {
    const stop = () => trip.current?.kill();
    const events = ["wheel", "touchstart", "keydown"];
    events.forEach((name) => window.addEventListener(name, stop, { passive: true }));
    return () => { stop(); events.forEach((name) => window.removeEventListener(name, stop)); };
  }, []);
  const inspect = useCallback((next) => setSubject(next), []);

  const travelTo = (id) => {
    setMenu(false);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    trip.current?.kill();
    trip.current = gsap.to(window, { scrollTo: { y: id ? `#${id}` : 0, autoKill: false }, duration: still ? 0 : 1.2, ease: "power3.inOut" });
  };

  useGSAP(() => {
    // Lazy content changes the page height, which would leave every trigger below it stale.
    let height = root.current.offsetHeight;
    const watcher = new ResizeObserver(() => {
      const now = root.current?.offsetHeight;
      if (!now || Math.abs(now - height) < 2) return;
      height = now;
      ScrollTrigger.refresh();
    });
    watcher.observe(root.current);

    const mm = gsap.matchMedia();
    mm.add({ wide: "(min-width: 1024px)", tall: "(max-width: 1023px)", moving: "(prefers-reduced-motion: no-preference)" }, (ctx) => {
      const { wide, moving } = ctx.conditions;
      const shots = wide ? SHOTS.wide : SHOTS.tall;
      const xyz = ([x, y, z]) => ({ x, y, z });
      const cut = (shot) => {
        Object.assign(director.cam, xyz(shot.cam));
        Object.assign(director.look, xyz(shot.look));
        [director.shiftX, director.shiftY] = shot.shift;
      };
      cut(shots.hero);
      if (!moving) return undefined;

      // One unit of timeline is one screen of scrolling. Chapter i holds from 2i to 2i + 1.
      const tl = gsap.timeline({
        defaults: { duration: 1, ease: "power2.inOut" },
        scrollTrigger: { trigger: ".story", start: "top top", end: "bottom bottom", scrub: 0.8 },
      });
      const fly = (shot, at) => tl
        .to(director.cam, xyz(shot.cam), at)
        .to(director.look, xyz(shot.look), at)
        .to(director, { shiftX: shot.shift[0], shiftY: shot.shift[1] }, at);
      const { travel, ledger } = director;

      tl.to({}, { duration: STORY * 2 - 1 }, 0);
      tl.to(".hero-strip", { autoAlpha: 0, y: 40, duration: 0.35, ease: "none" }, 0.35);
      tl.to(director, { solo: 1, duration: 0.7 }, 0.7);

      // Copy arrives line by line as the camera lands, and leaves as it takes off.
      gsap.utils.toArray(".chapter-copy").forEach((copy, i) => {
        const [title, ...rest] = copy.children;
        const said = rest.filter((el) => el.matches(".say"));
        const letters = SplitText.create(title, { type: "words,chars", mask: "words" }).chars;
        const words = SplitText.create(said, { type: "words" }).words;
        const at = i * 2 + 1.3;
        tl.fromTo(letters, { yPercent: 110 }, { yPercent: 0, duration: 0.25, stagger: { amount: 0.25 }, ease: "power3.out" }, at)
          .fromTo(words, { opacity: 0.08 }, { opacity: 1, duration: 0.1, stagger: { amount: 0.4 }, ease: "none" }, at + 0.15)
          .fromTo(rest.filter((el) => !said.includes(el)), { y: 60, opacity: 0 }, { y: 0, opacity: 1, duration: 0.4, stagger: 0.08, ease: "power2.out" }, at + 0.2)
          .to(copy, { opacity: 0, duration: 0.4, ease: "none" }, i * 2 + 3.05);
      });

      fly(shots.arrivals, 1);
      tl.to(travel, { ry: 0.12, duration: 1.4, ease: "none" }, 1.4);

      fly(shots.inspection, 3);
      tl.to(travel, { z: -1.1, ry: 0 }, 3).to(director, { scan: 1, duration: 0.6 }, 3.6);
      const score = { value: 0 };
      const paint = () => {
        const label = root.current?.querySelector(".score");
        if (label) label.textContent = Math.round(score.value);
      };
      paint();
      let sum = 0;
      suspect.signals.forEach((s, i) => {
        const at = 3.95 + i * 0.24;
        sum = Math.min(100, sum + s.weight);
        tl.fromTo(`.signal-${i}`, { opacity: 0.25 }, { opacity: 1, duration: 0.2, ease: "none" }, at)
          .fromTo(`.signal-bar-${i}`, { scaleX: 0 }, { scaleX: 1, duration: 0.2, ease: "none" }, at)
          .to(score, { value: sum, duration: 0.2, ease: "none", onUpdate: paint }, at);
      });
      tl.fromTo(".flight", { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.5, ease: "power1.inOut" }, 3.75);
      tl.to(travel, { z: 0.35, duration: 1, ease: "none" }, 3.95);

      fly(shots.verdict, 5);
      tl.to(director, { scan: 0, duration: 0.4 }, 5)
        .to(travel, { stamp: 1, duration: 0.02, ease: "none" }, 5.05)
        .to(travel, { x: 2.4, y: 0.82, z: 0.9, ry: 0.1 }, 5.1);

      fly(shots.daypass, 7);
      tl.to(travel, { y: -1.6, duration: 0.6, ease: "power2.in" }, 6.95)
        .set(ledger, { y: 1.12 }, 7)
        .to(ledger, { z: 0, duration: 0.7, ease: "none" }, 7)
        .to(ledger, { stamp: 1, duration: 0.02, ease: "none" }, 7.7)
        .to(ledger, { z: 2.6, y: 0.14, rx: -1.35, ry: 0, duration: 0.8, ease: "power2.out" }, 7.7)
        .fromTo(".pass", { yPercent: 30, rotate: 5, autoAlpha: 0 }, { yPercent: 0, rotate: 0, autoAlpha: 1, duration: 0.45, ease: "power2.out" }, 7.6);
      const clock = { left: 300 };
      tl.to(clock, {
        left: 0, duration: 0.95, ease: "none",
        onUpdate: () => {
          const el = root.current?.querySelector(".clock");
          if (el) el.textContent = `${Math.floor(clock.left / 60)}:${String(Math.round(clock.left % 60)).padStart(2, "0")}`;
        },
      }, 8.05).to(".pass", { opacity: 0.4, duration: 0.05 }, 8.95);

      const entrance = gsap.from(".hero-in", { y: 24, autoAlpha: 0, duration: 0.9, stagger: 0.1, delay: 0.45, ease: "power3.out", paused: true });
      const headline = gsap.from(SplitText.create(".hero-title", { type: "words,chars", mask: "words" }).chars, { yPercent: 110, duration: 0.8, stagger: 0.022, ease: "power4.out", paused: true });
      opened.then(() => { headline.play(); entrance.play(); });

      // The passport's code line is read out of its own filler characters.
      const code = gsap.utils.toArray(".decode > *").map((line) => [line, line.textContent]);
      code.forEach(([line, text], i) => {
        line.textContent = "<".repeat(text.length);
        gsap.to(line, {
          duration: 1.4, delay: i * 0.25, ease: "none",
          scrambleText: { text, chars: "<0123456789AKR", speed: 0.6 },
          scrollTrigger: { trigger: line, start: "top 92%", once: true },
        });
      });
      gsap.utils.toArray(".rise").forEach((el) => gsap.from(el, { y: 40, autoAlpha: 0, duration: 0.8, ease: "power3.out", scrollTrigger: { trigger: el, start: "top 85%", once: true } }));
      SplitText.create(".split", {
        type: "lines", mask: "lines", autoSplit: true,
        onSplit: (self) => gsap.from(self.lines, { yPercent: 110, duration: 1, stagger: 0.09, ease: "power4.out", scrollTrigger: { trigger: self.elements[0], start: "top 88%", once: true } }),
      });
      return () => code.forEach(([line, text]) => { line.textContent = text; });
    });
    return () => watcher.disconnect();
  }, { scope: root });

  return (
    <div ref={root} className="bg-page text-ink">
      <header className="fixed inset-x-0 top-0 z-50 px-3 pt-3 sm:px-5">
        <div className="relative mx-auto max-w-7xl rounded-xl border border-line-strong bg-card/95 backdrop-blur-sm">
          <div className="flex h-14 items-center justify-between gap-3 pr-2 pl-4 sm:pl-5 lg:h-[60px]">
            <button type="button" onClick={() => travelTo("")} aria-label="Back to the start" className="rounded-lg"><Wordmark /></button>
            <RouteBar stops={ROUTE} riderOf={riderOf} onTravel={travelTo} onArrive={setHere} />
            <span className="ml-auto truncate text-sm font-semibold text-signal lg:hidden">{here}</span>
            <div className="flex shrink-0 items-center gap-1">
              <Button variant="quiet" size="sm" className="hidden sm:inline-flex" onClick={onDocs}>Docs</Button>
              <Button variant="primary" size="sm" onClick={onStart}>Sign in</Button>
              <button type="button" onClick={() => setMenu(!menu)} aria-expanded={menu} aria-label={menu ? "Close menu" : "Open menu"} className="rounded-lg p-2 text-ink-2 lg:hidden">{menu ? <X size={20} strokeWidth={1.5} /> : <Menu size={20} strokeWidth={1.5} />}</button>
            </div>
          </div>
        </div>
        {menu && (
          <nav aria-label="Menu" className="mt-2 animate-fade-in rounded-xl border border-line-strong bg-card px-5 py-3 lg:hidden">
            {[...ROUTE, ["docs", "Docs"]].map(([id, label]) => (
              <button key={id} type="button" onClick={() => (id === "docs" ? onDocs() : travelTo(id))} className={cn("heading block w-full py-2.5 text-left text-xl", here === label && "text-signal")}>{label}</button>
            ))}
          </nav>
        )}
      </header>

      <main>
        <div className="story relative">
          <div className="sticky top-0 h-svh overflow-hidden">
            <Optional>
              <Suspense fallback={null}>
                <Checkpoint subjects={crossings} issued={recordedAt} director={director} paused={paused} onInspect={inspect} className="absolute inset-0 animate-fade-in" />
              </Suspense>
            </Optional>
            <div className="pointer-events-none absolute inset-0 bg-linear-to-t from-page from-35% to-transparent to-60% lg:right-auto lg:w-[58%] lg:bg-linear-to-r lg:from-55% lg:to-100%" />
          </div>

          <div className="relative -mt-[100svh]">
            <Chapter>
              <h1 className="hero-title text-[36px] leading-[1.04] heading text-balance sm:text-[54px] lg:text-[58px]">Every machine shows its papers</h1>
              <p className="hero-in mt-5 max-w-md text-[17px] leading-7 text-ink-2">AKIRA issues, inspects and revokes identities for the services, workers and AI agents behind your payments.</p>
              <div className="hero-in mt-7 flex gap-3 max-sm:*:flex-1 max-sm:*:px-2 max-sm:*:text-[15px]">
                <Button variant="primary" size="lg" onClick={onStart}>Open the console</Button>
                <Button size="lg" onClick={() => travelTo("arrivals")}>Follow a stolen key</Button>
              </div>
              <div className="hero-strip mt-7 flex h-16 max-w-md items-center gap-4 border-t border-line pt-4 lg:mt-12">
                <button type="button" onClick={() => setPaused(!paused)} aria-label={paused ? "Resume the checkpoint" : "Pause the checkpoint"} className="shrink-0 rounded-lg border border-line p-2.5 text-ink-2 transition-colors hover:border-line-strong hover:text-ink">
                  {paused ? <Play size={16} strokeWidth={1.5} /> : <Pause size={16} strokeWidth={1.5} />}
                </button>
                <p className="min-w-0 text-[13px] leading-5 text-ink-2"><span className="font-mono text-ink">{subject.name}</span><br />{subject.story}</p>
                <span className="ml-auto text-sm font-medium" style={{ color: verdictOf(subject.action).hex }}>{verdictOf(subject.action).word}</span>
              </div>
            </Chapter>

            <Chapter id="arrivals" title="02:14. Checkout-Worker lands">
              <P>Its papers are perfect. Real name, real scope, real key. A thief copied that key from a repository an hour ago, and a plain API key check would wave it through.</P>
              <P>AKIRA looks the key up by its SHA-256 fingerprint, then a Rust module opens the vaulted copy, compares the two and wipes the plaintext.</P>
              <p className="mt-6 flex flex-wrap items-center gap-2 text-sm text-ink-2">Allowed to {suspect.scopes.map((s) => <Scope key={s}>{s}</Scope>)}</p>
            </Chapter>

            <Chapter id="inspection" title="The key is right. The traveller is wrong">
              <P>Every machine has a baseline. This one works from New York, and it just called from Tokyo.</P>
              <WorldMap from="New York" to="Tokyo" className="mt-6 hidden max-w-md lg:[@media(min-height:760px)]:block" />
              <div className="mt-6 max-w-md">
                <p className="text-[64px] leading-none heading tabular-nums"><span className="score">{suspect.score}</span><span className="font-sans text-lg font-medium tracking-normal text-ink-3"> of 100 risk</span></p>
                <ul className="mt-5 space-y-3">
                  {suspect.signals.map((s, i) => (
                    <li key={s.signal} className={`signal-${i} grid grid-cols-[9.5rem_1fr_2.5rem] items-center gap-3 text-sm`}>
                      <span>{signalLabel(s.signal)}</span>
                      <span className="h-1.5 rounded-full bg-raised"><span className={`signal-bar-${i} block h-full origin-left rounded-full bg-signal`} style={{ width: `${s.weight * 2}%` }} /></span>
                      <span className="text-right tabular-nums">+{s.weight}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </Chapter>

            <Chapter id="verdict" title="Detained before the payment moves">
              <P>The request never reaches the payment code. The key is quarantined, its live tokens are revoked, administrators get an email and the reason goes in the ledger.</P>
              <P>Scoring took a median of {latency.p50} ms, and {latency.p95} ms at the 95th percentile, over {latency.samples} calls on a development laptop with a local database.</P>
              <div className="mt-6"><Stamp action={suspect.action} /></div>
            </Chapter>

            <Chapter id="daypass" title="Everyone else gets a day pass">
              <P>Honest machines leave the root key at home. They trade it for a pass with fewer scopes and a short life.</P>
              <div className="pass mt-6 grid max-w-md grid-cols-[1fr_auto] overflow-hidden rounded-xl bg-paper text-floor">
                <div className="p-5">
                  <p className="text-sm font-semibold">Day pass</p>
                  <p className="mt-4 font-mono text-[15px] font-medium">{regular.name}</p>
                  <p className="mt-1 font-mono text-[13px] text-[#625e50]">{regular.scopes.join(" ")}</p>
                </div>
                <div className="flex w-32 flex-col justify-between border-l-2 border-dashed border-floor/30 p-5">
                  <p className="text-xs text-[#625e50]">Expires in</p>
                  <p className="clock font-mono text-3xl font-medium tabular-nums">5:00</p>
                </div>
              </div>
            </Chapter>
          </div>
        </div>

        <section id="desk" className="overflow-hidden border-t border-line bg-page">
          <div className="mx-auto grid max-w-7xl gap-14 px-5 py-24 sm:px-8 lg:grid-cols-[1fr_1.2fr] lg:items-center lg:py-32">
            <div>
              <h2 className="split text-4xl leading-[1.08] heading text-balance sm:text-[44px]">Your turn at the desk</h2>
              <p className="mt-5 max-w-md text-[17px] leading-7 text-ink-2">Four machines are in line. Stamp each one, then see what the engine decided when it scored the same request.</p>
            </div>
            <div className="rise isolate"><Desk queue={QUEUE} issued={recordedAt} /></div>
          </div>
        </section>

        <section aria-label="Signals the engine scores" className="border-t border-line bg-floor py-10">
          <p className="px-5 text-center text-[15px] text-ink-2">{SIGNALS.length} warning signs, and the points each one adds</p>
          <div className="mt-7 space-y-3">
            {[SIGNALS.slice(0, SIGNALS.length / 2), SIGNALS.slice(SIGNALS.length / 2)].map((half, i) => (
              <Marquee key={i} reverse={i === 1} className="[--gap:0.75rem]">
                {half.map(([id, weight]) => <span key={id} className="flex items-center gap-3 rounded-lg border border-line bg-card px-4 py-2.5 text-[15px] whitespace-nowrap">{signalLabel(id)} <span className="font-mono text-signal">{weight > 0 && "+"}{weight}</span></span>)}
              </Marquee>
            ))}
          </div>
        </section>

        <section id="record" className="relative bg-paper text-floor">
          <div className="mx-auto grid max-w-7xl gap-12 px-5 py-24 sm:px-8 lg:grid-cols-[1fr_1.2fr] lg:py-32">
            <div className="lg:sticky lg:top-32 lg:self-start">
              <h2 className="split text-4xl leading-[1.08] heading text-balance sm:text-[44px]">Now try to cover it up</h2>
              <p className="mt-5 max-w-md text-[17px] leading-7 text-[#4d4a3f]">Every decision is signed together with the signature before it. This is a small working copy, signed in your browser. Change a word or delete a line, and see what the ledger says.</p>
            </div>
            <div className="rise"><ChainDemo /></div>
          </div>
        </section>

        <Build onDocs={onDocs} />

        <section className="overflow-hidden border-t border-line bg-signal text-floor">
          <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-8 px-5 pt-20 pb-12 sm:px-8 md:flex-row md:items-end">
            <h2 className="split max-w-3xl text-4xl leading-[1.05] heading text-balance sm:text-6xl">Issue your first machine passport</h2>
            <button type="button" onClick={onStart} className="h-12 shrink-0 rounded-lg bg-floor px-5 font-medium text-ink transition-colors hover:bg-raised focus-visible:outline-floor">Open the console</button>
          </div>
          <Mrz name="Your next service" id="AKIRA0001" issued={recordedAt} className="decode mx-auto max-w-7xl px-5 pb-12 text-[clamp(11px,3.1vw,43px)] sm:px-8" />
        </section>
      </main>

      <footer className="mx-auto flex max-w-7xl flex-wrap justify-between gap-3 px-5 py-8 text-[13px] text-ink-3 sm:px-8">
        <span>AKIRA, a non-human identity gateway</span>
        <span>The theft is a story. Its scores were recorded from the risk engine on {recordedAt}</span>
      </footer>
    </div>
  );
}

const P = ({ children }) => <p className="say mt-4 max-w-md text-[17px] leading-7 text-ink-2">{children}</p>;

/** Two screens tall: the copy holds for one while the scene plays, then scrolls away. */
function Chapter({ id, title, children }) {
  return (
    <section id={id} className="h-[200svh] last:h-[200svh] motion-reduce:h-auto motion-reduce:min-h-svh">
      <div className="sticky top-0 mx-auto flex h-svh max-w-7xl flex-col justify-end px-5 pt-20 pb-8 sm:px-8 lg:justify-center lg:pb-10 motion-reduce:static">
        <div className={cn("max-w-xl", title && "chapter-copy")}>
          {title && <h2 className="text-[32px] leading-[1.08] heading text-balance sm:text-[44px]">{title}</h2>}
          {children}
        </div>
      </div>
    </section>
  );
}

function Build({ onDocs }) {
  const [sample, setSample] = useState("curl");
  return (
    <section id="build" className="bg-floor">
      <div className="mx-auto grid max-w-7xl gap-12 px-5 py-24 sm:px-8 lg:grid-cols-[1fr_1.35fr] lg:items-center lg:py-32">
        <div>
          <h2 className="split text-4xl leading-[1.08] heading text-balance sm:text-[44px]">Two calls to cross the border</h2>
          <p className="mt-5 max-w-md text-[17px] leading-7 text-ink-2">No SDK to install. Ask for less than your key holds, and that is all the pass will open.</p>
          <Button className="mt-7" onClick={onDocs}>Read the docs</Button>
        </div>
        <div className="rise min-w-0 rounded-2xl border border-line bg-card">
          <div className="border-b border-line p-3"><SegmentedControl label="Sample language" options={[["curl", "cURL"], ["node", "Node.js"]]} value={sample} onChange={setSample} /></div>
          <pre tabIndex={0} className="custom-scrollbar min-h-80 overflow-x-auto p-5 font-mono text-[13px] leading-6 text-ink-2"><Suspense fallback={SAMPLES[sample]}><Terminal key={sample} text={SAMPLES[sample]} /></Suspense></pre>
        </div>
      </div>
    </section>
  );
}
