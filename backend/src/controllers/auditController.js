import AuditLog from '../models/AuditLog.js';
import { checkAuditChainIntegrity } from '../mcp/audit.js';
import { getMasterKey } from '../config/env.js';
import { signData } from '../utils/crypto.js';
import { writeAuditLog } from '../utils/auditWriter.js';

// @desc    Get all audit logs for the current user
// @route   GET /api/audit-logs
export const getMyLogs = async (req, res) => {
  try {
    // If admin, show all? For now, let's just show logs where the user is the actor.
    const logs = await AuditLog.find({ actor: req.user.id })
      .sort({ timestamp: -1 })
      .limit(50);

    res.json(logs);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// @desc    Export all audit logs with digital signature
// @route   GET /api/audit-logs/export
export const exportLogs = async (req, res) => {
  try {
    // 1. Fetch logs based on role (Admins see all, Users see theirs)
    const canSeeAll = ['admin', 'superadmin', 'auditor'].includes(req.user.role?.toLowerCase());
    const query = canSeeAll ? {} : { actor: req.user.id };

    const allLogs = await AuditLog.find(query)
      .populate('actor', 'username email role')
      .sort({ sequenceNumber: 1 }); // Sort by sequence number for chain validation

    // Always check the whole ledger. A filtered list has gaps that mean nothing.
    const chain = await checkAuditChainIntegrity();
    if (chain.error) throw new Error(chain.error);
    const brokenLinks = chain.issues;

    // 2. Prepare the payload
    const payload = {
      system: 'AKIRA Secure Gateway',
      exportedAt: new Date(),
      chainIntegrity: brokenLinks.length === 0 ? 'VERIFIED' : 'TAMPERED',
      brokenLinks: brokenLinks.length > 0 ? brokenLinks : undefined,
      exportedBy: {
        id: req.user._id,
        username: req.user.username,
        role: req.user.role
      },
      logCount: allLogs.length,
      logs: allLogs
    };

    // 3. Sign the payload for integrity verification
    const signature = signData(payload, getMasterKey());

    const report = {
      ...payload,
      integritySignature: signature,
      verificationMethod: 'HMAC-SHA256'
    };

    // 4. Record this export event in the Audit Logs (Chain of Custody)
    const exportFormat = ['pdf', 'json', 'base64'].includes(req.query.format) ? req.query.format : 'json';
    const exportLog = {
      action: `LOGS_EXPORTED_${exportFormat.toUpperCase()}`,
      actor: req.user._id,
      actorDisplay: req.user.username,
      ipAddress: req.ip,
      details: {
        format: exportFormat,
        logCount: allLogs.length,
        signature: signature
      }
    };

    await writeAuditLog(exportLog);

    res.json(report);
  } catch (error) {
    console.error('Export failed:', error);
    res.status(500).json({ error: 'Failed to generate secure log export' });
  }
};