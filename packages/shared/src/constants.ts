export const DELETION_GRACE_PERIOD_DAYS = 14;
export const DELETION_REMINDER_DAYS = [0, 7, 13] as const;

export const CRON_BATCH_SIZE = 50;
export const CRON_BATCH_INTERVAL_MS = 30_000;

export const PROVISIONING_MAX_RETRIES = 3;
export const PROVISIONING_RETRY_INTERVAL_MS = 5 * 60 * 1000;

export const DIETARY_CULTURES = [
  'Mediterranean',
  'South Asian',
  'East Asian',
  'Standard American',
  'Latin American',
  'Middle Eastern',
  'African',
  'Halal',
  'Kosher',
  'Other',
] as const;

export const HEALTH_GOALS = [
  'weight-loss',
  'muscle-gain',
  'maintenance',
  'general-health',
] as const;

export const MEASUREMENT_SYSTEMS = ['metric', 'imperial'] as const;
