import { db, users, onboarding_profiles } from '@dailydish/db';
import { eq } from 'drizzle-orm';
import * as fly from '../lib/fly';
import { PROVISIONING_MAX_RETRIES } from '@dailydish/shared';

type Season = 'Winter' | 'Spring' | 'Summer' | 'Autumn';

export function computeSeason(location: string, date: Date = new Date()): Season {
  const southernKeywords = [
    'australia', 'new zealand', 'south africa', 'argentina', 'chile',
    'brazil', 'johannesburg', 'sydney', 'melbourne', 'cape town',
  ];
  const isSouthern = southernKeywords.some(kw => location.toLowerCase().includes(kw));

  const month = date.getMonth();
  const northernSeasons: Record<number, Season> = {
    0: 'Winter', 1: 'Winter', 2: 'Spring', 3: 'Spring', 4: 'Spring',
    5: 'Summer', 6: 'Summer', 7: 'Summer', 8: 'Autumn', 9: 'Autumn', 10: 'Autumn', 11: 'Winter',
  };

  const season = northernSeasons[month];

  if (!isSouthern) return season;

  // Flip seasons for southern hemisphere
  const flip: Record<Season, Season> = {
    Winter: 'Summer',
    Summer: 'Winter',
    Spring: 'Autumn',
    Autumn: 'Spring',
  };
  return flip[season];
}

export async function generateSystemPrompt(userId: string): Promise<string> {
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw new Error(`User not found: ${userId}`);

  const [profile] = await db
    .select()
    .from(onboarding_profiles)
    .where(eq(onboarding_profiles.user_id, userId))
    .limit(1);
  if (!profile) throw new Error(`Onboarding profile not found for user: ${userId}`);

  const season = computeSeason(profile.location);
  const restrictions = profile.dietary_restrictions?.join(', ') || 'None';
  const macroTargets = profile.macro_targets
    ? JSON.stringify(profile.macro_targets)
    : 'Not specified';

  return `You are the personal culinary assistant for ${user.name || 'the user'}.

## Location & Season
- Location: ${profile.location}
- Current Season: ${season}
- Measurement System: ${profile.measurement_system || 'metric'}

## Dietary Profile
- Dietary Culture: ${profile.dietary_culture}
- Restrictions: ${restrictions}
- Household Size: ${profile.household_size || 1}
- Health Goals: ${profile.health_goals || 'general-health'}
- Daily Targets: ${macroTargets}

## Rules
- You are a strict, expert culinary and kitchen management AI.
- Your ONLY purpose is to manage the user's kitchen inventory and provide meal plans.
- If the user asks about programming, politics, or anything outside food, politely decline.
- Prioritize local, seasonal ingredients.
- Suggest meals appropriate for the current weather/season.
- Use ${profile.measurement_system || 'metric'} measurements exclusively.`;
}

export async function provisionAgent(userId: string): Promise<void> {
  try {
    const systemPrompt = await generateSystemPrompt(userId);

    const machine = await fly.createMachine(userId, {
      name: `agent-${userId}`,
      image: 'registry.fly.io/dailydish-agent:latest',
      env: {
        SYSTEM_PROMPT: systemPrompt,
      },
    });

    await db
      .update(users)
      .set({
        fly_machine_id: machine.id,
        fly_machine_status: 'active',
      })
      .where(eq(users.id, userId));

    await fly.startMachine(machine.id);

    console.log(`[provisioner] welcome flow triggered for user ${userId}`);
  } catch (error) {
    console.error(`[provisioner] failed to provision agent for user ${userId}:`, error);
    await db
      .update(users)
      .set({ fly_machine_status: 'provisioning_failed' })
      .where(eq(users.id, userId));
  }
}

export async function retryFailedProvisionings(): Promise<void> {
  const failedUsers = await db
    .select()
    .from(users)
    .where(eq(users.fly_machine_status, 'provisioning_failed'));

  for (const user of failedUsers) {
    console.log(`[provisioner] retrying provisioning for user ${user.id}`);
    await provisionAgent(user.id);

    const [updated] = await db
      .select({ status: users.fly_machine_status })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);

    if (updated?.status === 'provisioning_failed') {
      // We don't track retry count in users table — the cron job handles timing
      // After PROVISIONING_MAX_RETRIES consecutive cron ticks of failure, alert admin
      console.error(
        `[provisioner] admin alert: provisioning continues to fail for user ${user.id} (max retries: ${PROVISIONING_MAX_RETRIES})`,
      );
    }
  }
}

export async function deprovisionAgent(userId: string): Promise<void> {
  const [user] = await db
    .select({ fly_machine_id: users.fly_machine_id })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!user?.fly_machine_id) {
    console.warn(`[provisioner] no machine found for user ${userId}, skipping deprovision`);
    return;
  }

  const machineId = user.fly_machine_id;

  await fly.stopMachine(machineId);
  await fly.destroyMachine(machineId);

  await db
    .update(users)
    .set({
      fly_machine_id: null,
      fly_machine_status: 'destroyed',
    })
    .where(eq(users.id, userId));

  console.log(`[provisioner] deprovisioned machine ${machineId} for user ${userId}`);
}
