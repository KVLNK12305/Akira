/** Machine passports: ICAO 9303 style machine-readable zone and a face drawn from the key fingerprint. */

const WEIGHTS = [7, 3, 1];
const valueOf = (ch) => (ch === "<" ? 0 : /\d/.test(ch) ? Number(ch) : ch.charCodeAt(0) - 55);

export const checkDigit = (text) =>
  String([...text].reduce((sum, ch, i) => sum + valueOf(ch) * WEIGHTS[i % 3], 0) % 10);

const clean = (text) => String(text || "").toUpperCase().replace(/[^A-Z0-9]+/g, "<").replace(/^<+|<+$/g, "");
const pad = (text, length) => text.slice(0, length).padEnd(length, "<");
const yymmdd = (date) => date.toISOString().slice(2, 10).replaceAll("-", "");

/** Two 44 character lines, laid out like a passport data page with "AKR" as the issuing state. */
export const mrz = ({ name, id, issued, expires }) => {
  const from = new Date(issued || Date.now());
  const to = new Date(expires || from.getTime() + 30 * 864e5);
  const number = pad(clean(id).slice(-9), 9);
  const start = yymmdd(from);
  const end = yymmdd(to);
  const personal = pad("", 14);
  const head = `${number}${checkDigit(number)}`;
  const tail = `${start}${checkDigit(start)}`;
  const last = `${end}${checkDigit(end)}${personal}${checkDigit(personal)}`;
  return [pad(`P<AKR${clean(name)}`, 44), `${head}AKR${tail}M${last}${checkDigit(head + tail + last)}`];
};

/** 5x5 mirrored cells from any string, so one identity always has the same face. */
export const faceCells = (seed) => {
  let h = 2166136261;
  for (const ch of String(seed)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const cells = [];
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 3; x++) {
      h = Math.imul(h ^ (h >>> 13), 1540483477);
      if ((h >>> 5) & 1) {
        cells.push([x, y]);
        if (x < 2) cells.push([4 - x, y]);
      }
    }
  }
  return cells;
};

export const VERDICT = {
  ALLOWED: { word: "Cleared", tone: "clear", hex: "#4cc38a", ink: "#1f7a50" },
  FLAGGED: { word: "Flagged", tone: "hold", hex: "#e0914a", ink: "#a85a14" },
  CONTAINED: { word: "Detained", tone: "deny", hex: "#e5484d", ink: "#b3262b" },
};
export const verdictOf = (action) => VERDICT[action] || VERDICT.ALLOWED;

export const signalLabel = (signal) => {
  const words = String(signal).toLowerCase().replaceAll("_", " ").replace(/\bip\b/, "IP");
  return words[0].toUpperCase() + words.slice(1);
};
