import AuditHead from '../models/AuditHead.js';
import AuditLog from '../models/AuditLog.js';
import { signChainedData, signData } from './crypto.js';
import { getMasterKey } from '../config/env.js';

const MAX_TRIES = 5;

// Mutex to prevent race conditions on the chain
let chainLock = Promise.resolve();
// The newest entry this process wrote, so truncation shows even if the stored head is deleted too
let lastWritten = null;

const headMac = (sequenceNumber, signature) => signData({ sequenceNumber, signature }, getMasterKey());

export const readAuditHead = async () => {
  const head = await AuditHead.findById('head').lean();
  if (!head) return null;
  return { ...head, genuine: head.mac === headMac(head.sequenceNumber, head.signature) };
};

const saveHead = async (sequenceNumber, signature) => {
  try {
    await AuditHead.updateOne(
      { _id: 'head', sequenceNumber: { $lt: sequenceNumber } },
      { sequenceNumber, signature, mac: headMac(sequenceNumber, signature) },
      { upsert: true }
    );
  } catch (err) {
    if (err.code !== 11000) throw err; // Another process has already moved the head
  }
};

// The entry to continue from. If the ledger is shorter than the signed head, continue from the head,
// so the missing entries stay visible as a gap.
const findTail = async () => {
  const [last, head] = await Promise.all([
    AuditLog.findOne({ sequenceNumber: { $gte: 0 } }).sort({ sequenceNumber: -1 }).lean(),
    readAuditHead()
  ]);
  if (head && !head.genuine) {
    console.error('🚨 The stored audit head was not signed by this server. Replacing it.');
    await AuditHead.deleteOne({ mac: head.mac });
  }
  const known = [
    last && { sequenceNumber: last.sequenceNumber, signature: last.integritySignature },
    head?.genuine && head,
    lastWritten
  ].filter(Boolean);
  if (known.length) return known.reduce((a, b) => (b.sequenceNumber > a.sequenceNumber ? b : a));

  // Ledgers from before entries were numbered
  const legacy = await AuditLog.findOne().sort({ _id: -1 }).lean();
  return { sequenceNumber: -1, signature: legacy?.integritySignature || 'GENESIS' };
};

const appendEntry = async (logEntry) => {
  // Sign exactly what MongoDB will store: plain JSON, with no undefined values
  const entry = {
    action: String(logEntry.action),
    actor: logEntry.actor || null,
    actorDisplay: String(logEntry.actorDisplay || 'System'),
    ipAddress: logEntry.ipAddress ? String(logEntry.ipAddress) : null,
    timestamp: logEntry.timestamp || new Date(),
    details: JSON.parse(JSON.stringify(logEntry.details || {}))
  };

  for (let attempt = 1; ; attempt++) {
    const tail = await findTail();
    const sequenceNumber = tail.sequenceNumber + 1;
    const signature = signChainedData(entry, getMasterKey(), tail.signature, sequenceNumber);
    try {
      const written = await AuditLog.create({
        ...entry,
        previousHash: tail.signature,
        sequenceNumber,
        integritySignature: signature
      });
      lastWritten = { sequenceNumber, signature };
      await saveHead(sequenceNumber, signature);
      // A copy outside the database: rewriting history also means rewriting the host's logs
      if (process.env.NODE_ENV === 'production') console.log(`[AUDIT HEAD] ${sequenceNumber} ${signature}`);
      return written;
    } catch (err) {
      // The unique sequence number stops two servers from writing the same link
      if (err.code !== 11000 || attempt === MAX_TRIES) throw err;
    }
  }
};

export const writeAuditLog = (logEntry) => {
  const write = chainLock.then(() => appendEntry(logEntry));
  // The caller sees a failure, but the next write must still run
  chainLock = write.catch(() => {});
  return write;
};
