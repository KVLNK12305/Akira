import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import APIKey from '../models/APIKey.js';
import EphemeralToken from '../models/EphemeralToken.js';
import { writeAuditLog } from '../utils/auditWriter.js';
import { getTokenSecret } from '../config/env.js';

// @desc    Exchange a static API key for a short-lived ephemeral JWT
// @route   POST /api/v1/token/issue
// verifyApiKey has already attested, scored and audited the root key
export const issueEphemeralToken = async (req, res) => {
  const { ttl = 300, scopes: requestedScopes } = req.body || {}; // Default 5 min
  if (!Number.isFinite(ttl)) return res.status(400).json({ error: 'ttl must be a number of seconds.' });
  if (requestedScopes !== undefined && !Array.isArray(requestedScopes)) {
    return res.status(400).json({ error: 'scopes must be a list.' });
  }

  try {
    const { machine } = req;

    // 2. Enforce scope narrowing (requested scopes must be subset of parent)
    const allowedScopes = requestedScopes
      ? machine.scopes.filter(s => requestedScopes.includes(s))
      : machine.scopes;

    // 3. Enforce TTL ceiling (max 1 hour, min 30 seconds)
    const clampedTTL = Math.floor(Math.max(30, Math.min(ttl, 3600)));

    // 4. Generate JWT-SVID
    const jti = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + clampedTTL * 1000);

    const token = jwt.sign(
      {
        jti,
        sub: machine.id.toString(),        // Subject = parent key ID
        owner: machine.owner.toString(),
        scopes: allowedScopes,
        type: 'ephemeral_svid',               // Machine token type
        iss: 'akira-gateway',
        aud: 'akira-data-plane'
      },
      getTokenSecret(),
      { expiresIn: clampedTTL }
    );

    // 5. Record issuance in DB (for revocation + audit)
    await EphemeralToken.create({
      parentKey: machine.id,
      jti,
      ttl: clampedTTL,
      scopes: allowedScopes,
      attestation: {
        clientIP: req.ip,
        userAgent: req.headers['user-agent']
      },
      riskScoreAtIssuance: machine.riskScore || 0,
      expiresAt
    });

    // 6. Audit log
    const logEntry = {
      action: 'EPHEMERAL_TOKEN_ISSUED',
      actor: machine.owner,
      actorDisplay: `Machine: ${machine.name}`,
      ipAddress: req.ip,
      timestamp: new Date(),
      details: { jti, ttl: clampedTTL, scopes: allowedScopes, parentKeyId: machine.id }
    };

    await writeAuditLog(logEntry);

    res.status(201).json({
      token,
      type: 'ephemeral_svid',
      expiresIn: clampedTTL,
      expiresAt: expiresAt.toISOString(),
      scopes: allowedScopes,
      jti
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// @desc    Revoke an ephemeral token before expiry
// @route   POST /api/v1/token/revoke
export const revokeEphemeralToken = async (req, res) => {
  const { jti } = req.body || {};
  if (typeof jti !== 'string' || !jti) return res.status(400).json({ error: 'Token ID (jti) required.' });

  try {
    const token = await EphemeralToken.findOne({ jti });
    // The same answer either way, so token IDs cannot be probed
    const mayRevoke = token && (req.user.role === 'Admin'
      || await APIKey.exists({ _id: token.parentKey, owner: req.user._id }));
    if (!mayRevoke) return res.status(404).json({ error: 'Token not found.' });

    token.revoked = true;
    await token.save();

    const logEntry = {
      action: 'EPHEMERAL_TOKEN_REVOKED',
      actor: req.user?.id || null,
      actorDisplay: req.user?.username || 'System',
      timestamp: new Date(),
      details: { jti }
    };

    await writeAuditLog(logEntry);

    res.json({ success: true, message: 'Token revoked.' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
