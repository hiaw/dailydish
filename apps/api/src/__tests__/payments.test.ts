import { describe, it, expect, beforeEach, vi } from 'vitest';
import crypto from 'node:crypto';
import { Hono } from 'hono';

// ── mock stores (vi.hoisted so vi.mock factories can reference them) ───────────

const WEBHOOK_SECRET = vi.hoisted(() => 'test-webhook-secret-123');
const insertedRecords = vi.hoisted(() => [] as unknown[]);
const updatedRecords = vi.hoisted(() => [] as { set: unknown }[]);
const updatedUsers = vi.hoisted(() => [] as { set: unknown }[]);
const mockSelectResult = vi.hoisted(() => ({ current: [] as unknown[] }));

const mockDb = vi.hoisted(() => ({
  select: () => ({
    from: () => ({
      where: () => ({
        limit: () => Promise.resolve(mockSelectResult.current),
      }),
    }),
  }),
  insert: () => ({
    values: (val: unknown) => {
      insertedRecords.push(val);
      return Promise.resolve();
    },
  }),
  update: () => ({
    set: (setVal: unknown) => ({
      where: () => {
        if (setVal && typeof setVal === 'object' && 'status' in setVal) {
          updatedRecords.push({ set: setVal });
        }
        if (setVal && typeof setVal === 'object' && 'fly_machine_status' in setVal) {
          updatedUsers.push({ set: setVal });
        }
        return Promise.resolve();
      },
    }),
  }),
}));

// ── vi.mock MUST appear before imports of mocked modules ───────────────────────

vi.mock('@dailydish/db', () => ({
  db: mockDb,
  payment_records: {
    id: 'id',
    user_id: 'user_id',
    lemon_squeezy_subscription_id: 'lemon_squeezy_subscription_id',
    lemon_squeezy_customer_id: 'lemon_squeezy_customer_id',
    status: 'status',
    plan: 'plan',
    current_period_end: 'current_period_end',
    created_at: 'created_at',
    updated_at: 'updated_at',
  },
  users: {
    id: 'id',
    email: 'email',
    fly_machine_status: 'fly_machine_status',
  },
}));

vi.mock('drizzle-orm', () => ({
  eq: (col: string, val: string) => `${col}=${val}`,
}));

// ── imports (after mocks) ─────────────────────────────────────────────────────

function signPayload(body: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(body).digest('hex');
}

import { verifyWebhookSignature } from '../services/payments';

import { payments, webhooks } from '../routes/payments';

function makeSubscriptionPayload(eventName: string, userId?: string) {
  return {
    meta: {
      event_name: eventName,
      custom_data: userId ? { user_id: userId } : {},
    },
    data: {
      id: 'sub_12345',
      attributes: {
        customer_id: 'cust_67890',
        status: 'active',
        renews_at: '2025-02-01T00:00:00Z',
      },
    },
  };
}

async function sendWebhook(body: string, signature: string) {
  return webhooks.request('/lemonsqueezy', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Signature': signature,
    },
    body,
  });
}

describe('webhook endpoint', () => {
  beforeEach(() => {
    process.env.LEMON_SQUEEZY_WEBHOOK_SECRET = WEBHOOK_SECRET;
    insertedRecords.length = 0;
    updatedRecords.length = 0;
    updatedUsers.length = 0;
    mockSelectResult.current = [];
  });

  it('returns 401 for invalid signature', async () => {
    const body = JSON.stringify(makeSubscriptionPayload('subscription_created', 'user-1'));
    const res = await sendWebhook(body, 'invalid-signature');
    expect(res.status).toBe(401);
  });

  it('handles subscription_created and inserts record', async () => {
    const payload = makeSubscriptionPayload('subscription_created', 'user-1');
    const body = JSON.stringify(payload);
    const signature = signPayload(body, WEBHOOK_SECRET);

    const res = await sendWebhook(body, signature);
    expect(res.status).toBe(200);
    expect(insertedRecords.length).toBe(1);
  });

  it('handles subscription_created idempotently (no double-insert)', async () => {
    mockSelectResult.current = [{ id: 'existing-record' }];

    const payload = makeSubscriptionPayload('subscription_created', 'user-1');
    const body = JSON.stringify(payload);
    const signature = signPayload(body, WEBHOOK_SECRET);

    const res = await sendWebhook(body, signature);
    expect(res.status).toBe(200);
    expect(insertedRecords.length).toBe(0);
  });

  it('handles subscription_cancelled', async () => {
    const payload = makeSubscriptionPayload('subscription_cancelled');
    const body = JSON.stringify(payload);
    const signature = signPayload(body, WEBHOOK_SECRET);

    const res = await sendWebhook(body, signature);
    expect(res.status).toBe(200);
    expect(updatedRecords.length).toBe(1);
    expect((updatedRecords[0].set as Record<string, unknown>).status).toBe('cancelled');
  });

  it('handles subscription_updated', async () => {
    const payload = makeSubscriptionPayload('subscription_updated');
    const body = JSON.stringify(payload);
    const signature = signPayload(body, WEBHOOK_SECRET);

    const res = await sendWebhook(body, signature);
    expect(res.status).toBe(200);
    expect(updatedRecords.length).toBe(1);
  });

  it('returns 200 for unknown event type', async () => {
    const payload = makeSubscriptionPayload('order_created');
    const body = JSON.stringify(payload);
    const signature = signPayload(body, WEBHOOK_SECRET);

    const res = await sendWebhook(body, signature);
    expect(res.status).toBe(200);
  });
});

describe('checkout endpoint requires auth', () => {
  it('returns 401 without auth', async () => {
    const app = new Hono();

    const { authMiddleware } = await import('../middleware/auth');
    app.use('*', authMiddleware);
    app.route('/api/payments', payments);

    const res = await app.request('/api/payments/checkout', { method: 'POST' });
    expect(res.status).toBe(401);
  });
});
