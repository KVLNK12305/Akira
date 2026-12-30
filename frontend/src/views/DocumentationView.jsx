import { SIGNALS } from "../data/signals";
import { useState } from "react";
import { ArrowLeft, Check, Copy } from "lucide-react";
import { ChainDemo } from "../components/ChainDemo";
import { ExchangeFigure, McpFigure, RequestFigure, ScoreFigure } from "../components/DocsFigures";
import { McpLab } from "../components/McpLab";
import { Button, Scope, Wordmark } from "../components/UI/kit";
import recording from "../data/verdicts.json";
import { cn } from "../lib/cn";
import { signalLabel } from "../lib/passport";

const ENDPOINTS = [
  ["People", "Session cookie or bearer token", [
    ["POST", "/api/auth/login", "Check the password and open a sign-in challenge"],
    ["POST", "/api/auth/mfa-setup", "Secret and QR link for a new authenticator"],
    ["POST", "/api/auth/verify-mfa", "Answer the challenge with a code. Ends in a session"],
    ["GET", "/api/keys", "List your keys, or every key as admin or auditor"],
    ["POST", "/api/keys/generate", "Issue a key. The secret is returned once"],
    ["POST", "/api/keys/:id/rotate", "Replace a key's secret"],
    ["GET", "/api/audit-logs/export", "Signed export of the ledger"],
    ["GET", "/api/v1/risk/events", "Scored requests, newest first"],
    ["POST", "/api/v1/risk/containment/:id/quarantine", "Lock a machine out"],
    ["POST", "/api/v1/risk/containment/:id/release", "Let it back in. Administrators only"],
    ["POST", "/api/v1/policies", "Add a containment policy. Administrators only"],
  ]],
  ["Machines", "Root key or short-lived token", [
    ["POST", "/api/v1/token/issue", "Trade a root key for a token"],
    ["POST", "/api/v1/payment/charge", "Needs payment:initiate"],
    ["POST", "/api/v1/payment/settle", "Needs payment:settle"],
    ["POST", "/api/v1/payment/refund", "Needs refund:process"],
    ["GET", "/api/v1/ledger/transactions", "Needs ledger:read"],
  ]],
  ["AI agents", "Short-lived token with an mcp: scope", [
    ["POST", "/api/v1/mcp", "JSON-RPC 2.0 endpoint for MCP"],
    ["GET", "/api/v1/mcp/tools", "The tool catalogue"],
    ["GET", "/api/v1/mcp/audit/verify-chain", "Recompute the audit chain"],
  ]],
];

const TOOLS = [
  ["get_nhi_profile", "mcp:nhi:read", "Status, scopes and learning state"],
  ["get_risk_score", "mcp:risk:read", "Current score and containment state"],
  ["get_risk_events", "mcp:risk:read", "Scored requests"],
  ["get_behavioral_baseline", "mcp:baseline:read", "What normal looks like"],
  ["investigate_nhi", "mcp:forensics:read", "Everything about one machine"],
  ["simulate_attack", "mcp:simulation:execute", "Drill an identity marked simulation-eligible"],
];

const ISSUE = `curl -X POST http://localhost:5001/api/v1/token/issue \\
  -H "Authorization: Bearer $AKIRA_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"scopes": ["ledger:read"], "ttl": 300}'`;
const REPLY = `{
  "token": "eyJhbGciOiJIUzI1NiIs...",
  "type": "ephemeral_svid",
  "expiresIn": 300,
  "expiresAt": "2026-12-25T16:05:00.000Z",
  "scopes": ["ledger:read"],
  "jti": "5b0e1c1e-..."
}`;
const NODE = `const api = "http://localhost:5001/api/v1";

export async function withToken(scopes, call) {
  const res = await fetch(\`\${api}/token/issue\`, {
    method: "POST",
    headers: {
      Authorization: \`Bearer \${process.env.AKIRA_KEY}\`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ scopes, ttl: 300 }),
  });
  if (!res.ok) throw new Error((await res.json()).error);
  const { token } = await res.json();
  return call({ Authorization: \`Bearer \${token}\` });
}

const ledger = await withToken(["ledger:read"], (headers) =>
  fetch(\`\${api}/ledger/transactions\`, { headers }).then((r) => r.json())
);`;
const MCP_CALL = `curl -X POST http://localhost:5001/api/v1/mcp \\
  -H "Authorization: Bearer $TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{
    "jsonrpc": "2.0", "id": 1, "method": "tools/call",
    "params": { "name": "get_risk_score", "arguments": { "keyId": "<24 hex id>" } }
  }'`;

const H = ({ children }) => <h2 className="mt-12 mb-3 text-xl heading">{children}</h2>;
const P = ({ children }) => <p className="mb-4 max-w-[68ch] leading-7 text-ink-2">{children}</p>;

