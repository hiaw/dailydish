export interface UserProfile {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
  emailVerified: boolean;
  createdAt: Date;
  updatedAt: Date;
  deletionStatus: 'active' | 'pending_deletion' | 'deleting' | 'deleted';
  deletionRequestedAt: Date | null;
  flyMachineId: string | null;
  flyMachineStatus: 'none' | 'provisioning' | 'active' | 'provisioning_failed' | 'destroyed' | null;
  onboardingCompleted: boolean;
}

export interface OnboardingProfile {
  id: string;
  userId: string;
  location: string;
  dietaryCulture: string;
  dietaryRestrictions: string[] | null;
  householdSize: number;
  healthGoals: string | null;
  macroTargets: Record<string, unknown> | null;
  measurementSystem: string;
  createdAt: Date | null;
}

export interface ChatMessage {
  id: string;
  userId: string;
  content: string;
  role: 'user' | 'assistant';
  createdAt: Date;
}

export type AgentStatus = 'provisioning' | 'running' | 'stopped' | 'error' | 'none';

export interface PaymentRecord {
  id: string;
  userId: string;
  lemonSqueezySubscriptionId: string | null;
  lemonSqueezyCustomerId: string | null;
  status: string;
  plan: string;
  currentPeriodEnd: Date | null;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export type DeletionStatus = 'active' | 'pending_deletion' | 'deleting' | 'deleted';
