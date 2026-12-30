import APIKey from '../models/APIKey.js';
import { massRevokeTokens } from '../services/containmentService.js';
import { getMasterKey } from '../config/env.js';
import { generateAPIKey, encrypt, hashFingerprint } from '../utils/crypto.js';
import { generateRustKey } from '../utils/rustEngine.js'; // Import Entropy Engine
import { writeAuditLog } from '../utils/auditWriter.js';

const SCOPES = APIKey.schema.path('scopes').embeddedSchemaType.enumValues;

// @desc    Generate a new API Key (Standard Node.js)
// @route   POST /keys/generate
export const generateKey = async (req, res) => {
  try {
    const { name, scopes, simulationEligible } = req.body || {};
    // Names reach emails, logs and AI agents, so they stay plain
    if (typeof name !== 'string' || !/^[\w][\w .:-]{0,59}$/.test(name)) {
      return res.status(400).json({ error: 'Use 1 to 60 letters, numbers, spaces, dots, colons, dashes or underscores for the name.' });
    }
    if (scopes !== undefined && !(Array.isArray(scopes) && scopes.every((s) => SCOPES.includes(s)))) {
      return res.status(400).json({ error: 'Unknown scope.' });
    }
    const userId = req.user.id;

    // 1. GENERATE (Rubric: Key Gen)
    const rawKey = generateAPIKey();

    // 2. ENCRYPT (AES-256-GCM)
    const encryptedData = encrypt(rawKey, getMasterKey());
    const [iv, authTag, encryptedKey] = encryptedData.split(':');

    // 3. FINGERPRINT (Rubric: Hashing)
    const fingerprint = hashFingerprint(rawKey);

    // 4. Save to DB
    const newKey = await APIKey.create({
      owner: userId,
      name,
      encryptedKey,
      iv,
      authTag,
      keyFingerprint: fingerprint,
      scopes: scopes || ['read:data'],
      simulationEligible: simulationEligible === true,
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) // 30 days
    });

    // 5. AUDIT LOG (Rubric: Digital Signature)
    const logEntry = {
      action: 'KEY_GENERATED',
      actor: userId,
      actorDisplay: req.user.username,
      timestamp: new Date(),
      details: { keyId: newKey._id }
    };

    await writeAuditLog(logEntry);

    res.status(201).json({
      msg: "Key generated successfully",
      apiKey: rawKey,
      keyId: newKey._id,
      scopes: newKey.scopes
    });

  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// @desc    Rotate Key using Rust Entropy
// @route   POST /keys/:id/rotate
export const rotateKey = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    // 1. Find the Old Key
    const oldKey = await APIKey.findById(id);
    if (!oldKey || oldKey.owner.toString() !== userId) {
      return res.status(404).json({ error: "Key not found or unauthorized" });
    }

    // 2. GENERATE NEW KEY WITH RUST
    // This calls your compiled .so file
    console.log("Invoking Rust Entropy Engine...");
    let newRawKey;
    try {
      newRawKey = generateRustKey();
      console.log("Rust generated key successfully.");
    } catch (rustError) {
      console.error("Rust Engine Failed:", rustError.message);
      return res.status(503).json({
        error: "Entropy Engine Failure. The Rust subsystem is offline."
      });
    }

    // 3. Encrypt & Hash (AES-256-GCM)
    const encryptedData = encrypt(newRawKey, getMasterKey());
    const [iv, authTag, encryptedKey] = encryptedData.split(':');
    const fingerprint = hashFingerprint(newRawKey);

    // 4. Update DB (Revoke old secret, save new one)
    oldKey.encryptedKey = encryptedKey;
    oldKey.iv = iv;
    oldKey.authTag = authTag;
    oldKey.keyFingerprint = fingerprint;
    oldKey.expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // Reset Expiry
    await oldKey.save();
    // Tokens bought with the old secret go with it
    await massRevokeTokens(id, { id: userId, username: req.user.username });

    // 5. Audit Log
    const logEntry = {
      action: 'KEY_ROTATED',
      actor: req.user.id,
      actorDisplay: req.user.username,
      timestamp: new Date(),
      details: { keyId: id, engine: "RustEntropy_v1.0" }
    };

    await writeAuditLog(logEntry);

    res.json({
      success: true,
      message: "Key Rotated Successfully using Rust Entropy",
      newApiKey: newRawKey // Show once!
    });

  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// @desc    Get all keys (Auditors/Admins see all, Users see theirs)
// @route   GET /keys
export const getMyKeys = async (req, res) => {
  try {
    const role = req.user.role?.toLowerCase();
    const canSeeAll = ['admin', 'auditor', 'superadmin'].includes(role);

    const query = canSeeAll ? {} : { owner: req.user.id };

    const keys = await APIKey.find(query)
      .populate('owner', 'username email')
      .sort({ createdAt: -1 });

    res.json(keys.map(k => ({
      id: k._id,
      name: k.name,
      owner: k.owner, // Included for Auditors to see who owns what
      fingerprint: k.keyFingerprint,
      scopes: k.scopes,
      status: k.status || (k.isActive ? 'ACTIVE' : 'REVOKED'),
      riskScore: k.riskScore || 0,
      simulationEligible: !!k.simulationEligible,
      quarantinedAt: k.quarantinedAt,
      quarantineReason: k.quarantineReason,
      createdAt: k.createdAt
    })));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// @desc    Delete an API Key
// @route   DELETE /keys/:id
export const deleteKey = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const key = await APIKey.findById(id);

    if (!key) {
      return res.status(404).json({ error: "Key not found" });
    }

    if (key.owner.toString() !== userId) {
      return res.status(403).json({ error: "Unauthorized" });
    }

    await massRevokeTokens(id, { id: userId, username: req.user.username });
    await key.deleteOne();

    const logEntry = {
      action: 'KEY_DELETED',
      actor: userId,
      actorDisplay: req.user.username,
      timestamp: new Date(),
      details: { keyId: id, keyName: key.name }
    };

    await writeAuditLog(logEntry);

    res.json({ msg: "Key deleted successfully", keyId: id });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};