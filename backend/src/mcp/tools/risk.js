import APIKey from '../../models/APIKey.js';
import { getRiskScoreByKeyId, getRiskEvents } from '../../services/nhiService.js';
import { validateRiskScoreInput, validateRiskEventsInput } from '../schemas/risk.schema.js';
import { createFailClosedError } from '../policies/failure-policy.js';

/**
 * MCP Tool Handler: get_risk_score
 */
export const handleGetRiskScore = async (rawArgs, context = {}) => {
  const { keyId } = validateRiskScoreInput(rawArgs);

  try {
    const riskData = await getRiskScoreByKeyId(keyId);
    if (!riskData) {
      const err = new Error(`Identity not found for key ID: ${keyId}`);
      err.code = 'IDENTITY_NOT_FOUND';
      throw err;
    }
    return riskData;
  } catch (err) {
    if (err.code === 'IDENTITY_NOT_FOUND') throw err;
    throw createFailClosedError('DATA_STORE', err);
  }
};

/**
 * MCP Tool Handler: get_risk_events
 */
export const handleGetRiskEvents = async (rawArgs, context = {}) => {
  const validated = validateRiskEventsInput(rawArgs);

  const filter = {};
  // Fail closed: without a named key, someone must have decided whose events these are
  if (!validated.keyId && !context.queryConstraint) throw createFailClosedError('POLICY_EVALUATION');
  if (validated.keyId) filter.apiKey = validated.keyId;
  if (validated.level) filter.riskLevel = validated.level;
  if (validated.action) filter.action = validated.action;

  try {
    if (!validated.keyId && 'owner' in context.queryConstraint) {
      filter.apiKey = { $in: await APIKey.find({ owner: context.queryConstraint.owner }).distinct('_id') };
    }

    const results = await getRiskEvents({
      filter,
      limit: validated.limit,
      page: validated.page
    });

    return {
      total: results.total,
      page: results.page,
      limit: results.limit,
      events: (results.events || []).map(event => ({
        eventId: event._id,
        timestamp: event.timestamp,
        machineName: event.machineName,
        keyId: event.apiKey?._id || event.apiKey,
        riskScore: event.riskScore,
        riskLevel: event.riskLevel,
        action: event.action,
        containmentActions: event.containmentActions || [],
        requestPath: event.requestPath,
        requestMethod: event.requestMethod,
        clientIP: event.clientIP,
        userAgent: event.userAgent,
        signals: (event.signals || []).map(s => ({
          signal: s.signal,
          weight: s.weight,
          details: s.details
        }))
      }))
    };
  } catch (err) {
    throw createFailClosedError('DATA_STORE', err);
  }
};
