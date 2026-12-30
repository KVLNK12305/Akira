import RiskEvent from '../models/RiskEvent.js';
import NHIProfile from '../models/NHIProfile.js';
import APIKey from '../models/APIKey.js';
import { quarantineKey, releaseQuarantine } from '../services/containmentService.js';
import { executeSimulationAttack } from '../services/nhiService.js';
import { ALLOWED_ATTACK_SCENARIOS } from '../mcp/schemas/simulation.schema.js';

// Admins and auditors see every machine. Everyone else sees their own.
const seesAll = (user) => ['Admin', 'Auditor'].includes(user.role);
const ownedKeyFilter = async (user) =>
  seesAll(user) ? {} : { apiKey: { $in: await APIKey.find({ owner: user._id }).distinct('_id') } };

// The key if this user may act on it, otherwise null after answering 404
const findManagedKey = async (req, res, keyId) => {
  const key = /^[0-9a-f]{24}$/i.test(String(keyId)) ? await APIKey.findById(String(keyId)) : null;
  if (key && (req.user.role === 'Admin' || key.owner.equals(req.user._id))) return key;
  res.status(404).json({ error: 'Machine identity not found' });
  return null;
};

// @desc    Get paginated risk events
// @route   GET /api/v1/risk/events
export const getRiskEvents = async (req, res) => {
  try {
    const { level, action } = req.query;
    const limit = Math.min(Math.max(parseInt(req.query.limit) || 50, 1), 500);
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const query = await ownedKeyFilter(req.user);

    if (level) query.riskLevel = String(level).toUpperCase();
    if (action) query.action = String(action).toUpperCase();

    const skip = (page - 1) * limit;
    const events = await RiskEvent.find(query)
      .sort({ timestamp: -1 })
      .skip(skip)
      .limit(limit)
      .populate('apiKey', 'name status scopes riskScore');

    const total = await RiskEvent.countDocuments(query);

    res.json({
      total,
      page,
      limit,
      events
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// @desc    Get aggregate threat intel statistics
// @route   GET /api/v1/risk/stats
export const getRiskStats = async (req, res) => {
  try {
    const mine = await ownedKeyFilter(req.user);
    const keys = seesAll(req.user) ? {} : { owner: req.user._id };
    const totalEvents = await RiskEvent.countDocuments(mine);
    const containedCount = await RiskEvent.countDocuments({ ...mine, action: 'CONTAINED' });
    const criticalCount = await RiskEvent.countDocuments({ ...mine, riskLevel: 'CRITICAL' });
    const highCount = await RiskEvent.countDocuments({ ...mine, riskLevel: 'HIGH' });
    const mediumCount = await RiskEvent.countDocuments({ ...mine, riskLevel: 'MEDIUM' });
    const lowCount = await RiskEvent.countDocuments({ ...mine, riskLevel: 'LOW' });

    const quarantinedKeys = await APIKey.countDocuments({ ...keys, status: 'QUARANTINED' });
    const activeKeys = await APIKey.countDocuments({ ...keys, status: 'ACTIVE' });

    // Aggregated signal frequency (Top Anomaly Signals)
    const signalAggregation = await RiskEvent.aggregate([
      { $match: mine },
      { $unwind: '$signals' },
      { $group: { _id: '$signals.signal', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 6 }
    ]);

    // Average risk score calculation
    const avgScoreAgg = await RiskEvent.aggregate([
      { $match: mine },
      { $group: { _id: null, avgScore: { $avg: '$riskScore' } } }
    ]);
    const avgRiskScore = avgScoreAgg.length > 0 ? Math.round(avgScoreAgg[0].avgScore) : 0;

    res.json({
      summary: {
        totalEvaluations: totalEvents,
        containedCount,
        quarantinedIdentities: quarantinedKeys,
        activeIdentities: activeKeys,
        avgRiskScore
      },
      distribution: {
        critical: criticalCount,
        high: highCount,
        medium: mediumCount,
        low: lowCount
      },
      topSignals: signalAggregation.map(s => ({ signal: s._id, count: s.count }))
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// @desc    Get behavioral baseline profile for a specific machine identity
// @route   GET /api/v1/risk/profile/:keyId
export const getNHIProfile = async (req, res) => {
  try {
    const { keyId } = req.params;
    if (!seesAll(req.user) && !await findManagedKey(req, res, keyId)) return;
    const profile = await NHIProfile.findOne({ apiKey: String(keyId) }).populate('apiKey', 'name status scopes riskScore');

    if (!profile) {
      return res.status(404).json({ error: 'Behavioral profile not yet established for this NHI' });
    }

    res.json(profile);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// @desc    Get all NHI behavioral profiles
// @route   GET /api/v1/risk/profiles
export const getAllNHIProfiles = async (req, res) => {
  try {
    const profiles = await NHIProfile.find(await ownedKeyFilter(req.user))
      .populate('apiKey', 'name status scopes riskScore quarantinedAt quarantineReason')
      .sort({ lastSeen: -1 });

    res.json(profiles);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// @desc    Manually quarantine an NHI (its owner, or an admin)
// @route   POST /api/v1/risk/containment/:keyId/quarantine
export const quarantineNHI = async (req, res) => {
  try {
    const { keyId } = req.params;
    if (!await findManagedKey(req, res, keyId)) return;

    const result = await quarantineKey(keyId, String(req.body?.reason || '').slice(0, 300) || 'Manual Admin Quarantine Action', {
      id: req.user._id,
      username: req.user.username
    });

    res.json({
      success: true,
      message: `Machine identity quarantined successfully.`,
      result
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// @desc    Release an NHI from quarantine (Admin action)
// @route   POST /api/v1/risk/containment/:keyId/release
export const releaseNHI = async (req, res) => {
  try {
    const { keyId } = req.params;

    const result = await releaseQuarantine(keyId, {
      id: req.user._id,
      username: req.user.username
    });

    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// @desc    Get currently quarantined NHIs
// @route   GET /api/v1/risk/containment/active
export const getActiveContainments = async (req, res) => {
  try {
    const owner = seesAll(req.user) ? {} : { owner: req.user._id };
    const quarantined = await APIKey.find({ ...owner, status: 'QUARANTINED' })
      .select('-encryptedKey -iv -authTag')
      .populate('owner', 'username email')
      .sort({ quarantinedAt: -1 });

    res.json(quarantined);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// @desc    Attack drill against a machine that was issued for drills
// @route   POST /api/v1/risk/simulate-attack
export const simulateRiskAttack = async (req, res) => {
  try {
    const { keyId, attackScenario = 'PAYMENT_EXFILTRATION' } = req.body || {};
    if (!ALLOWED_ATTACK_SCENARIOS.includes(attackScenario)) {
      return res.status(400).json({ error: 'Unknown attack scenario' });
    }
    if (!await findManagedKey(req, res, keyId)) return;

    res.json(await executeSimulationAttack({
      keyId,
      attackScenario,
      actor: { id: req.user._id, name: req.user.username }
    }));
  } catch (error) {
    if (error.code === 'TARGET_NOT_SIMULATION_ELIGIBLE') {
      return res.status(403).json({ error: 'Drills only run on machines issued with drills allowed.' });
    }
    res.status(500).json({ error: error.message });
  }
};
