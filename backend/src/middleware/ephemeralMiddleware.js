import jwt from 'jsonwebtoken';
import EphemeralToken from '../models/EphemeralToken.js';
import APIKey from '../models/APIKey.js';
import { getTokenSecret } from '../config/env.js';
import { admitMachine } from './apiKeyMiddleware.js';
import { writeAuditLog } from '../utils/auditWriter.js';


export const verifyEphemeralToken = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ey')) {
    return res.status(401).json({ error: 'Ephemeral SVID token required.' });
  }

  const token = authHeader.split(' ')[1];

  try {
    // 1. Verify JWT signature + expiry
    const decoded = jwt.verify(token, getTokenSecret(), {
      algorithms: ['HS256'],
      issuer: 'akira-gateway',
      audience: 'akira-data-plane'
    });

    if (decoded.type !== 'ephemeral_svid') {
      return res.status(401).json({ error: 'Invalid token type. Expected ephemeral_svid.' });
    }

    // 2. Check revocation status in DB
    const tokenRecord = await EphemeralToken.findOne({ jti: decoded.jti });

    if (!tokenRecord || tokenRecord.revoked) {
      const denialLog = {
        action: 'EPHEMERAL_ACCESS_DENIED',
        actorDisplay: `Machine: ${decoded.sub}`,
        ipAddress: req.ip,
        details: { reason: tokenRecord?.revoked ? 'Token Revoked' : 'Token Not Found', jti: decoded.jti }
      };
      await writeAuditLog(denialLog);
      return res.status(401).json({ error: 'Token revoked or invalid.' });
    }

    // 3. Verify Parent Key Status (Quarantine Check)
    const parentKey = await APIKey.findById(tokenRecord.parentKey);
    if (parentKey && parentKey.status === 'QUARANTINED') {
      // Auto-revoke this token immediately
      tokenRecord.revoked = true;
      await tokenRecord.save();

      const quarantineDenialLog = {
        action: 'EPHEMERAL_PARENT_QUARANTINED',
        actorDisplay: `Machine: ${parentKey.name}`,
        ipAddress: req.ip,
        details: { parentKeyId: parentKey._id, jti: decoded.jti, reason: parentKey.quarantineReason }
      };
      await writeAuditLog(quarantineDenialLog);

      return res.status(403).json({
        error: 'ACCESS CONTAINED: Root credential for this token has been QUARANTINED due to anomalous risk.',
        status: 'QUARANTINED',
        parentKeyName: parentKey.name,
        quarantineReason: parentKey.quarantineReason
      });
    }

    // Deleting, suspending or outliving the root key ends its tokens too
    if (!parentKey || !parentKey.isActive || new Date() > new Date(parentKey.expiresAt)) {
      return res.status(401).json({ error: 'The root credential for this token is no longer valid.' });
    }

    // 4. Score it like any other request. A new address since issue is what a copied token looks like.
    const issuedTo = tokenRecord.attestation?.clientIP;
    const injectedSignals = issuedTo && issuedTo !== req.ip
      ? [{ signal: 'TOKEN_REPLAY', weight: 25, details: { issuedTo, presentedFrom: req.ip } }]
      : [];
    const admitted = await admitMachine(req, res, {
      keyRecord: parentKey, scopes: tokenRecord.scopes, injectedSignals, token: tokenRecord
    });
    if (admitted) next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Ephemeral token expired. Re-issue from your root credential.' });
    }
    if (error.name === 'JsonWebTokenError' || error.name === 'NotBeforeError') {
      return res.status(401).json({ error: 'Token validation failed.' });
    }
    console.error('Token middleware error:', error);
    return res.status(500).json({ error: 'Gateway Security Pipeline Error' });
  }
};