const PAGES = [
  { id: "overview", label: "How it works", title: "How AKIRA works", body: () => (
    <>
      <P>AKIRA stands between machines and the APIs they call. Each service, worker or agent holds one credential, and every request is scored before it is let through.</P>
      <RequestFigure />
      <H>Two kinds of caller</H>
      <P>People sign in with a password and a code from an authenticator app, then manage keys, policies and quarantines. Machines never sign in. They present a root key, or better, a short-lived token bought with one.</P>
      <H>What is stored</H>
      <P>The secret is encrypted with AES-256-GCM and indexed by its SHA-256 fingerprint. Lookups use the fingerprint. The encrypted copy is opened inside a Rust library, compared, and wiped there.</P>
      <H>What happens on a bad score</H>
      <P>At a critical score the key is quarantined, its live tokens are revoked, administrators are emailed and the event is written to the ledger. Only an administrator can release it.</P>
    </>
  ) },
  { id: "quickstart", label: "Quickstart", title: "Make your first call", body: () => (
    <>
      <P>Issue a key in the console with the ledger:read scope and keep it in an environment variable. Then trade it for a token.</P>
      <ExchangeFigure />
      <Code title="Issue a token" text={ISSUE} />
      <Code title="Reply" text={REPLY} />
      <P>Tokens live between 30 seconds and one hour. Scopes your key does not hold are dropped from the token without an error, so check the scopes in the reply.</P>
      <H>From Node.js</H>
      <P>There is no SDK to install. This helper is enough.</P>
      <Code title="akira.js" text={NODE} />
    </>
  ) },
  { id: "risk", label: "Risk scoring", title: "How a request is scored", body: () => (
    <>
      <P>Scoring is a set of weighted rules checked against each machine's baseline. It is not a trained model, so every point can be traced to a named signal. Points add up and stop at 100.</P>
      <P>A machine has a baseline after ten requests. From 25 points a request is medium risk, from 50 it is flagged, and from 75 the machine is quarantined. That last line drops to 65 for settlement and refund scopes, and to 60 after repeated violations.</P>
      <P>In a local run the engine took a median of {recording.latency.p50} ms, and {recording.latency.p95} ms at the 95th percentile, over {recording.latency.samples} calls. Requests made with a short-lived token are scored too, and one used from a new address gets extra points.</P>
      <H>Try it</H>
      <ScoreFigure signals={SIGNALS} />
      <H>Signals</H>
      <ul className="divide-y divide-line border-y border-line text-sm">
        {SIGNALS.map(([id, weight, body]) => (
          <li key={id} className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-0.5 py-2.5 sm:grid-cols-[13rem_1fr_3rem]">
            <span>{signalLabel(id)}</span>
            <span className="order-last col-span-2 text-ink-2 sm:order-none sm:col-span-1">{body}</span>
            <span className="text-right tabular-nums">+{weight}</span>
          </li>
        ))}
      </ul>
      <div className="h-6" />
      <P>A matching containment policy adds 20 more and contains the machine whatever the total.</P>
    </>
  ) },
  { id: "mcp", label: "AI agents and MCP", title: "Give an agent a passport", body: () => (
    <>
      <P>An AI agent is one more machine. It gets its own key, trades it for a token, and calls AKIRA's tools over the Model Context Protocol. It can look, and it can run drills where they are allowed. It cannot quarantine or release anything itself.</P>
      <McpFigure />
      <Code title="Call a tool" text={MCP_CALL} />
      <H>Tools</H>
      <ul className="divide-y divide-line border-y border-line text-sm">
        {TOOLS.map(([name, scope, body]) => (
          <li key={name} className="grid gap-x-6 gap-y-1.5 py-3 sm:grid-cols-[13rem_1fr_auto] sm:items-center"><span className="font-mono text-[13px]">{name}</span><span className="text-ink-2">{body}</span><span><Scope>{scope}</Scope></span></li>
        ))}
      </ul>
      <H>What to know before you connect a client</H>
      <P>The server speaks protocol revision 2024-11-05. Replies come back on the POST itself, so clients that wait for them on the older SSE stream will not work. Use plain HTTP or the stdio entry point.</P>
    </>
  ) },
  { id: "lab", label: "MCP lab", title: "Five calls, five answers", wide: true, body: () => (
    <>
      <P>These requests went through the real MCP dispatcher on {recording.recordedAt} against a local database. Nothing here is live, and nothing is scripted by hand.</P>
      <McpLab />
    </>
  ) },
  { id: "ledger", label: "Audit ledger", title: "What the ledger can and cannot prove", body: () => (
    <>
      <P>Each entry is signed with HMAC-SHA256 over its contents and the signature before it. Edit one, drop one from the middle or reorder them, and verification fails. The copy below is signed in your browser, so break it.</P>
      <div className="my-8 rounded-xl bg-paper p-5"><ChainDemo insider /></div>
      <H>What the links alone miss</H>
      <P>Delete the last entry above. The rest still verifies, because no link points forward. The real ledger closes that gap with a signed record of its newest entry. Then edit any entry and sign it all again. That verifies too, since whoever holds the master key can rebuild every signature.</P>
      <P>So the ledger is tamper-evident against someone with database access, and not against someone with the master key. In production each signature is also printed to the host's logs, so a rewritten ledger can be caught by comparing the two.</P>
    </>
  ) },
  { id: "endpoints", label: "Endpoints", title: "Endpoints", body: () => ENDPOINTS.map(([who, auth, rows]) => (
    <section key={who} className="mb-10">
      <h2 className="text-xl heading">{who}</h2>
      <p className="mt-1 mb-4 text-sm text-ink-2">{auth}</p>
      <ul className="divide-y divide-line border-y border-line text-sm">
        {rows.map(([method, path, body]) => (
          <li key={method + path} className="grid grid-cols-[3rem_1fr] gap-x-3 gap-y-1 py-2.5 md:grid-cols-[3rem_1.3fr_1fr]"><span className="font-mono text-[13px] text-signal">{method}</span><span className="min-w-0 font-mono text-[13px] break-words">{path}</span><span className="col-start-2 text-ink-2 md:col-start-3">{body}</span></li>
        ))}
      </ul>
    </section>
  )) },
  { id: "errors", label: "Errors", title: "When AKIRA says no", body: () => (
    <>
      <dl className="divide-y divide-line border-y border-line">
        {[
          ["401", "Not recognised", "The key or token is missing, malformed, unknown, expired or revoked."],
          ["403", "Recognised, refused", "The scope is missing, or the machine is quarantined. A quarantine reply carries the status QUARANTINED and the reason."],
          ["429", "Too many requests", "The address passed the API rate limit. Wait for the window to reset."],
          ["500", "Something broke", "The gateway could not finish. The request was not completed."],
        ].map(([code, name, body]) => (
          <div key={code} className="grid gap-x-6 gap-y-1 py-4 sm:grid-cols-[3.5rem_12rem_1fr]"><dt className="font-mono text-signal">{code}</dt><dd className="font-medium">{name}</dd><dd className="text-[15px] leading-6 text-ink-2">{body}</dd></div>
        ))}
      </dl>
      <H>MCP refusals</H>
      <P>MCP errors use the JSON-RPC error object. The reason is in error.data.code, for example INSUFFICIENT_SCOPE, CONFUSED_DEPUTY_BOUNDARY_VIOLATION or TARGET_NOT_SIMULATION_ELIGIBLE.</P>
    </>
  ) },
];

