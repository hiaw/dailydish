import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  testStores,
  resetTestStores,
  seedTestUser,
  seedTestProfile,
} from './provisioner-stores';

const { createMachine, startMachine, stopMachine, destroyMachine } = {
  createMachine: async (...args: unknown[]) => {
    if (testStores.failCreateMachine) throw new Error('Fly API error: simulated failure');
    testStores.flyCallLog.push({ method: 'createMachine', args });
    return { id: 'machine-123', name: 'agent-user-1', state: 'created' };
  },
  startMachine: async (machineId: string) => { testStores.flyCallLog.push({ method: 'startMachine', args: [machineId] }); },
  stopMachine: async (machineId: string) => { testStores.flyCallLog.push({ method: 'stopMachine', args: [machineId] }); },
  destroyMachine: async (machineId: string) => { testStores.flyCallLog.push({ method: 'destroyMachine', args: [machineId] }); },
};

vi.mock('drizzle-orm', () => ({
  eq: (col: unknown, val: unknown) => ({ column: col, value: val }),
}));

vi.mock('@dailydish/db', () => {
  function resolveQuery(
    table: unknown,
    whereArg: { column: unknown; value: unknown },
    fields?: Record<string, unknown>
  ) {
    const filterColumn = typeof whereArg.column === 'string' ? whereArg.column : String(whereArg.column ?? '');
    const filterValue = whereArg.value;
    const tableName = (table as Record<string, unknown>)?._table as string;
    const strVal = String(filterValue ?? '');

    if (tableName === 'users') {
      if (filterColumn === 'fly_machine_status' && strVal === 'provisioning_failed') {
        return Object.values(testStores.userStore).filter(u => u.fly_machine_status === 'provisioning_failed');
      }
      const user = testStores.userStore[strVal];
      if (!user) return [];
      if (fields) {
        const partial: Record<string, unknown> = {};
        for (const key of Object.keys(fields)) partial[key] = user[key];
        return [partial];
      }
      return [user];
    }
    if (tableName === 'onboarding_profiles') {
      const profile = testStores.profileStore[strVal];
      return profile ? [profile] : [];
    }
    return [];
  }

  return {
    db: {
      select: (fields?: Record<string, unknown>) => ({
        from: (table: unknown) => ({
          where: (eqResult: { column: unknown; value: unknown }) => {
            const result = resolveQuery(table, eqResult, fields);
            return { limit: () => result, [Symbol.iterator]: () => result[Symbol.iterator]() };
          },
        }),
      }),
      update: () => ({
        set: (values: Record<string, unknown>) => ({
          where: (eqResult: { column: unknown; value: unknown }) => {
            const id = String(eqResult.value ?? '');
            if (id && testStores.userStore[id]) Object.assign(testStores.userStore[id], values);
            return Promise.resolve();
          },
        }),
      }),
    },
    users: { _table: 'users', id: 'id', name: 'name', email: 'email', fly_machine_id: 'fly_machine_id', fly_machine_status: 'fly_machine_status' },
    onboarding_profiles: { _table: 'onboarding_profiles', id: 'id', user_id: 'user_id', location: 'location', dietary_culture: 'dietary_culture', dietary_restrictions: 'dietary_restrictions', household_size: 'household_size', health_goals: 'health_goals', macro_targets: 'macro_targets', measurement_system: 'measurement_system' },
  };
});

vi.mock('@dailydish/shared', () => ({
  PROVISIONING_MAX_RETRIES: 3,
  PROVISIONING_RETRY_INTERVAL_MS: 300000,
}));

vi.mock('../lib/fly', () => ({
  createMachine,
  startMachine,
  stopMachine,
  destroyMachine,
}));

const { computeSeason, provisionAgent, retryFailedProvisionings, deprovisionAgent, generateSystemPrompt } =
  // @ts-ignore — dynamic import after mocks are registered
  await import('../services/agent-provisioner');

describe('computeSeason', () => {
  it('returns Winter for December in northern hemisphere', () => {
    expect(computeSeason('New York, USA', new Date(2025, 11, 15))).toBe('Winter');
  });
  it('returns Summer for June in northern hemisphere', () => {
    expect(computeSeason('London, UK', new Date(2025, 5, 15))).toBe('Summer');
  });
  it('returns Spring for March in northern hemisphere', () => {
    expect(computeSeason('Tokyo, Japan', new Date(2025, 2, 15))).toBe('Spring');
  });
  it('returns Autumn for October in northern hemisphere', () => {
    expect(computeSeason('Berlin, Germany', new Date(2025, 9, 15))).toBe('Autumn');
  });
  it('returns Summer for December in southern hemisphere', () => {
    expect(computeSeason('Sydney, Australia', new Date(2025, 11, 15))).toBe('Summer');
  });
  it('returns Winter for June in southern hemisphere', () => {
    expect(computeSeason('Melbourne, Australia', new Date(2025, 5, 15))).toBe('Winter');
  });
  it('returns Autumn for March in southern hemisphere', () => {
    expect(computeSeason('Cape Town, South Africa', new Date(2025, 2, 15))).toBe('Autumn');
  });
  it('returns Spring for October in southern hemisphere', () => {
    expect(computeSeason('Buenos Aires, Argentina', new Date(2025, 9, 15))).toBe('Spring');
  });
});

