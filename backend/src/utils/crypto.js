import crypto from 'crypto';

// CONFIGURATION
const ALGORITHM = 'aes-256-gcm';
const ENCODING = 'hex';
const HMAC_ALGO = 'sha256';

// 1. KEY GENERATION
export const generateAPIKey = () => {
  const buffer = crypto.randomBytes(32);
  return 'akira_' + buffer.toString('base64url');
};

// 2. ENCRYPTION (AES-256-GCM)
export const encrypt = (text, masterKey) => {
  const iv = crypto.randomBytes(12); // NIST SP 800-38D recommended 12 bytes for GCM
  const cipher = crypto.createCipheriv(ALGORITHM, Buffer.from(masterKey, 'hex'), iv);

  let encrypted = cipher.update(text, 'utf8', ENCODING);
  encrypted += cipher.final(ENCODING);

  const authTag = cipher.getAuthTag().toString(ENCODING);

  return `${iv.toString(ENCODING)}:${authTag}:${encrypted}`;
};

// 3. DECRYPTION (AES-256-GCM)
export const decrypt = (text, masterKey) => {
  const textParts = text.split(':');
  const iv = Buffer.from(textParts.shift(), ENCODING);
  const authTag = Buffer.from(textParts.shift(), ENCODING);
  const encryptedText = Buffer.from(textParts.join(':'), ENCODING);

  const decipher = crypto.createDecipheriv(ALGORITHM, Buffer.from(masterKey, 'hex'), iv);
  decipher.setAuthTag(authTag);

  let decrypted = decipher.update(encryptedText, ENCODING, 'utf8');
  decrypted += decipher.final('utf8');

  return decrypted;
};

// 4. HASHING / FINGERPRINTING
export const hashFingerprint = (key) => {
  return crypto.createHash('sha256').update(key).digest('hex');
};

// 5. DIGITAL SIGNATURE
export const signData = (data, secret) => {
  const hmac = crypto.createHmac(HMAC_ALGO, secret);
  hmac.update(JSON.stringify(data));
  return hmac.digest('hex');
};

// 6. PER-ENTRY KEY DERIVATION (HKDF-based)
// Derives a unique signing key per log entry using HKDF
// Not forward-secure: anyone holding MASTER_KEY can recompute every derived key
export const deriveSigningKey = (masterKey, sequenceNumber) => {
  const ikm = Buffer.from(masterKey, 'hex');
  const salt = Buffer.from(`akira-audit-seq-${sequenceNumber}`);
  const info = Buffer.from('audit-log-signing-v1');

  // HKDF-Extract
  const prk = crypto.createHmac('sha256', salt).update(ikm).digest();
  // HKDF-Expand (single block, 32 bytes)
  const okm = crypto.createHmac('sha256', prk)
    .update(Buffer.concat([info, Buffer.from([1])]))
    .digest();

  return okm.toString('hex');
};

// 7. HASH-CHAINED AUDIT SIGNATURE
// Signs: HMAC(derivedKey, previousHash + entryData)
// Editing or removing an entry in the middle breaks the chain. Removal from the ends is caught by
// the first-entry check below and by the signed head (auditWriter.js).
export const signChainedData = (data, masterKey, previousHash, sequenceNumber) => {
  const derivedKey = deriveSigningKey(masterKey, sequenceNumber);
  const payload = JSON.stringify({ previousHash, ...data });

  const hmac = crypto.createHmac(HMAC_ALGO, derivedKey);
  hmac.update(payload);
  return hmac.digest('hex');
};

// 8. CHAIN VERIFICATION
// Verifies the full audit chain integrity (called during export)
// Set `whole` when the list should start at the very first entry
export const verifyChain = (logs, masterKey, { whole = false } = {}) => {
  const results = [];
  for (let i = 0; i < logs.length; i++) {
    const log = logs[i];
    const expectedPrevHash = i === 0 ? log.previousHash : logs[i - 1].integritySignature;

    // Check chain linkage
    if (log.previousHash !== expectedPrevHash) {
      results.push({ seq: log.sequenceNumber, valid: false, reason: 'CHAIN_BREAK' });
      continue;
    }

    if (whole && i === 0 && log.sequenceNumber !== 0) {
      results.push({ seq: log.sequenceNumber, valid: false, reason: 'SEQUENCE_GAP' });
      continue;
    }

    // Check sequence monotonicity
    if (i > 0 && log.sequenceNumber !== logs[i - 1].sequenceNumber + 1) {
      results.push({ seq: log.sequenceNumber, valid: false, reason: 'SEQUENCE_GAP' });
      continue;
    }

    // Recompute signature
    const dataToVerify = {
      action: log.action,
      actor: log.actor || null,
      actorDisplay: log.actorDisplay || 'System',
      ipAddress: log.ipAddress || null,
      timestamp: log.timestamp,
      details: log.details || {}
    };
    const recomputed = signChainedData(dataToVerify, masterKey, log.previousHash, log.sequenceNumber);

    const validSignature = recomputed === log.integritySignature;
    results.push({
      seq: log.sequenceNumber,
      valid: validSignature,
      reason: validSignature ? null : 'SIGNATURE_MISMATCH'
    });
  }
  return results;
};