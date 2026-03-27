import { describe, expect, it } from 'bun:test';
import { onboardingSchema, chatMessageSchema, inventoryUpdateSchema } from '../validators';

describe('onboardingSchema', () => {
  it('accepts valid input', () => {
    const result = onboardingSchema.safeParse({
      location: 'New York, NY',
      dietaryCulture: 'Mediterranean',
      dietaryRestrictions: ['gluten-free'],
      householdSize: 3,
      healthGoals: 'weight-loss',
      measurementSystem: 'imperial',
    });
    expect(result.success).toBe(true);
  });

  it('rejects invalid dietary culture', () => {
    const result = onboardingSchema.safeParse({
      location: 'New York, NY',
      dietaryCulture: 'martian',
      householdSize: 2,
    });
    expect(result.success).toBe(false);
  });

  it('rejects negative household size', () => {
    const result = onboardingSchema.safeParse({
      location: 'New York, NY',
      dietaryCulture: 'Mediterranean',
      householdSize: -1,
    });
    expect(result.success).toBe(false);
  });
});

describe('chatMessageSchema', () => {
  it('rejects empty string', () => {
    const result = chatMessageSchema.safeParse({ content: '' });
    expect(result.success).toBe(false);
  });

  it('accepts 10,000 character string', () => {
    const result = chatMessageSchema.safeParse({ content: 'a'.repeat(10_000) });
    expect(result.success).toBe(true);
  });

  it('rejects 10,001 character string', () => {
    const result = chatMessageSchema.safeParse({ content: 'a'.repeat(10_001) });
    expect(result.success).toBe(false);
  });
});

describe('inventoryUpdateSchema', () => {
  it('rejects empty items array', () => {
    const result = inventoryUpdateSchema.safeParse({ items: [] });
    expect(result.success).toBe(false);
  });

  it('accepts valid items', () => {
    const result = inventoryUpdateSchema.safeParse({
      items: [
        { name: 'Chicken breast', quantity: '2', unit: 'lbs' },
        { name: 'Rice', quantity: '1', unit: 'kg' },
      ],
    });
    expect(result.success).toBe(true);
  });
});
