// Fail-fast validation for the secrets AKIRA cannot run safely without.

import crypto from 'crypto';

const HEX_256_BIT = /^[0-9a-f]{64}$/i;

// Keys that have been published in this repository. Anyone can read them, so
// they must never protect real data.
const PUBLIC_KEYS = new Set([
  '8f4b2e1c9d0a3f5b7e6d8c1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c',
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
]);

const HOW_TO_GENERATE = 'Generate one with: openssl rand -hex 32';

export const isPublicKey = (key) => PUBLIC_KEYS.has(String(key).toLowerCase());

// Returns the master key, or throws. There is deliberately no fallback value.
export const getMasterKey = (env = process.env) => {
  const key = env.MASTER_KEY;
  if (!key) {
    throw new Error(`MASTER_KEY is not set. ${HOW_TO_GENERATE}`);
  }
  if (!HEX_256_BIT.test(key)) {
    throw new Error(`MASTER_KEY must be 64 hex characters (256 bits). ${HOW_TO_GENERATE}`);
  }
  return key;
};

// Machine tokens never share a signing key with people's sessions, even when TOKEN_SECRET is unset.
export const getTokenSecret = (env = process.env) => {
  if (env.TOKEN_SECRET) return env.TOKEN_SECRET;
  if (!env.JWT_SECRET) throw new Error('JWT_SECRET is not set.');
  return crypto.createHmac('sha256', env.JWT_SECRET).update('akira-machine-token').digest('hex');
};

// Called once at startup, before the server accepts traffic.
export const validateEnv = (env = process.env, warn = console.warn) => {
  const key = getMasterKey(env);

  if (isPublicKey(key)) {
    const message = `MASTER_KEY is a value published in the AKIRA repository. ${HOW_TO_GENERATE}`;
    if (env.NODE_ENV === 'production') throw new Error(message);
    warn(`WARNING: ${message}`);
  }

  for (const name of ['JWT_SECRET', 'MONGO_URI']) {
    if (!env[name]) throw new Error(`${name} is not set.`);
  }
};
