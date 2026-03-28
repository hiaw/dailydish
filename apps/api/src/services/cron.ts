import { db, users } from '@dailydish/db';
import { eq, and } from 'drizzle-orm';
import { CRON_BATCH_SIZE, CRON_BATCH_INTERVAL_MS } from '@dailydish/shared';
import { sendMessageToAgent, getAgentUrl } from './agent-router';
import { retryFailedProvisionings } from './agent-provisioner';
import { processDeletionJobs } from './deletion';

export async function runStaggeredCron(taskName: string, systemMessage: string) {
  const activeUsers = await db
    .select({ id: users.id, fly_machine_id: users.fly_machine_id, fly_machine_status: users.fly_machine_status })
    .from(users)
    .where(
      and(
        eq(users.deletion_status, 'active'),
        eq(users.fly_machine_status, 'active'),
      )
    );

  const batches = chunkArray(activeUsers, CRON_BATCH_SIZE);
  let succeeded = 0;
  let failed = 0;
  const start = Date.now();

  for (const batch of batches) {
    await Promise.allSettled(
      batch.map(async (user) => {
        try {
          const agentUrl = await getAgentUrl(user.id);
          await sendMessageToAgent(agentUrl, systemMessage, user.id);
          succeeded++;
        } catch (err) {
          console.error(`[cron:${taskName}] failed for user ${user.id}:`, err);
          failed++;
        }
      })
    );
    await sleep(CRON_BATCH_INTERVAL_MS);
  }

  const duration = Date.now() - start;
  console.log(`[cron:${taskName}] completed: ${succeeded} succeeded, ${failed} failed, ${duration}ms`);
  return { total: activeUsers.length, succeeded, failed, duration };
}

export async function scheduleDailyMealPlan() {
  const message = 'It is 6 AM. Review the user inventory and dietary profile. Generate today meal plan. Email it to the user using the send-email tool.';
  return runStaggeredCron('daily-meal-plan', message);
}

export async function scheduleWeeklyShoppingList() {
  const message = 'It is Friday 5 PM. Review the user inventory, upcoming meal plans, and items running low. Generate a comprehensive shopping list for the upcoming week. Email it to the user using the send-email tool, grouped by store section.';
  return runStaggeredCron('weekly-shopping-list', message);
}

export async function processScheduledJobs() {
  const now = new Date();
  const hour = now.getUTCHours();
  const minute = now.getUTCMinutes();
  const isFriday = now.getUTCDay() === 5;

  // Daily meal plan at 06:00 UTC (±5 min)
  if (hour === 6 && minute <= 5) {
    await scheduleDailyMealPlan();
  }

  // Weekly shopping list on Friday at 17:00 UTC (±5 min)
  if (isFriday && hour === 17 && minute <= 5) {
    await scheduleWeeklyShoppingList();
  }
}

function chunkArray<T>(array: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < array.length; i += size) {
    chunks.push(array.slice(i, i + size));
  }
  return chunks;
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export function startCronScheduler() {
  const FIVE_MINUTES_MS = 5 * 60 * 1000;
  setInterval(() => {
    processScheduledJobs().catch(console.error);
    retryFailedProvisionings().catch(console.error);
    processDeletionJobs().catch(console.error);
  }, FIVE_MINUTES_MS);
}
