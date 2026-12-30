import APIKey from '../models/APIKey.js';
import { getMasterKey } from '../config/env.js';
import { hashFingerprint } from '../utils/crypto.js';
import { writeAuditLog } from '../utils/auditWriter.js';
import { secureAttest } from '../utils/rustEngine.js';
import { scoreNHIRequest } from '../services/riskEngine.js';
import { quarantineKey } from '../services/containmentService.js';
import { updateNHIProfile } from '../services/profileBuilder.js';

/**
 * Scores a request, contains the machine if needed, and records the outcome.
 * Root keys and short-lived tokens both pass through here. Returns false once it has answered.
 */
export const admitMachine = async (req, res, { keyRecord, scopes, attestStatus = 'MATCH', injectedSignals = [], token }) => {
  // Without the query string, or every new query would count as an unusual endpoint
  const requestPath = req.baseUrl + req.path;

  const riskAssessment = await scoreNHIRequest({
    keyRecord,
    clientIP: req.ip,
    userAgent: req.headers['user-agent'] || '',
    headers: req.headers || {},
    body: req.body || {},
    requestPath,
    requestMethod: req.method,
    requestedScopes: scopes,
    injectedSignals,
    attestStatus
  });

  if (riskAssessment.action === 'CONTAINED') {
    await quarantineKey(
      keyRecord._id,
      `Automated Containment: Risk score ${riskAssessment.riskScore}/100 (${riskAssessment.signals.map(s => s.signal).join(', ')})`,
      { id: null, username: 'AKIRA AI-Risk Sentinel' }
    );

    res.status(403).json({
      error: 'CRITICAL SECURITY CONTAINMENT: Anomalous machine behavior triggered automated quarantine.',
      status: 'QUARANTINED',
      riskScore: riskAssessment.riskScore,
      riskLevel: riskAssessment.riskLevel,
      signals: riskAssessment.signals,
      containmentActions: riskAssessment.containmentActions
    });
    return false;
  }

  // The stored key does not match the one presented, so a passing score is not enough
  if (attestStatus !== 'MATCH') {
    await writeAuditLog({
      action: 'ACCESS_DENIED',
      actorDisplay: `Machine: ${keyRecord.name}`,
      ipAddress: req.ip,
      details: { keyId: keyRecord._id, reason: 'Attestation failed', attestStatus }
    });
    res.status(401).json({ error: 'Key attestation failed.' });
    return false;
  }

  updateNHIProfile({
    keyId: keyRecord._id,
    machineName: keyRecord.name,
    clientIP: req.ip,
    userAgent: req.headers['user-agent'] || '',
    headers: req.headers || {},
    requestPath,
    requestMethod: req.method,
    scopes
  }).catch(err => console.error('Background profile update err:', err.message));

  req.machine = {
    id: keyRecord._id,
    owner: keyRecord.owner,
    scopes,
    name: keyRecord.name,
    riskScore: riskAssessment.riskScore,
    riskLevel: riskAssessment.riskLevel,
    ...(token && { jti: token.jti, tokenType: 'ephemeral' })
  };

  await writeAuditLog({
    action: 'API_ACCESS',
    actor: keyRecord.owner,
    actorDisplay: `Machine: ${keyRecord.name}`,
    ipAddress: req.ip,
    details: {
      path: requestPath,
      method: req.method,
      riskScore: riskAssessment.riskScore,
      riskLevel: riskAssessment.riskLevel,
      jti: token?.jti
    }
  });
  return true;
};

export const verifyApiKey = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  // 1. Check Format
  if (!authHeader || !authHeader.startsWith('Bearer akira_')) {
    return res.status(401).json({ error: 'Invalid API Key format. Expected Bearer akira_<token>' });
  }

  const rawKey = authHeader.split(' ')[1];

  try {
    // 2. Hash incoming key (SHA-256 Fingerprint)
    const incomingFingerprint = hashFingerprint(rawKey);

    // 3. Find Key in DB
    const keyRecord = await APIKey.findOne({ keyFingerprint: incomingFingerprint });

    let attestStatus = 'MATCH';
    if (keyRecord) {
      // 3.5. SECURE ATTESTATION (Rust Memory-Safe Decryption)
      try {
        attestStatus = secureAttest(
          keyRecord.encryptedKey,
          keyRecord.iv,
          keyRecord.authTag,
          getMasterKey(),
          incomingFingerprint
        );
      } catch (attestErr) {
        console.error('Attestation unavailable:', attestErr.message);
        attestStatus = 'PANIC';
      }
      // Our own fault rather than the caller's, so refuse without scoring or quarantining the key
      if (attestStatus === 'PANIC') {
        return res.status(503).json({ error: 'Key attestation is unavailable. Try again shortly.' });
      }
    }

    // 4. Check for Quarantine or Inactivity
    if (keyRecord && keyRecord.status === 'QUARANTINED') {
      const containmentLog = {
        action: 'QUARANTINED_ACCESS_BLOCKED',
        actorDisplay: `Machine: ${keyRecord.name}`,
        ipAddress: req.ip,
        details: {
          keyId: keyRecord._id,
          reason: keyRecord.quarantineReason || 'Quarantined by automated containment engine',
          quarantinedAt: keyRecord.quarantinedAt
        }
      };
      await writeAuditLog(containmentLog);

      return res.status(403).json({
        error: 'ACCESS CONTAINED: This Machine Identity has been QUARANTINED due to anomalous risk detection.',
        status: 'QUARANTINED',
        machineName: keyRecord.name,
        quarantineReason: keyRecord.quarantineReason,
        quarantinedAt: keyRecord.quarantinedAt
      });
    }

    if (!keyRecord || !keyRecord.isActive || new Date() > new Date(keyRecord.expiresAt)) {
      const isExpired = keyRecord && new Date() > new Date(keyRecord.expiresAt);
      const denialLog = {
        action: 'ACCESS_DENIED',
        actorDisplay: keyRecord ? `Machine: ${keyRecord.name}` : 'Anonymous',
        ipAddress: req.ip,
        details: { reason: isExpired ? 'API Key Expired' : 'Invalid or Revoked Key' }
      };

      await writeAuditLog(denialLog);
      return res.status(401).json({ error: isExpired ? 'API Key has expired' : 'Invalid or Revoked API Key' });
    }

    const admitted = await admitMachine(req, res, { keyRecord, scopes: keyRecord.scopes || [], attestStatus });
    if (admitted) next();

  } catch (error) {
    console.error('API Key Middleware error:', error);
    res.status(500).json({ error: 'Gateway Security Pipeline Error' });
  }
};