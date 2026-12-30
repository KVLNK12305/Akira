/** After Aceternity UI's World Map (ui.aceternity.com). The dots are a static file made with `dotted-map`,
 *  and these points use the same projection. The parent animates `.flight`, whose length is 1. */
const FROM = [31.5, 25.98];
const TO = [97.5, 27.71];

export function WorldMap({ from, to, className }) {
  return (
    <figure className={className}>
      <svg viewBox="0 0 109 60" role="img" aria-label={`${from} to ${to}`} className="block w-full overflow-visible">
        <image href="/world.svg" width="109" height="60" />
        <path className="flight" pathLength="1" strokeDasharray="1" d={`M${FROM} Q64.5 -6 ${TO}`} fill="none" stroke="var(--color-signal)" strokeWidth="0.6" strokeLinecap="round" />
        {[[FROM, from, "end", -2], [TO, to, "start", 2]].map(([[x, y], label, anchor, dx]) => (
          <g key={label}>
            <circle cx={x} cy={y} r="1.2" fill="var(--color-signal)" />
            <text x={x + dx} y={y + 1.3} textAnchor={anchor} fontSize="3.6" fontWeight="500" fill="var(--color-ink)" stroke="var(--color-page)" strokeWidth="1.2" paintOrder="stroke">{label}</text>
          </g>
        ))}
      </svg>
    </figure>
  );
}
