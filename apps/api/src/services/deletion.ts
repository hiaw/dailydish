import { db, users, payment_records, deletion_jobs } from '@dailydish/db';
import { eq, and, or, isNull, isNotNull } from 'drizzle-orm';
import { DELETION_GRACE_PERIOD_DAYS } from '@dailydish/shared';
import {
  sendDeletionConfirmationEmail,
  sendDeletionReminderEmail,
  sendDeletionFinalWarningEmail,
} from './email';
import { deprovisionAgent } from './agent-provisioner';
import { cancelSubscription } from './payments';

export async function requestDeletion(userId: string) {
  const [user] = await db
    .select({ deletion_status: users.deletion_status, email: users.email, name: users.name })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!user) throw new Error('User not found');
  if (user.deletion_status !== 'active') throw new Error('Deletion already requested');

  const scheduledDeletionAt = new Date(Date.now() + DELETION_GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000);
  const jobId = crypto.randomUUID();

  await db.insert(deletion_jobs).values({
    id: jobId,
    user_id: userId,
    status: 'pending',
    scheduled_deletion_at: scheduledDeletionAt,
    email_day0_sent: false,
    email_day7_sent: false,
    email_day13_sent: false,
  });

  await db
    .update(users)
    .set({ deletion_status: 'pending_deletion', deletion_requested_at: new Date() })
    .where(eq(users.id, userId));

  await sendDeletionConfirmationEmail(user.email, user.name || 'there', scheduledDeletionAt.toLocaleDateString());

  return {
    status: 'pending_deletion',
    scheduledDeletionAt: scheduledDeletionAt.toISOString(),
    daysRemaining: DELETION_GRACE_PERIOD_DAYS,
  };
}

export async function cancelDeletion(userId: string) {
  const [user] = await db
    .select({ deletion_status: users.deletion_status })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!user) throw new Error('User not found');
  if (user.deletion_status !== 'pending_deletion') throw new Error('No deletion pending');

  await db.update(users).set({ deletion_status: 'active', deletion_requested_at: null }).where(eq(users.id, userId));
  await db.delete(deletion_jobs).where(eq(deletion_jobs.user_id, userId));

  return { status: 'active' };
}

export async function getDeletionStatus(userId: string) {
  const [user] = await db
    .select({ deletion_status: users.deletion_status, deletion_requested_at: users.deletion_requested_at })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!user) throw new Error('User not found');

  let daysRemaining: number | null = null;
  if (user.deletion_status === 'pending_deletion' && user.deletion_requested_at) {
    const daysPassed = Math.floor((Date.now() - user.deletion_requested_at.getTime()) / (24 * 60 * 60 * 1000));
    daysRemaining = Math.max(0, DELETION_GRACE_PERIOD_DAYS - daysPassed);
  }

  return {
    status: user.deletion_status,
    scheduledDeletionAt: user.deletion_requested_at
      ? new Date(user.deletion_requested_at.getTime() + DELETION_GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000).toISOString()
      : null,
    daysRemaining,
  };
}

export async function processDeletionJobs() {
  const jobs = await db
    .select()
    .from(deletion_jobs)
    .where(
      and(
        or(eq(deletion_jobs.status, 'pending'), isNull(deletion_jobs.status)),
      )
    );

  for (const job of jobs) {
    try {
      await processDeletionJob(job);
    } catch (err) {
      console.error(`[deletion] failed to process job ${job.id}:`, err);
      await db
        .update(deletion_jobs)
        .set({ retry_count: (job.retry_count || 0) + 1, last_error: err instanceof Error ? err.message : 'Unknown error' })
        .where(eq(deletion_jobs.id, job.id));
    }
  }
}

async function processDeletionJob(job: { id: string; user_id: string; last_step_completed: string | null; retry_count: number; email_day0_sent: boolean; email_day7_sent: boolean; email_day13_sent: boolean }) {
  const [user] = await db
    .select({ email: users.email, name: users.name, deletion_requested_at: users.deletion_requested_at })
    .from(users)
    .where(eq(users.id, job.user_id))
    .limit(1);

  if (!user || !user.deletion_requested_at) return;

  const daysPassed = Math.floor((Date.now() - user.deletion_requested_at.getTime()) / (24 * 60 * 60 * 1000));

  // Day 7 reminder
  if (daysPassed >= 7 && !job.email_day7_sent) {
    await sendDeletionReminderEmail(user.email, user.name || 'there', DELETION_GRACE_PERIOD_DAYS - daysPassed);
    await db.update(deletion_jobs).set({ email_day7_sent: true }).where(eq(deletion_jobs.id, job.id));
  }

  // Day 13 warning
  if (daysPassed >= 13 && !job.email_day13_sent) {
    await sendDeletionFinalWarningEmail(user.email, user.name || 'there');
    await db.update(deletion_jobs).set({ email_day13_sent: true }).where(eq(deletion_jobs.id, job.id));
  }

  // Day 14 - hard delete
  if (daysPassed >= DELETION_GRACE_PERIOD_DAYS) {
    // Step 1: Neon cleanup
    if (job.last_step_completed !== 'neon_cleaned') {
      await db.delete(onboarding_profiles).where(eq(onboarding_profiles.user_id, job.user_id));
      await db.delete(payment_records).where(eq(payment_records.user_id, job.user_id));
      await db.delete(users).where(eq(users.id, job.user_id));
      await db.update(deletion_jobs).set({ last_step_completed: 'neon_cleaned' }).where(eq(deletion_jobs.id, job.id));
    }

    // Step 2: Fly machine destruction
    if (job.last_step_completed === 'neon_cleaned') {
      await deprovisionAgent(job.user_id);
      await db.update(deletion_jobs).set({ last_step_completed: 'fly_destroyed' }).where(eq(deletion_jobs.id, job.id));
    }

    // Step 3: Subscription cancellation
    if (job.last_step_completed === 'fly_destroyed') {
      const [payment] = await db.select().from(payment_records).where(eq(payment_records.user_id, job.user_id)).limit(1);
      if (payment?.lemon_squeezy_subscription_id) {
        await cancelSubscription(payment.lemon_squeezy_subscription_id);
      }
      await db.update(deletion_jobs).set({ last_step_completed: 'subscription_cancelled' }).where(eq(deletion_jobs.id, job.id));
    }

    // Step 4: Mark complete
    if (job.last_step_completed === 'subscription_cancelled') {
      await db.update(deletion_jobs).set({ status: 'completed' }).where(eq(deletion_jobs.id, job.id));
    }
  }
}