export function DocumentationView({ section, onSection, onBack, signedIn }) {
  const page = PAGES.find((p) => p.id === section) || PAGES[0];
  const next = PAGES[PAGES.indexOf(page) + 1];
  return (
    <div className="min-h-svh bg-page text-ink">
      <header className="sticky top-0 z-20 border-b border-line bg-floor">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
          <Wordmark />
          <Button variant="quiet" size="sm" onClick={onBack}><ArrowLeft size={16} strokeWidth={1.5} />{signedIn ? "Console" : "Home"}</Button>
        </div>
      </header>
      <div className="mx-auto max-w-6xl gap-12 px-5 sm:px-8 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)]">
        <nav aria-label="Documentation" className="custom-scrollbar -mx-5 flex gap-1 overflow-x-auto px-5 py-3 lg:sticky lg:top-16 lg:mx-0 lg:block lg:space-y-0.5 lg:self-start lg:px-0 lg:py-10">
          {PAGES.map((p) => (
            <button key={p.id} type="button" aria-current={p === page ? "page" : undefined} onClick={() => onSection(p.id)} className={cn("block rounded-lg px-3 py-2 text-left text-sm whitespace-nowrap transition-colors lg:w-full", p === page ? "bg-raised text-ink" : "text-ink-2 hover:text-ink")}>{p.label}</button>
          ))}
        </nav>
        <main key={page.id} className="min-w-0 animate-fade-in pt-6 pb-24 lg:pt-10">
          <h1 className="mb-6 text-[32px] leading-tight heading">{page.title}</h1>
          <div className={page.wide ? "" : "max-w-3xl"}>{page.body()}</div>
          {next && <Button className="mt-12" onClick={() => onSection(next.id)}>Next: {next.label}</Button>}
        </main>
      </div>
    </div>
  );
}

function Code({ title, text }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setCopied(false); }
  };
  return (
    <figure className="my-6 overflow-hidden rounded-xl border border-line bg-card">
      <figcaption className="flex items-center justify-between border-b border-line py-1.5 pr-1.5 pl-4 text-[13px] text-ink-2">
        {title}
        <Button variant="quiet" size="sm" onClick={copy}>{copied ? <Check size={16} strokeWidth={1.5} /> : <Copy size={16} strokeWidth={1.5} />}{copied ? "Copied" : "Copy"}</Button>
      </figcaption>
      <pre tabIndex={0} className="custom-scrollbar overflow-x-auto p-4 font-mono text-[13px] leading-6">{text}</pre>
    </figure>
  );
}
