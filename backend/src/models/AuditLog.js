import mongoose from 'mongoose';

const AuditLogSchema = new mongoose.Schema({
  action: {
    type: String,
    required: true,
    index: true // ⚡ Faster searches for 'KEY_GENERATED' etc.
  },
  actor: {
    type: mongoose.Schema.Types.ObjectId, // Link to User ID
    ref: 'User',
    required: false // Allow null for anonymous actions (denials)
  },
  actorDisplay: {
    type: String, // "Admin", "System", "Machine: Node-1", etc.
    required: true
  },
  ipAddress: {
    type: String
  },
  timestamp: {
    type: Date,
    default: Date.now,
    index: true // ⚡ Faster sorting by date
  },
  details: {
    type: mongoose.Schema.Types.Mixed, // Stores any JSON data
    default: {}
  },

  // ✍️ DIGITAL SIGNATURE (The Rubric Requirement)
  integritySignature: {
    type: String,
    required: true
  },

  // Hash chain: each entry links to its predecessor
  previousHash: {
    type: String,
    default: 'GENESIS'  // First entry in the chain
  },

  // Monotonic sequence number (detects deletions)
  sequenceNumber: {
    type: Number,
    required: true
  }
}, { minimize: false }); // Keep empty objects, because they are part of what was signed

AuditLogSchema.index({ sequenceNumber: 1 }, { unique: true, name: 'sequenceNumber_unique' });

// Append-only from application code. Someone with database access can still edit entries,
// which is what the hash chain is there to reveal.
const refuse = () => { throw new Error('Audit logs are append-only.'); };
AuditLogSchema.pre([
  'updateOne', 'updateMany', 'replaceOne', 'findOneAndUpdate', 'findOneAndReplace',
  'deleteOne', 'deleteMany', 'findOneAndDelete'
], { query: true, document: true }, refuse);
AuditLogSchema.pre('save', function () { if (!this.isNew) refuse(); });

export default mongoose.model('AuditLog', AuditLogSchema);