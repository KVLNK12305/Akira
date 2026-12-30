# AKIRA

**Passport control for machines.** AKIRA issues, inspects and revokes identities for services, workers and AI agents.

A stolen API key looks exactly like a real one. AKIRA also checks whether the caller behaves like the machine that owns the key. If it does not, the key is quarantined before the request reaches your payment code.

> Research prototype for a cyber security course. Read [where it falls short](docs/NHI_RESEARCH.md) before relying on it.

## What it does

**For people**
- Password sign-in with Argon2id, then a six-digit code from an authenticator app (TOTP, RFC 6238)
- Three roles: `Admin`, `Developer` and `Auditor`, with requests to change role

**For machines**
- API keys encrypted with AES-256-GCM, looked up by SHA-256 fingerprint, and shown once
- A Rust module that opens the vaulted copy, compares it, and wipes the plaintext
- Short-lived tokens (30 seconds to 1 hour) with fewer scopes than the root key
- Scopes for payments, refunds, ledger, data and MCP tools

**For bad days**
- Every request, with a root key or a short-lived token, is scored from 0 to 100 against that machine's own baseline
- At the critical score the key is quarantined, its tokens are revoked and administrators are emailed
- Only an administrator can release a machine or change policies
- Your own containment policies on top of the standard thresholds
- An audit ledger where each entry is signed together with the one before, plus a signed record of the newest entry

**For AI agents**
- Six tools over the Model Context Protocol, each with its own scope and rate limit
- Free text is labelled as untrusted before a model sees it
- Attack simulations only on machines marked as eligible

## How scoring works

Scoring is a set of weighted rules, not a trained model, so every point has a name. Points add up and stop at 100.

| Signal | Points | Signal | Points |
| :--- | ---: | :--- | ---: |
| Compromised credential | 50 | Suspicious pattern | 25 |
| Failed attestation | 45 | Velocity spike | 25 |
| Impossible travel | 45 | High value scope | 20 |
| Excessive refund | 45 | Ledger anomaly | 20 |
| Expired credential | 40 | Sensitive operation | 20 |
| Malicious IP | 40 | Unusual endpoint | 20 |
| IP deviation | 35 | Policy match | 20 |
| Scope escalation | 35 | Concurrent sessions | 15 |
| Stale token, high value | 35 | Time anomaly | 15 |
| Credential aging | 30 | New identity | 5 |
| Geo anomaly | 30 | Token replay | 25 |
| Device anomaly | 25 | | |

From 25 a request is medium risk, from 50 it is flagged, and from 75 the machine is quarantined. That last line drops to 65 for high value scopes and 60 after repeated violations.

On a development laptop with a local database, scoring took a median of 2.8 ms and 5.3 ms at the 95th percentile, over 200 calls. Reproduce it with `backend/scripts/record-verdicts.mjs`.

## The console

- **Overview:** verdicts over time, the signals that fire most, working hours per machine, and who holds which scope
- **Key vault, Threat sentinel, Audit ledger, Access and Guardian Eye**
- **Ctrl K** (or ⌘K) jumps to any page, action or machine
- The landing page follows one stolen key through the checkpoint. Its verdicts are recorded from the real engine, not written by hand

## Stack

| Layer | Technology |
| :--- | :--- |
| Backend | Bun, Express 5, MongoDB |
| Native module | Rust over Bun FFI |
| Frontend | React 18, Vite (Rolldown), Tailwind CSS 4 |
| Components | Base UI, Sonner, cmdk, NumberFlow, input-otp, qrcode.react |
| Motion | GSAP ScrollTrigger and three.js |

## Quick start

You need Bun, Node.js 20 or later, pnpm, MongoDB, and a Rust toolchain to build the native module.

```bash
git clone https://github.com/KVLNK12305/Akira.git
cd Akira/backend
cp .env.example .env   # then fill in MONGO_URI, MASTER_KEY, JWT_SECRET and TOKEN_SECRET
bun install
# Generate MASTER_KEY and JWT_SECRET separately: openssl rand -hex 32
# The server will not start without a valid MASTER_KEY.
bun dev                # http://localhost:5001
```

```bash
cd ../frontend
cp .env.example .env
pnpm install
pnpm dev               # http://localhost:5173
```

The first sign-in emails one code to confirm the inbox, then pairs an authenticator app. Later sign-ins send no mail. In development, the emailed code is also printed in the backend console.

### Tests

The suites write to the database in `MONGO_URI`. **Point it at a local, disposable one first.**

```bash
cd backend
export MONGO_URI=mongodb://127.0.0.1:27017/akira_test
bun test tests         # configuration checks, no database
bun test_mcp_hardened.js
bun test_risk_engine.js
bun test_brutal_framework.js
bun test_sudo_logic.js
bun test_mfa_login.js
bun test_security_fixes.js  # local databases only, it empties the database first

cd ../frontend && pnpm lint && pnpm build
```

---

## API Reference

