import { pgTable, text, timestamp, boolean, integer, jsonb } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  email: text('email').unique().notNull(),
  name: text('name'),
  image: text('image'),
  created_at: timestamp('created_at').defaultNow(),
  updated_at: timestamp('updated_at'),
  deletion_status: text('deletion_status').default('active'),
  deletion_requested_at: timestamp('deletion_requested_at'),
  fly_machine_id: text('fly_machine_id'),
  fly_machine_status: text('fly_machine_status').default('none'),
  onboarding_completed: boolean('onboarding_completed').default(false),
});

export const sessions = pgTable('sessions', {
  id: text('id').primaryKey(),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  token: text('token').notNull(),
  expires_at: timestamp('expires_at').notNull(),
});

export const accounts = pgTable('accounts', {
  id: text('id').primaryKey(),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  provider: text('provider').notNull(),
  provider_account_id: text('provider_account_id').notNull(),
});

export const verifications = pgTable('verifications', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expires_at: timestamp('expires_at').notNull(),
});

export const onboarding_profiles = pgTable('onboarding_profiles', {
  id: text('id').primaryKey(),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  location: text('location').notNull(),
  dietary_culture: text('dietary_culture').notNull(),
  dietary_restrictions: text('dietary_restrictions').array(),
  household_size: integer('household_size').default(1),
  health_goals: text('health_goals'),
  macro_targets: jsonb('macro_targets'),
  measurement_system: text('measurement_system').default('metric'),
  created_at: timestamp('created_at').defaultNow(),
});

export const payment_records = pgTable('payment_records', {
  id: text('id').primaryKey(),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  lemon_squeezy_subscription_id: text('lemon_squeezy_subscription_id').unique(),
  lemon_squeezy_customer_id: text('lemon_squeezy_customer_id'),
  status: text('status').notNull(),
  plan: text('plan').notNull(),
  current_period_end: timestamp('current_period_end'),
  created_at: timestamp('created_at').defaultNow(),
  updated_at: timestamp('updated_at'),
});

export const deletion_jobs = pgTable('deletion_jobs', {
  id: text('id').primaryKey(),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  status: text('status').notNull().default('pending'),
  last_step_completed: text('last_step_completed'),
  retry_count: integer('retry_count').default(0),
  last_error: text('last_error'),
  scheduled_deletion_at: timestamp('scheduled_deletion_at').notNull(),
  email_day0_sent: boolean('email_day0_sent').default(false),
  email_day7_sent: boolean('email_day7_sent').default(false),
  email_day13_sent: boolean('email_day13_sent').default(false),
  created_at: timestamp('created_at').defaultNow(),
  updated_at: timestamp('updated_at'),
});
