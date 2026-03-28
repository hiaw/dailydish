import { Hono } from 'hono';
import { db, users, onboarding_profiles } from '@dailydish/db';
import { eq } from 'drizzle-orm';
import { onboardingSchema } from '@dailydish/shared';
import { provisionAgent } from '../services/agent-provisioner';
import { sendWelcomeEmail } from '../services/email';

type AppEnv = {
  Variables: {
    userId: string;
  };
};

export const onboarding = new Hono<AppEnv>();

onboarding.post('/', async (c) => {
  const userId = c.get('userId');
  if (!userId) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const body = await c.req.json();
  const parsed = onboardingSchema.safeParse(body);

  if (!parsed.success) {
    return c.json({ error: 'Invalid input', details: parsed.error.flatten() }, 400);
  }

  const [user] = await db
    .select({ email: users.email, name: users.name })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!user) {
    return c.json({ error: 'User not found' }, 404);
  }

  const profileId = crypto.randomUUID();
  await db.insert(onboarding_profiles).values({
    id: profileId,
    user_id: userId,
    location: parsed.data.location,
    dietary_culture: parsed.data.dietaryCulture,
    dietary_restrictions: parsed.data.dietaryRestrictions,
    household_size: parsed.data.householdSize,
    health_goals: parsed.data.healthGoals,
    macro_targets: parsed.data.macroTargets,
    measurement_system: parsed.data.measurementSystem,
  });

  await db
    .update(users)
    .set({ onboarding_completed: true, fly_machine_status: 'provisioning' })
    .where(eq(users.id, userId));

  provisionAgent(userId).catch(console.error);
  sendWelcomeEmail(user.email, user.name || 'there').catch(console.error);

  return c.json({ status: 'provisioning', message: 'Your AI chef is being prepared!' }, 200);
});

onboarding.get('/profile', async (c) => {
  const userId = c.get('userId');
  if (!userId) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const [profile] = await db
    .select()
    .from(onboarding_profiles)
    .where(eq(onboarding_profiles.user_id, userId))
    .limit(1);

  if (!profile) {
    return c.json({ error: 'Profile not found' }, 404);
  }

  return c.json({
    id: profile.id,
    location: profile.location,
    dietaryCulture: profile.dietary_culture,
    dietaryRestrictions: profile.dietary_restrictions,
    householdSize: profile.household_size,
    healthGoals: profile.health_goals,
    macroTargets: profile.macro_targets,
    measurementSystem: profile.measurement_system,
  }, 200);
});
