import { describe, it, expect, vi } from 'vitest';
import { Hono } from 'hono';
import { corsMiddleware } from '../middleware/cors';
import { rateLimitMiddleware } from '../middleware/rate-limit';
import { authMiddleware } from '../middleware/auth';

describe('middleware', () => {
  it('should apply CORS', async () => {
    const app = new Hono();
    app.use('*', corsMiddleware);
    app.get('/', (c) => c.text('ok'));
    const res = await app.request('/', { method: 'OPTIONS' });
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeDefined();
  });

  it('should rate limit', async () => {
    const app = new Hono();
    app.use('*', rateLimitMiddleware);
    app.get('/', (c) => c.text('ok'));
    for (let i = 0; i < 101; i++) {
      await app.request('/', { headers: { 'x-forwarded-for': '127.0.0.1' } });
    }
    const res = await app.request('/', { headers: { 'x-forwarded-for': '127.0.0.1' } });
    expect(res.status).toBe(429);
  });

  it('should require auth', async () => {
    const app = new Hono();
    app.use('*', authMiddleware);
    app.get('/', (c) => c.text('ok'));
    const res = await app.request('/');
    expect(res.status).toBe(401);
  });
});
