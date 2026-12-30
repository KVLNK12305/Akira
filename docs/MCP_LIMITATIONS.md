# AKIRA MCP V1 — Explicit Security Limitations

In accordance with strict application security principles, this document provides an honest, comprehensive list of what the **V1 Model Context Protocol (MCP)** implementation protects against, and what is explicitly deferred or out of scope for V1.

---

## 1. Transport Layer Binding: JWT-SVID vs. Native mTLS Socket

- **Current Implementation (V1)**: The MCP session is bound to an ephemeral, cryptographically signed JWT-SVID. The token's signature, expiry, database revocation status, and parent key status are re-verified on **every single tool invocation** (no connection caching).
- **V1 Limitation**: Client cert-based mutual TLS (mTLS) termination where the client's X.509 certificate is bound directly to the TCP socket is not yet implemented at the Bun HTTP server layer. An attacker who steals an in-flight ephemeral token before it expires (5 minutes by default, 1 hour at most) can still use it. Outside MCP, a new address adds 25 points (`TOKEN_REPLAY`) but does not block the request by itself. MCP calls do not compare addresses.
- **V2 Roadmap**: Implement mTLS socket peer-certificate extraction via Envoy or NGINX ingress.

---

## 2. Distributed Rate Limiting

- **Current Implementation (V1)**: Sliding-window rate limiting and closed-loop abuse tracking are held in high-speed in-process memory (`backend/src/mcp/rate-limit.js`).
- **V1 Limitation**: If AKIRA is scaled horizontally across multiple Bun container replicas behind a load balancer without sticky sessions, rate limits are enforced per-replica rather than globally.
- **V2 Roadmap**: Introduce an optional Redis/Valkey cluster for distributed atomic token-bucket synchronization.

---

## 3. Autonomous Write-Action Containment Tools

- **Current Implementation (V1)**: AI agents are exposed to investigation, risk scoring, baseline telemetry, and controlled attack simulations on eligible test targets.
- **Intentional Design Limitation**: AI agents are **NOT** permitted to execute autonomous permanent containment (e.g. `quarantine_nhi`, `rotate_root_credential`, `disable_identity`) without human-in-the-loop approval. AKIRA's core philosophy mandates that the LLM is an investigator and caller, never the final security decider.
- **V2 Roadmap**: Interactive human-in-the-loop approval workflows where the agent proposes containment and a human SOC analyst signs off via WebAuthn or one-time approval tokens.

---

## 4. LLM Hallucination of Legitimate Object IDs

- **Current Implementation (V1)**: Strict schema validation ensures every `keyId` is a valid 24-character hexadecimal ObjectId, and `confused-deputy.js` verifies the caller has ownership rights.
- **V1 Limitation**: Schema validation cannot prevent a model from hallucinating a valid 24-character hex ID that belongs to its own tenant but isn't the identity the analyst intended to inspect.

---

## 5. Multi-Tenant Organizational Hierarchies

- **Current Implementation (V1)**: The confused-deputy module enforces owner-level matching (`target.owner === caller.owner`).
- **V1 Limitation**: Complex enterprise hierarchies (e.g. parent conglomerates, sub-accounts, business unit boundaries, or departmental cross-grants) are not yet represented in AKIRA's data model.

---

## 6. Threat Intelligence Coverage

- **Current Implementation (V1)**: Geolocation and IP reputation use a small table built into the code.
- **V1 Limitation**: Addresses outside that table have no location, so geographic signals only fire for the ranges it lists.

---

## 7. Protocol Revision

- **Current Implementation (V1)**: MCP `2024-11-05`, with an `initialize` handshake.
- **V1 Limitation**: The `2026-07-28` revision removes sessions and that handshake, and requires `server/discover`. The SSE route does not return responses over the stream, so standard SSE clients cannot use it. Use stdio or plain POST.

## 8. Shared Token Audience

- **V1 Limitation**: Payment tokens and MCP tokens share the audience `akira-data-plane`. The current MCP specification requires servers to accept only tokens issued for them.
