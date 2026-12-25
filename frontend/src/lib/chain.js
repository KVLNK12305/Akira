/** A small version of AKIRA's ledger, signed with real HMAC-SHA256 in the browser. */
const enc = new TextEncoder();
const hex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");

export const newKey = () => crypto.subtle.generateKey({ name: "HMAC", hash: "SHA-256" }, false, ["sign"]);

const sign = async (key, entry, previous) =>
  hex(await crypto.subtle.sign("HMAC", key, enc.encode(JSON.stringify([entry.seq, entry.text, previous]))));

export async function seal(key, entries) {
  const out = [];
  let previous = "GENESIS";
  for (const e of entries) {
    const signature = await sign(key, e, previous);
    out.push({ ...e, previous, signature });
    previous = signature;
  }
  return out;
}

/** The same three checks the server runs: gap, link, signature. */
export async function verify(key, entries) {
  let last = null;
  const verdicts = [];
  for (const e of entries) {
    let fault = "";
    if (last && e.seq !== last.seq + 1) fault = `Entry ${last.seq + 1} is missing`;
    else if (last && e.previous !== last.signature) fault = "Does not link to the entry before";
    else if ((await sign(key, e, e.previous)) !== e.signature) fault = "Signature does not match";
    verdicts.push(fault);
    last = e;
  }
  return verdicts;
}
