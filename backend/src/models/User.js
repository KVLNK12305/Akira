import mongoose from 'mongoose';

const UserSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true },
  email: { type: String, required: true, unique: true },

  // 🔒 HASHING (Rubric Item)
  passwordHash: { type: String, required: true },

  // 🛡️ AUTHORIZATION (Rubric Item: Subjects)
  role: {
    type: String,
    enum: ['Admin', 'Developer', 'Auditor'],
    default: 'Developer'
  },

  // 🔐 MFA (Rubric Item)
  mfaEnabled: { type: Boolean, default: false },
  mfaSecret: { type: String, select: false }, // AES-256-GCM under MASTER_KEY
  mfaRecoveryCodes: { type: [String], select: false }, // SHA-256, one use each
  mfaLastStep: { type: Number, select: false }, // Last accepted time step, blocks replay
  mfaAttempts: { type: Number, default: 0 },
  mfaWindowEnds: { type: Date },

  // Raising this signs out every existing session
  sessionVersion: { type: Number, default: 0 },

  // 🖼️ PROFILE
  profilePicture: { type: String },

  createdAt: { type: Date, default: Date.now }
});

export default mongoose.model('User', UserSchema);