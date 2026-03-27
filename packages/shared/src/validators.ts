import { z } from 'zod';
import { DIETARY_CULTURES, HEALTH_GOALS, MEASUREMENT_SYSTEMS } from './constants';

export const onboardingSchema = z.object({
  location: z.string().min(1, 'Location is required'),
  dietaryCulture: z.enum(DIETARY_CULTURES),
  dietaryRestrictions: z.array(z.string()).optional().default([]),
  householdSize: z.number().int().min(1, 'Household size must be at least 1'),
  healthGoals: z.enum(HEALTH_GOALS).optional(),
  macroTargets: z.record(z.unknown()).optional(),
  measurementSystem: z.enum(MEASUREMENT_SYSTEMS).default('metric'),
});

export type OnboardingInput = z.infer<typeof onboardingSchema>;

export const chatMessageSchema = z.object({
  content: z.string().min(1, 'Message cannot be empty').max(10_000, 'Message too long'),
});

export type ChatMessageInput = z.infer<typeof chatMessageSchema>;

export const inventoryUpdateSchema = z.object({
  items: z
    .array(
      z.object({
        name: z.string().min(1, 'Item name is required'),
        quantity: z.string().max(100).optional(),
        unit: z.string().min(1, 'Unit is required'),
      })
    )
    .min(1, 'At least one item is required'),
});

export type InventoryUpdateInput = z.infer<typeof inventoryUpdateSchema>;
