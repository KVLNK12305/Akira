import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import express from 'express';
import { createCorsMiddleware, getAllowedOrigins } from '../src/config/cors.js';

const PROD = 'https://akira-lake.vercel.app';
const LOCAL = 'http://localhost:5173';

const start = (env) => new Promise((resolve) => {
  const app = express();
  const state = { handled: 0 };
  app.use(createCorsMiddleware(env));
  app.all('/data', (req, res) => { state.handled++; res.json({ ok: true }); });
  const server = app.listen(0, '127.0.0.1', () => {
    state.url = `http://127.0.0.1:${server.address().port}/data`;
    state.close = () => server.close();
    resolve(state);
  });
});

let prod, dev;
beforeAll(async () => {
  prod = await start({ NODE_ENV: 'production' });
  dev = await start({});
});
afterAll(() => { prod.close(); dev.close(); });

describe('production', () => {
  test('allows the deployed frontend with credentials', async () => {
    const res = await fetch(prod.url, { headers: { Origin: PROD } });
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe(PROD);
    expect(res.headers.get('access-control-allow-credentials')).toBe('true');
  });

  test('answers preflight for the deployed frontend', async () => {
    const res = await fetch(prod.url, {
      method: 'OPTIONS',
      headers: { Origin: PROD, 'Access-Control-Request-Method': 'DELETE' }
    });
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-methods')).toContain('DELETE');
  });

  const blocked = [
    'https://attacker.vercel.app',
    'https://attacker.onrender.com',
    'https://akira-lake.vercel.app.attacker.com',
    'https://attacker-akira-lake.vercel.app',
    'http://akira-lake.vercel.app',
    LOCAL,
    'null'
  ];
  for (const origin of blocked) {
    test(`blocks ${origin} before the route runs`, async () => {
      const before = prod.handled;
      for (const method of ['GET', 'POST', 'OPTIONS']) {
        const res = await fetch(prod.url, { method, headers: { Origin: origin } });
        expect(res.status).toBe(403);
        expect(res.headers.get('access-control-allow-origin')).toBeNull();
      }
      expect(prod.handled).toBe(before);
    });
  }

  test('allows machine clients that send no Origin', async () => {
    expect((await fetch(prod.url)).status).toBe(200);
  });
});

test('development also allows the local frontend', async () => {
  const res = await fetch(dev.url, { headers: { Origin: LOCAL } });
  expect(res.status).toBe(200);
  expect(res.headers.get('access-control-allow-origin')).toBe(LOCAL);
});

test('Render counts as production, and CORS_ORIGIN adds one exact origin', () => {
  const origins = getAllowedOrigins({ RENDER: 'true', CORS_ORIGIN: 'https://staging.example.com/' });
  expect([...origins]).toEqual([PROD, 'https://staging.example.com']);
});
