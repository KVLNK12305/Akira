import mongoose from 'mongoose';

// The newest ledger entry, signed. Deleting entries from the end leaves this pointing past them.
const AuditHeadSchema = new mongoose.Schema({
  _id: { type: String, default: 'head' },
  sequenceNumber: { type: Number, required: true },
  signature: { type: String, required: true },
  mac: { type: String, required: true }
}, { versionKey: false });

export default mongoose.model('AuditHead', AuditHeadSchema);
