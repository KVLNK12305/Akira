# Non-human identity: research and gap map

Reviewed 25 December 2026. Statements about AKIRA come from reading its code at commit `547df40`.

## The problem

A non-human identity (NHI) is any credentialed actor that is not a person: a service, a scheduled job, a CI runner, or an AI agent. Three things make it harder to protect than a person.

- **It cannot do MFA.** Whoever holds the secret is the machine.
- **It has no leaver process.** Nobody notices when a service stops needing its key.
- **It is quiet when abused.** A stolen key makes calls that look valid.

The August 2025 Salesloft Drift incident shows all three. Attackers used stolen OAuth tokens from one integration to reach the Salesforce data of hundreds of organisations. Reported totals vary by source, commonly above 700. The tokens were valid, so ordinary checks passed. See the [Cloud Security Alliance analysis](https://cloudsecurityalliance.org/blog/2025/09/25/the-salesloft-drift-oauth-supply-chain-attack-cross-industry-lessons-in-third-party-access-visibility).

That is the case for AKIRA's central idea: check whether the caller *behaves* like the machine, as well as whether the key is right.

## Where the standards are

### Workload identity: SPIFFE

[SPIFFE](https://github.com/spiffe/spiffe/blob/main/standards/JWT-SVID.md) gives each workload a name such as `spiffe://example.org/payments/settler` and a short-lived document proving it, an SVID. For the JWT form:

- `alg` must be an approved asymmetric algorithm. Validators must reject anything else, including `HS256`.
- `sub` must be the SPIFFE ID.
- `aud` and `exp` are required.

AKIRA's tokens use `HS256` and put a database ID in `sub`. They are sensible short-lived tokens, but they are not SVIDs, and a SPIFFE validator will reject them.

### Proof of possession: IETF WIMSE

A bearer token works for anyone who copies it. The IETF [WIMSE group](https://datatracker.ietf.org/wg/wimse/about/) is standardising workload tokens that carry a public key. The caller signs each request with the matching private key, so a copied token is useless alone. The group is also drafting an [AI identity management system](https://datatracker.ietf.org/doc/draft-ietf-wimse-aims/). These are drafts and may change.

### People: NIST SP 800-63-4

[SP 800-63-4](https://csrc.nist.gov/pubs/sp/800/63/4/final) became final in July 2025. The README used to claim compliance with 800-63-2, which was [withdrawn in June 2017](https://csrc.nist.gov/pubs/sp/800/63/2/final).

One rule matters most here: [email must not be used for out-of-band authentication](https://pages.nist.gov/800-63-4/sp800-63b.html). An emailed code therefore does not count as a second factor, so AKIRA uses authenticator-app codes and emails a code only to confirm a new account's inbox. AAL2 must also offer a phishing-resistant option, which in practice means passkeys.

### AI agents: MCP

AKIRA speaks MCP `2024-11-05`. The [2026-07-28 revision](https://modelcontextprotocol.io/specification/2026-07-28/changelog) changes the foundations:

- Sessions and the `initialize` handshake are gone. Each request stands alone.
- Servers must implement `server/discover`.
- Servers must check that a token was issued for them, and must not pass on tokens meant for others.

The last point is a direct gap. AKIRA uses one audience, `akira-data-plane`, for both payment calls and MCP, so a payment token is also accepted at the MCP door.

### AI agents: identity guidance

- The [OWASP Top 10 for Agentic Applications](https://genai.owasp.org/agentic-applications-2026/asi03-identity-and-privilege-abuse/) lists identity and privilege abuse as ASI03.
- NIST's NCCoE published a [concept paper on agent identity and authorisation](https://csrc.nist.gov/pubs/other/2026/02/05/accelerating-the-adoption-of-software-and-ai-agent/ipd) in February 2026. It is a proposal, not a standard, so no product can comply with it.

## AKIRA against the OWASP NHI Top 10

The list is the [2025 edition](https://owasp.org/projects/non-human-identities-top-10).

| Risk | AKIRA today | Gap |
|---|---|---|
| NHI1 Improper offboarding | **Partial.** Keys expire after 30 days and can be deleted | No unused-key report, no owner review |
| NHI2 Secret leakage | **Partial.** AES-256-GCM at rest, shown once, breach list | No scanning for leaked keys |
| NHI3 Vulnerable third-party NHI | **Not covered** | Third-party keys look the same as internal ones |
| NHI4 Insecure authentication | **Partial.** Root key traded for a short-lived token | Bearer tokens, symmetric signing, no proof of possession |
| NHI5 Overprivileged NHI | **Partial.** Scopes, narrowing at issue, scope matrix in the console | Nothing compares granted scopes with used ones |
| NHI6 Insecure cloud deployment | **Out of scope** | CI and cloud roles are not managed here |
| NHI7 Long-lived secrets | **Partial.** 30-day keys, tokens of 30 s to 1 h | Rotation is manual |
| NHI8 Environment isolation | **Weak.** A `simulationEligible` flag | Keys do not carry an environment |
| NHI9 NHI reuse | **Partial.** New addresses and clients raise the score | Reuse is not reported as such |
| NHI10 Human use of NHI | **Not covered** | A person using a machine key is not told apart |

## AKIRA against the other standards

| Standard | Verdict | Why |
|---|---|---|
| NIST SP 800-38D (AES-GCM) | Follows the main points | 96-bit random IV and 128-bit tag |
| RFC 9106 (Argon2id) | Follows | Library defaults: 64 MiB, 3 passes, 4 lanes |
| NIST SP 800-63B-4 AAL2 | Does not meet | Authenticator-app codes, no phishing-resistant option |
| SPIFFE JWT-SVID | Does not meet | Algorithm and subject |
| MCP 2026-07-28 | Does not meet | Older revision, shared audience, session-based |
| RFC 8705 (mTLS-bound tokens) | Not implemented | Previously claimed in the UI. The claim is removed |

## What to build, in order

1. **Close the open access-control holes.** Done on 30 December 2026. `backend/test_security_fixes.js` replays each attack.
2. **Separate audiences.** Issue tokens for either `akira-mcp` or `akira-data-plane` and check it at each door. Small change, real gain.
3. **Asymmetric signing and SPIFFE names.** Sign with `ES256`, publish a key set, and set `sub` to `spiffe://<trust-domain>/nhi/<id>`. This makes the SVID claim true.
4. **Passkeys for operators.** Keep email for recovery notices only.
5. **Score token traffic.** Done. Exchanging a key and using the token are both scored, and a token used from a new address gets extra points.
6. **Proof of possession.** Use DPoP ([RFC 9449](https://www.rfc-editor.org/rfc/rfc9449)) now, or WIMSE when it settles.
7. **Anchor the ledger outside.** Publish the latest signature regularly to storage AKIRA cannot rewrite. Partly done: a signed record of the newest entry exposes truncation, and production prints each signature to the host's logs. Rewriting by someone with `MASTER_KEY` only shows when those logs are compared.
8. **Report unused scopes.** The baseline already learns what each machine uses, so comparing it with what was granted is cheap. That answers NHI5 better than most products do.

## Limits of this review

Sources were read on 25 December 2026. WIMSE documents are drafts. The incident figures are reported by vendors and press. The gap map covers code, not how AKIRA is deployed.
