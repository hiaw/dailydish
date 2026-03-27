import { sql } from 'drizzle-orm';
import { onboarding_profiles, payment_records, deletion_jobs } from './schema';

export const rlsPolicies = [
  sql`ALTER TABLE ${onboarding_profiles} ENABLE ROW LEVEL SECURITY;`,
  sql`CREATE POLICY onboarding_profiles_user_policy ON ${onboarding_profiles} USING (user_id = current_setting('app.current_user_id'));`,
  sql`ALTER TABLE ${payment_records} ENABLE ROW LEVEL SECURITY;`,
  sql`CREATE POLICY payment_records_user_policy ON ${payment_records} USING (user_id = current_setting('app.current_user_id'));`,
  sql`ALTER TABLE ${deletion_jobs} ENABLE ROW LEVEL SECURITY;`,
  sql`CREATE POLICY deletion_jobs_user_policy ON ${deletion_jobs} USING (user_id = current_setting('app.current_user_id'));`,
];

export async function setCurrentUser(db: any, userId: string) {
  await db.execute(sql`SET LOCAL app.current_user_id = ${userId}`);
}