describe('generateSystemPrompt', () => {
  beforeEach(resetTestStores);
  it('includes location, season, and dietary culture', async () => {
    seedTestUser('user-1');
    seedTestProfile('user-1', { location: 'Rome, Italy', dietary_culture: 'Mediterranean' });
    const prompt = await generateSystemPrompt('user-1');
    expect(prompt).toContain('Rome, Italy');
    expect(prompt).toContain('Mediterranean');
    expect(prompt).toMatch(/Current Season: (Winter|Spring|Summer|Autumn)/);
  });
  it('includes dietary restrictions and household size', async () => {
    seedTestUser('user-2');
    seedTestProfile('user-2', { dietary_restrictions: ['vegan', 'nut-free'], household_size: 4 });
    const prompt = await generateSystemPrompt('user-2');
    expect(prompt).toContain('vegan, nut-free');
    expect(prompt).toContain('Household Size: 4');
  });
  it('includes measurement system', async () => {
    seedTestUser('user-3');
    seedTestProfile('user-3', { measurement_system: 'imperial' });
    const prompt = await generateSystemPrompt('user-3');
    expect(prompt).toContain('imperial');
  });
});

describe('provisionAgent', () => {
  beforeEach(resetTestStores);
  it('creates machine, updates DB, and starts machine', async () => {
    seedTestUser('user-1');
    seedTestProfile('user-1');
    await provisionAgent('user-1');
    expect(testStores.flyCallLog.some(c => c.method === 'createMachine')).toBe(true);
    expect(testStores.flyCallLog.some(c => c.method === 'startMachine')).toBe(true);
    expect(testStores.userStore['user-1'].fly_machine_id).toBe('machine-123');
    expect(testStores.userStore['user-1'].fly_machine_status).toBe('active');
  });
  it('sets provisioning_failed on Fly API failure', async () => {
    seedTestUser('user-1');
    seedTestProfile('user-1');
    testStores.failCreateMachine = true;
    await provisionAgent('user-1');
    expect(testStores.userStore['user-1'].fly_machine_status).toBe('provisioning_failed');
    expect(testStores.userStore['user-1'].fly_machine_id).toBeNull();
  });
});

describe('retryFailedProvisionings', () => {
  beforeEach(resetTestStores);
  it('retries provisioning for users with provisioning_failed status', async () => {
    seedTestUser('user-fail', { fly_machine_status: 'provisioning_failed' });
    seedTestProfile('user-fail');
    await retryFailedProvisionings();
    expect(testStores.userStore['user-fail'].fly_machine_status).toBe('active');
    expect(testStores.flyCallLog.some(c => c.method === 'createMachine')).toBe(true);
  });
});

describe('deprovisionAgent', () => {
  beforeEach(resetTestStores);
  it('calls stop then destroy and updates DB', async () => {
    seedTestUser('user-1', { fly_machine_id: 'machine-456', fly_machine_status: 'active' });
    await deprovisionAgent('user-1');
    const stopIdx = testStores.flyCallLog.findIndex(c => c.method === 'stopMachine');
    const destroyIdx = testStores.flyCallLog.findIndex(c => c.method === 'destroyMachine');
    expect(stopIdx).toBeGreaterThanOrEqual(0);
    expect(destroyIdx).toBeGreaterThan(stopIdx);
    expect(testStores.flyCallLog[stopIdx].args[0]).toBe('machine-456');
    expect(testStores.flyCallLog[destroyIdx].args[0]).toBe('machine-456');
    expect(testStores.userStore['user-1'].fly_machine_id).toBeNull();
    expect(testStores.userStore['user-1'].fly_machine_status).toBe('destroyed');
  });
  it('skips deprovision when no machine exists', async () => {
    seedTestUser('user-no-machine', { fly_machine_id: null });
    await deprovisionAgent('user-no-machine');
    expect(testStores.flyCallLog.length).toBe(0);
  });
});
