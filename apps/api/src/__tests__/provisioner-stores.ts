// Shared test utilities for provisioner tests
// This module is imported by both the mock factory and test code,
// ensuring they share the SAME store instances regardless of vitest hoisting.

export const testStores = {
  flyCallLog: [] as { method: string; args: unknown }[],
  failCreateMachine: false,
  userStore: {} as Record<string, Record<string, unknown>>,
  profileStore: {} as Record<string, Record<string, unknown>>,
};

export function resetTestStores() {
  testStores.flyCallLog.length = 0;
  testStores.failCreateMachine = false;
  for (const k of Object.keys(testStores.userStore)) delete testStores.userStore[k];
  for (const k of Object.keys(testStores.profileStore)) delete testStores.profileStore[k];
}

export function seedTestUser(id: string, overrides: Partial<Record<string, unknown>> = {}) {
  testStores.userStore[id] = {
    id, name: 'Test User', fly_machine_id: null, fly_machine_status: 'none',
    ...overrides,
  };
}

export function seedTestProfile(userId: string, overrides: Partial<Record<string, unknown>> = {}) {
  testStores.profileStore[userId] = {
    user_id: userId, location: 'New York, USA', dietary_culture: 'Mediterranean',
    dietary_restrictions: ['gluten-free'], household_size: 2, health_goals: 'weight-loss',
    macro_targets: { protein: 150, carbs: 200, fat: 60 }, measurement_system: 'imperial',
    ...overrides,
  };
}
