import { describe, it, expect } from 'vitest';
import * as schema from '../schema';

describe('schema', () => {
  it('should have all tables', () => {
    expect(schema.users).toBeDefined();
    expect(schema.sessions).toBeDefined();
    expect(schema.accounts).toBeDefined();
    expect(schema.verifications).toBeDefined();
    expect(schema.onboarding_profiles).toBeDefined();
    expect(schema.payment_records).toBeDefined();
    expect(schema.deletion_jobs).toBeDefined();
  });
});
