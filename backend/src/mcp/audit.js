import { readAuditHead, writeAuditLog } from '../utils/auditWriter.js';
import AuditLog from '../models/AuditLog.js';
import { verifyChain } from '../utils/crypto.js';
import { getMasterKey } from '../config/env.js';
import { createFailClosedError } from './policies/failure-policy.js';

/**
 * Synchronous, Fail-Closed MCP Audit Writer (§14)
 * 
 * If the audit ledger write fails, the tool call MUST fail closed (throwing an exception),
 * ensuring no un-audited action can ever execute.
 */
export const recordMcpAuditEvent = async ({
  requestId,
  action = 'MCP_TOOL_CALL',
  caller,
  toolName,
  decision = 'ALLOW', // 'ALLOW' | 'DENY'
  reason = null,
  clientIP = '127.0.0.1',
  details = {}
}) => {
  const logEntry = {
    action,
    actor: caller?.owner || null,
    actorDisplay: caller ? `Machine: ${caller.name || caller.id}` : 'Anonymous AI Agent',
    ipAddress: clientIP,
    timestamp: new Date(),
    details: {
      requestId,
      toolName,
      decision,
      callerId: caller?.id || null,
      callerScopes: caller?.scopes || [],
      callerRiskScore: caller?.riskScore || 0,
      reason: reason || undefined,
      ...details
    }
  };

  try {
    const writtenLog = await writeAuditLog(logEntry);
    return {
      success: true,
      sequenceNumber: writtenLog.sequenceNumber,
      integritySignature: writtenLog.integritySignature,
      requestId
    };
  } catch (err) {
    console.error('CRITICAL: Synchronous MCP audit ledger write failed:', err.message);
    // Fail-Closed: deny operation if audit write failed
    throw createFailClosedError('AUDIT_WRITER', err);
  }
};

/**
 * Audit Chain Integrity Background Verification (§14)
 * Verifies that the HMAC hash chain has not been tampered with or truncated.
 */
export const checkAuditChainIntegrity = async ({ startSeq = 0, limit } = {}) => {
  try {
    const whole = startSeq === 0 && !limit;
    // Read before the entries, so a write in between cannot look like a missing entry
    const head = whole ? await readAuditHead() : null;
    const query = { sequenceNumber: { $gte: startSeq } };
    let q = AuditLog.find(query).sort({ sequenceNumber: 1 });
    if (limit) q = q.limit(limit);
    const logs = await q.lean();

    const invalidIssues = verifyChain(logs, getMasterKey(), { whole }).filter(i => !i.valid);
    const lastSeq = logs.at(-1)?.sequenceNumber ?? -1;
    if (whole && logs.length && !head) {
      invalidIssues.push({ seq: lastSeq, valid: false, reason: 'HEAD_MISSING' });
    } else if (head && (!head.genuine || head.sequenceNumber > lastSeq
      || logs.find(l => l.sequenceNumber === head.sequenceNumber)?.integritySignature !== head.signature)) {
      invalidIssues.push({ seq: lastSeq, valid: false, reason: head.genuine ? 'TRUNCATED' : 'HEAD_FORGED' });
    }
    const isValid = invalidIssues.length === 0;

    return {
      valid: isValid,
      count: logs.length,
      invalidCount: invalidIssues.length,
      issues: invalidIssues
    };
  } catch (err) {
    console.error('Error during audit chain integrity verification:', err.message);
    return { valid: false, error: err.message };
  }
};
