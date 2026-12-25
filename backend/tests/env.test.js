import { describe, expect, test } from 'bun:test';
import { getMasterKey, validateEnv } from '../src/config/env.js';

const PUBLIC_KEY = '0123456789abcdef'.repeat(4);
const GOOD_KEY = 'c3'.repeat(32);
const base = { MASTER_KEY: GOOD_KEY, JWT_SECRET: 'secret', MONGO_URI: 'mongodb://localhost/test' };

describe('getMasterKey', () => {
  test('returns a valid 256-bit hex key', () => {
    expect(getMasterKey({ MASTER_KEY: GOOD_KEY })).toBe(GOOD_KEY);
  });
  test('throws when missing or empty instead of using a fallback', () => {
    expect(() => getMasterKey({})).toThrow('not set');
    expect(() => getMasterKey({ MASTER_KEY: '' })).toThrow('not set');
  });
  test('throws on malformed keys', () => {
    for (const key of ['default_master_key', 'ab', 'zz'.repeat(32), GOOD_KEY + 'ab']) {
      expect(() => getMasterKey({ MASTER_KEY: key })).toThrow('64 hex');
    }
  });
});

describe('validateEnv', () => {
  test('accepts a complete configuration without warnings', () => {
    const warnings = [];
    validateEnv({ ...base, NODE_ENV: 'production' }, (m) => warnings.push(m));
    expect(warnings).toEqual([]);
  });
  test('rejects a published key in production, in any letter case', () => {
    for (const key of [PUBLIC_KEY, PUBLIC_KEY.toUpperCase()]) {
      expect(() => validateEnv({ ...base, MASTER_KEY: key, NODE_ENV: 'production' })).toThrow('published');
    }
  });
  test('warns about a published key in development', () => {
    const warnings = [];
    validateEnv({ ...base, MASTER_KEY: PUBLIC_KEY }, (m) => warnings.push(m));
    expect(warnings).toHaveLength(1);
  });
  test('requires JWT_SECRET and MONGO_URI', () => {
    expect(() => validateEnv({ ...base, JWT_SECRET: '' })).toThrow('JWT_SECRET');
    expect(() => validateEnv({ ...base, MONGO_URI: undefined })).toThrow('MONGO_URI');
  });
});
