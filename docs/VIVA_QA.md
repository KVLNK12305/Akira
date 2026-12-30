# Viva questions

Try each one before reading the answer. The first two are the ones you missed.

### 1. The audit ledger derives a new key for every entry. An attacker steals `MASTER_KEY`. What can they do to old entries?

Rewrite them without being noticed. Each key is `HKDF(MASTER_KEY, sequence number)`, and the sequence number is public. With the master key they can derive every key, past and future, then re-sign the whole chain.

*Follow-up: what would make it forward-secure?* A one-way ratchet: `K(n+1) = H(K(n))`, erasing `K(n)` after use. A thief gets the current key and cannot run the hash backwards. Publishing chain heads to outside storage helps even when the ratchet is not enough.

### 2. Why would a SPIFFE validator reject an AKIRA token?

The algorithm and the subject. `HS256` is not on the allowed list, and `sub` is a database ID, not a `spiffe://` name. The lifetime is fine: SPIFFE encourages short lives.

*Follow-up: why does SPIFFE ban `HS256`?* It is symmetric, so every service able to verify a token can also forge one.

### 3. Why encrypt API keys instead of only hashing them?

Lookup needs only the SHA-256 fingerprint. The encrypted copy lets the Rust module confirm that the vault entry matches its fingerprint. The honest criticism is that this makes keys recoverable by whoever holds `MASTER_KEY`. A hash-only design would leak less.

### 4. Passwords use Argon2id, API keys use plain SHA-256. Is that a mistake?

No. Passwords are guessable, so hashing must be slow. API keys are long and random, so guessing is hopeless at any speed, and a fast hash can be indexed.

### 5. What does the GCM tag give you that encryption alone does not?

Integrity. Changing the ciphertext makes decryption fail. Reusing an IV with the same key breaks this badly, which is why each entry has its own random 12-byte IV.

### 6. What does `zeroize` protect against, and what does it miss?

It wipes the decrypted key from Rust memory, so a later memory dump will not contain it. It does not cover the copy in JavaScript: the key arrives in an HTTP header as a string, and strings cannot be wiped.

### 7. A thief uses a stolen key. How does AKIRA notice?

The key is correct, so authentication passes. Behaviour gives it away: a new address (+35), a new client (+25), impossible travel (+45). Points add up, 50 is flagged and 75 is quarantined.

*Follow-up: how could they avoid it?* Copy the machine: same network, same client, same routes, small amounts. They could also act during the ten-request learning period and teach the baseline their own habits.

### 8. Is this AI?

No. It is a set of weighted rules compared with a learned baseline. That is a strength in a payment system: every point traces to a named signal, so a decision can be explained and appealed.

### 9. What is a confused deputy, and where is it in this project?

A trusted program tricked into using its own authority for someone else. The MCP server can read every tenant's data, so it must check that the *caller* may see the target. `confused-deputy.js` does this for every tool call and resource read. A call that names no key only sees the caller's own machines.

### 10. Why wrap text returned to an AI agent as untrusted?

A model reads data and instructions in the same channel, so an attacker can put orders in a refund reason. The wrapper labels the text as data. It lowers the risk and cannot remove it, because the model may still ignore the label. The real protection is that the agent has no dangerous permissions.

### 11. Fail open or fail closed?

Closed for security decisions: if the check cannot run, deny. The price is availability, since a broken audit log can stop payments. If the Rust module fails, AKIRA answers `503` and does not guess. It also does not quarantine the key, because the fault is on our side.

### 12. Does a hash chain make the log immutable?

No, it makes some changes evident. Editing or removing an entry in the middle breaks the chain. Cutting off the end does not break any link, so AKIRA also keeps a signed record of the newest entry and compares it. Someone who holds `MASTER_KEY` can still forge both. "Tamper-evident" is right. "Immutable" and "WORM" are not, because the database still allows writes.

### 13. Is an emailed code real MFA?

Not under NIST SP 800-63B-4, which forbids email for out-of-band authentication. The inbox is often protected by a password alone, and a code can be phished. AKIRA now uses authenticator-app codes (TOTP, RFC 6238), which removes the inbox from sign-in. A TOTP code can still be phished in real time. Passkeys fix that, because the browser ties the signature to the site.

### 14. Your token is stolen in transit. What limits the damage?

Short life, narrow scopes, and revocation. A new address also adds 25 points. What is missing is proof of possession, so within its life a careful thief can still use the token.
