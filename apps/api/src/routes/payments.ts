import { Hono } from 'hono';
import { db } from '@dailydish/db';
import { payment_records, users } from '@dailydish/db';
import { eq } from 'drizzle-orm';
import { createCheckoutUrl, verifyWebhookSignature } from '../services/payments';

type AppEnv = {
  Variables: {
    userId: string;
    jwtPayload: unknown;
  };
};

const payments = new Hono<AppEnv>();

payments.post('/checkout', async (c) => {
  const userId = c.get('userId') as string;
  if (!userId) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const userRows = await db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (userRows.length === 0) {
    return c.json({ error: 'User not found' }, 404);
  }

  try {
    const checkoutUrl = await createCheckoutUrl(userId, userRows[0].email);
    return c.json({ checkoutUrl });
  } catch (err) {
    console.error('[Payments] Checkout creation failed:', err);
    return c.json({ error: 'Failed to create checkout' }, 500);
  }
});

payments.get('/history', async (c) => {
  const userId = c.get('userId') as string;
  if (!userId) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const records = await db
    .select()
    .from(payment_records)
    .where(eq(payment_records.user_id, userId));

  return c.json({ records });
});

const webhooks = new Hono();

webhooks.post('/lemonsqueezy', async (c) => {
  const secret = process.env.LEMON_SQUEEZY_WEBHOOK_SECRET;
  if (!secret) {
    console.error('[Webhook] LEMON_SQUEEZY_WEBHOOK_SECRET not configured');
    return c.json({ error: 'Server misconfigured' }, 500);
  }

  const rawBody = await c.req.text();
  const signature = c.req.header('X-Signature') ?? '';

  if (!verifyWebhookSignature(rawBody, signature, secret)) {
    return c.json({ error: 'Invalid signature' }, 401);
  }

  let payload: WebhookPayload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return c.json({ error: 'Invalid JSON' }, 400);
  }

  const eventName = payload.meta?.event_name;

  switch (eventName) {
    case 'subscription_created': {
      const userId = payload.meta?.custom_data?.user_id;
      if (!userId) {
        console.error('[Webhook] subscription_created missing user_id in custom_data');
        return c.json({ error: 'Missing user_id' }, 400);
      }

      const subscriptionId = String(payload.data?.id);
      const customerId = String(payload.data?.attributes?.customer_id ?? '');

      const existing = await db
        .select({ id: payment_records.id })
        .from(payment_records)
        .where(eq(payment_records.lemon_squeezy_subscription_id, subscriptionId))
        .limit(1);

      if (existing.length > 0) {
        return c.json({ received: true });
      }

      const recordId = crypto.randomUUID();
      await db.insert(payment_records).values({
        id: recordId,
        user_id: userId,
        lemon_squeezy_subscription_id: subscriptionId,
        lemon_squeezy_customer_id: customerId,
        status: 'active',
        plan: 'default',
        current_period_end: payload.data?.attributes?.renews_at
          ? new Date(payload.data.attributes.renews_at)
          : null,
        created_at: new Date(),
        updated_at: new Date(),
      });

      await db
        .update(users)
        .set({ fly_machine_status: 'provisioning' })
        .where(eq(users.id, userId));

      console.log(`[Webhook] Provisioning triggered for user ${userId}, subscription ${subscriptionId}`);

      return c.json({ received: true });
    }

    case 'subscription_updated': {
      const subscriptionId = String(payload.data?.id);
      const newStatus = payload.data?.attributes?.status ?? 'active';

      await db
        .update(payment_records)
        .set({
          status: newStatus,
          current_period_end: payload.data?.attributes?.renews_at
            ? new Date(payload.data.attributes.renews_at)
            : null,
          updated_at: new Date(),
        })
        .where(eq(payment_records.lemon_squeezy_subscription_id, subscriptionId));

      return c.json({ received: true });
    }

    case 'subscription_cancelled': {
      const subscriptionId = String(payload.data?.id);

      await db
        .update(payment_records)
        .set({
          status: 'cancelled',
          updated_at: new Date(),
        })
        .where(eq(payment_records.lemon_squeezy_subscription_id, subscriptionId));

      return c.json({ received: true });
    }

    default:
      return c.json({ received: true });
  }
});

interface WebhookPayload {
  meta?: {
    event_name?: string;
    custom_data?: {
      user_id?: string;
    };
  };
  data?: {
    id?: string | number;
    attributes?: {
      customer_id?: string | number;
      status?: string;
      renews_at?: string;
    };
  };
}

export { payments, webhooks };
