import { Hono } from 'hono';
import { db, users, payment_records, onboarding_profiles } from '@dailydish/db';
import { eq } from 'drizzle-orm';
import { requestDeletion, cancelDeletion, getDeletionStatus } from '../services/deletion';

type AppEnv = {
  Variables: {
    userId: string;
  };
};

export const account = new Hono<AppEnv>();

account.post('/delete', async (c) => {
  const userId = c.get('userId');
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);

  try {
    const result = await requestDeletion(userId);
    return c.json(result, 200);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return c.json({ error: message }, 400);
  }
});

account.post('/cancel-deletion', async (c) => {
  const userId = c.get('userId');
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);

  try {
    const result = await cancelDeletion(userId);
    return c.json(result, 200);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return c.json({ error: message }, 400);
  }
});

account.get('/deletion-status', async (c) => {
  const userId = c.get('userId');
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);

  try {
    const result = await getDeletionStatus(userId);
    return c.json(result, 200);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return c.json({ error: message }, 400);
  }
});

account.get('/profile', async (c) => {
  const userId = c.get('userId');
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);

  const [user] = await db
    .select({ id: users.id, name: users.name, email: users.email, deletion_status: users.deletion_status })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!user) return c.json({ error: 'User not found' }, 404);

  const [payment] = await db
    .select({ status: payment_records.status })
    .from(payment_records)
    .where(eq(payment_records.user_id, userId))
    .limit(1);

  const [profile] = await db
    .select({ location: onboarding_profiles.location, dietary_culture: onboarding_profiles.dietary_culture })
    .from(onboarding_profiles)
    .where(eq(onboarding_profiles.user_id, userId))
    .limit(1);

  return c.json({
    id: user.id,
    name: user.name,
    email: user.email,
    deletionStatus: user.deletion_status,
    subscriptionStatus: payment?.status || null,
    onboardingProfile: profile || null,
  }, 200);
});
