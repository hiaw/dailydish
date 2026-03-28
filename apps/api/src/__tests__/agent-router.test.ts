import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Hono } from 'hono';

// ── mock stores ────────────────────────────────────────────────────────────────

const mockSelectResult = { current: [] as unknown[] };

const mockDb = vi.hoisted(() => ({
  select: () => ({
    from: () => ({
      where: () => ({
        limit: () => Promise.resolve(mockSelectResult.current),
      }),
    }),
  }),
  insert: () => ({
    values: () => Promise.resolve(),
  }),
  update: () => ({
    set: () => ({
      where: () => Promise.resolve(),
    }),
  }),
}));

// ── vi.mock MUST appear before imports of mocked modules ───────────────────────

vi.mock('@dailydish/db', () => ({
  db: mockDb,
  users: {
    id: 'id',
    email: 'email',
    fly_machine_id: 'fly_machine_id',
    fly_machine_status: 'fly_machine_status',
  },
}));

vi.mock('drizzle-orm', () => ({
  eq: (col: string, _val: string) => `${col}`,
}));

// ── imports (after mocks) ────────────────────────────────────────────────────

const originalFetch = globalThis.fetch;

import {
  getAgentUrl,
  sendMessageToAgent,
  wakeAgent,
  AgentNotProvisionedError,
} from '../services/agent-router';

import { agent } from '../routes/agent';

function createMockStream(chunks: string[]): ReadableStream {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(new TextEncoder().encode(chunk));
      }
      controller.close();
    },
  });
}

function buildAuthedApp(): Hono {
  const app = new Hono();
  app.use('*', async (c, next) => {
    c.set('userId' as never, 'test-user-123' as never);
    c.set('jwtPayload' as never, { sub: 'test-user-123' } as never);
    await next();
  });
  app.route('/api/agent', agent);
  return app;
}

describe('getAgentUrl', () => {
  beforeEach(() => {
    mockSelectResult.current = [];
  });

  it('returns correct URL for user with active machine', async () => {
    mockSelectResult.current = [
      { flyMachineId: 'machine-abc123', flyMachineStatus: 'active' },
    ];

    const result = await getAgentUrl('user-1');
    expect(result.url).toBe(
      'http://machine-abc123.vm.dailydish-agent.internal:8080',
    );
    expect(result.status).toBe('active');
  });

  it('throws AgentNotProvisionedError for user without machine', async () => {
    mockSelectResult.current = [
      { flyMachineId: null, flyMachineStatus: 'none' },
    ];

    await expect(getAgentUrl('user-1')).rejects.toThrow(AgentNotProvisionedError);
  });

  it('throws for user not found', async () => {
    mockSelectResult.current = [];

    await expect(getAgentUrl('nonexistent')).rejects.toThrow('not found');
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });
});

describe('wakeAgent', () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('returns true when agent is healthy', async () => {
    const mockStream = new ReadableStream();
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      body: mockStream,
    });

    const result = await wakeAgent('http://machine-123.vm.dailydish-agent.internal:8080');
    expect(result).toBe(true);
  });

  it('returns false when agent times out', { timeout: 10000 }, async () => {
    globalThis.fetch = vi.fn().mockImplementation(() => new Promise((_res, rej) => {
      setTimeout(() => rej(new Error('timeout')), 6000);
    }));

    const result = await wakeAgent('http://machine-123.vm.dailydish-agent.internal:8080');
    expect(result).toBe(false);
  });
});

describe('POST /api/agent/message', () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('returns 401 without auth', async () => {
    const app = new Hono();
    app.route('/api/agent', agent);
    const res = await app.request('/api/agent/message', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: 'hello' }),
    });
    expect(res.status).toBe(401);
  });

  it('returns 400 for empty message', async () => {
    const app = buildAuthedApp();
    const res = await app.request('/api/agent/message', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: '' }),
    });
    expect(res.status).toBe(400);
  });

  it('streams SSE response from agent', async () => {
    const chunks = ['Hello', ' world'];
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      body: createMockStream(chunks),
    });

    mockSelectResult.current = [
      { flyMachineId: 'machine-abc', flyMachineStatus: 'active' },
    ];

    const app = buildAuthedApp();
    const res = await app.request('/api/agent/message', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: 'hello' }),
    });

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
  });
});

describe('GET /api/agent/status', () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('returns 401 without auth', async () => {
    const app = new Hono();
    app.route('/api/agent', agent);
    const res = await app.request('/api/agent/status', { method: 'GET' });
    expect(res.status).toBe(401);
  });

  it('returns not_provisioned when user has no machine', async () => {
    mockSelectResult.current = [
      { flyMachineId: null, flyMachineStatus: 'none' },
    ];

    const app = buildAuthedApp();
    const res = await app.request('/api/agent/status', { method: 'GET' });
    const body = await res.json();
    expect(body.status).toBe('not_provisioned');
  });

  it('returns running for active machine', async () => {
    mockSelectResult.current = [
      { flyMachineId: 'machine-xyz', flyMachineStatus: 'active' },
    ];

    const app = buildAuthedApp();
    const res = await app.request('/api/agent/status', { method: 'GET' });
    const body = await res.json();
    expect(body.status).toBe('running');
  });

  it('returns error for failed provisioning', async () => {
    mockSelectResult.current = [
      { flyMachineId: 'machine-err', flyMachineStatus: 'provisioning_failed' },
    ];

    const app = buildAuthedApp();
    const res = await app.request('/api/agent/status', { method: 'GET' });
    const body = await res.json();
    expect(body.status).toBe('error');
  });
});