### 1. Human Auth & Profile Governance
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/auth/login` | Check the password and return a sign-in challenge ID |
| `POST` | `/api/auth/mfa-setup` | Secret and `otpauth://` link for a new authenticator |
| `POST` | `/api/auth/verify-mfa` | Answer the challenge with an emailed, authenticator or recovery code |
| `POST` | `/api/auth/resend-mfa` | Resend the emailed code during first-time setup |
| `POST` | `/api/auth/google` | Sign in with a Google access token |
| `GET` | `/api/auth/me` | Rehydrate authenticated user session |
| `GET` | `/api/auth/logout` | Revoke session cookies and clear tokens |
| `PUT` | `/api/users/update-profile` | Update username and avatar URL |
| `POST` | `/api/users/upload-avatar` | Upload profile image (JPEG/PNG, automated file check) |
| `POST` | `/api/users/change-password` | New password plus an authenticator code. Signs out other sessions |
| `GET` | `/api/users` | List platform user identities (Admin only) |
| `PUT` | `/api/users/:id/role` | Change a role (Admin only) |
| `POST` | `/api/access/request` | Submit role elevation request |
| `PUT` | `/api/access/request/:id` | Approve or reject a role request (Admin only) |

### 2. Machine Credential Plane
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/keys/generate` | Issue new AES-256-GCM encrypted API Key with scopes |
| `GET` | `/api/keys` | List active credentials, fingerprints, status, & risk scores |
| `POST` | `/api/keys/:id/rotate` | Replace the secret |
| `DELETE` | `/api/keys/:id` | Revoke and purge machine credential |
| `POST` | `/api/v1/token/issue` | Trade a root key for a short-lived token |
| `POST` | `/api/v1/token/revoke` | Revoke a short-lived token (key owner or Admin) |
| `POST` | `/api/v1/nhi-validate` | Walk a key through the handshake (Guardian Eye) |

### 3. Risk and containment
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/v1/risk/events` | Scored requests, newest first, paginated |
| `GET` | `/api/v1/risk/stats` | Totals, severity split and most frequent signals |
| `GET` | `/api/v1/risk/profiles` | List all learned machine behavioral baselines |
| `GET` | `/api/v1/risk/profile/:keyId` | Inspect behavioral baseline for a specific machine identity |
| `POST` | `/api/v1/risk/containment/:keyId/quarantine` | Quarantine a machine (its owner or an Admin) |
| `POST` | `/api/v1/risk/containment/:keyId/release` | Release a machine from quarantine (Admin only) |
| `GET` | `/api/v1/policies` | List active containment policy rules |
| `POST` | `/api/v1/policies` | Add a containment policy (Admin only) |
| `PUT` | `/api/v1/policies/:id` | Change a containment policy (Admin only) |
| `POST` | `/api/v1/risk/simulate-attack` | Run a drill on your own machine, if it was issued with drills allowed |

### 4. Protected Payment Infrastructure
| Method | Endpoint | Required Scope | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/payment/charge` | `payment:initiate` | Authorize payment transaction |
| `POST` | `/api/v1/payment/settle` | `payment:settle` | Execute batch settlement |
| `POST` | `/api/v1/payment/refund` | `refund:process` | Process customer refund |
| `GET` | `/api/v1/ledger/transactions` | `ledger:read` | Inspect transactional ledger |

### 5. Model Context Protocol
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/v1/mcp` | JSON-RPC 2.0 endpoint |
| `GET` | `/api/v1/mcp/tools` | Tool catalogue |
| `GET` | `/api/v1/mcp/audit/verify-chain` | Recompute the audit chain (needs sign-in) |

A quarantined machine gets `403`. There is no `423` response.

## Connecting an AI agent

Issue a key with the `mcp:` scopes the agent needs, trade it at `/api/v1/token/issue`, then start the stdio server from `backend/`:

```bash
AKIRA_SVID_TOKEN="<token>" bun src/mcp/stdio.js
```

AKIRA implements MCP revision `2024-11-05`. The `/api/v1/mcp/sse` route opens a stream but answers arrive on the POST, so standard SSE clients will not work with it.

| Tool | Scope |
| :--- | :--- |
| `get_nhi_profile` | `mcp:nhi:read` |
| `get_risk_score`, `get_risk_events` | `mcp:risk:read` |
| `get_behavioral_baseline` | `mcp:baseline:read` |
| `investigate_nhi` | `mcp:forensics:read` |
| `simulate_attack` | `mcp:simulation:execute` |

## Standards

| Area | What is used | Status |
| :--- | :--- | :--- |
| Key encryption | AES-256-GCM, 96-bit IV, 128-bit tag | NIST SP 800-38D |
| Passwords | Argon2id, 64 MiB, 3 passes, 4 lanes | RFC 9106 |
| Operator sign-in | Password and TOTP (RFC 6238) | Does not meet NIST SP 800-63B-4 AAL2, which also needs a phishing-resistant option |
| Machine tokens | Short-lived `HS256` JWT | Modelled on SPIFFE, not compatible with it |
| Audit ledger | HMAC-SHA256 hash chain | Tamper-evident, not immutable |

## More reading

- [NHI research and gap map](docs/NHI_RESEARCH.md)
- [Viva questions and answers](docs/VIVA_QA.md)
- MCP: [architecture](docs/MCP_ARCHITECTURE.md), [security model](docs/MCP_SECURITY_MODEL.md), [threat model](docs/MCP_THREAT_MODEL.md), [failure modes](docs/MCP_FAILURE_MODES.md), [limitations](docs/MCP_LIMITATIONS.md)

---

## Academic Integrity & Attribution

* **Course:** 23CSE313 — Foundations of Cyber Security  
* **Institution:** Amrita Vishwa Vidyapeetham  
* **Developer:** K V L N Kushal [CB.SC.U4CSE23525]  

*A course project and research prototype. Not audited for production use.*
