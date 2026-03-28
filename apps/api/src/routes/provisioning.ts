import { Hono } from 'hono';
import { db, users } from '@dailydish/db';
import { eq } from 'drizzle-orm';
import { provisionAgent } from '../services/agent-provisioner';

type AppEnv = {
  Variables: {
    userId: string;
    jwtPayload: unknown;
  };
};

export const provisioning = new Hono<AppEnv>();

provisioning.post('/retry-provision', async (c) => {
  const userId = c.get('userId') as string;
  if (!userId) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const [user] = await db
    .select({ fly_machine_status: users.fly_machine_status })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!user) {
    return c.json({ error: 'User not found' }, 404);
  }

  if (user.fly_machine_status !== 'provisioning_failed') {
    return c.json({ error: 'No failed provisioning to retry' }, 400);
  }

  await provisionAgent(userId);

  const [updated] = await db
    .select({ fly_machine_status: users.fly_machine_status })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  return c.json({ status: updated?.fly_machine_status ?? 'unknown' }, 200);
});
