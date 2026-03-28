import { describe, it, expect, vi, beforeEach } from 'vitest';

// Set env var before any module loads to prevent real Resend from throwing
process.env.RESEND_API_KEY = 'test_api_key_12345';

const mockSend = vi.hoisted(() =>
  vi.fn().mockResolvedValue({ data: { id: 'email_123' } }),
);
const mockBatchSend = vi.hoisted(() =>
  vi.fn().mockResolvedValue({ data: [{ id: 'batch_1' }] }),
);

vi.mock('resend', () => {
  const MockResend = function MockResend() {
    return {
      emails: { send: mockSend },
      batch: { send: mockBatchSend },
    };
  };
  return { Resend: MockResend };
});

import {
  sendWelcomeEmail,
  sendGroceryListEmail,
  sendMealPlanEmail,
  sendDeletionConfirmationEmail,
  sendDeletionReminderEmail,
  sendDeletionFinalWarningEmail,
  sendProvisioningFailedEmail,
  sendBatchEmails,
} from '../services/email';

describe('email service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('sendWelcomeEmail', () => {
    it('sends with correct subject, from, and to', async () => {
      await sendWelcomeEmail('user@example.com', 'Alice');

      expect(mockSend).toHaveBeenCalledOnce();
      const args = mockSend.mock.calls[0][0];
      expect(args.to).toBe('user@example.com');
      expect(args.subject).toBe(
        'Welcome to DailyDish! Your AI Chef is Ready 🍳',
      );
      expect(args.from).toContain('chef@dailydish.com');
      expect(args.html).toContain('Alice');
    });
  });

  describe('sendGroceryListEmail', () => {
    it('sends with correct subject and grocery list content', async () => {
      const groceryList = '🥕 Carrots\n🥦 Broccoli\n🍗 Chicken';
      await sendGroceryListEmail('user@example.com', 'Bob', groceryList);

      expect(mockSend).toHaveBeenCalledOnce();
      const args = mockSend.mock.calls[0][0];
      expect(args.to).toBe('user@example.com');
      expect(args.subject).toBe(
        'Your Personalized Grocery List is Ready 🛒',
      );
      expect(args.from).toContain('chef@dailydish.com');
      expect(args.html).toContain('Carrots');
      expect(args.html).toContain('Bob');
    });
  });

  describe('sendMealPlanEmail', () => {
    it('sends with correct subject and meal plan content', async () => {
      const mealPlan =
        'Breakfast: Oatmeal (10 min)\nLunch: Salad (15 min)\nDinner: Pasta (30 min)';
      await sendMealPlanEmail('user@example.com', 'Carol', mealPlan);

      expect(mockSend).toHaveBeenCalledOnce();
      const args = mockSend.mock.calls[0][0];
      expect(args.to).toBe('user@example.com');
      expect(args.subject).toBe("Today's Meal Plan 🍽️");
      expect(args.from).toContain('chef@dailydish.com');
      expect(args.html).toContain('Oatmeal');
      expect(args.html).toContain('Carol');
    });
  });

  describe('sendDeletionConfirmationEmail', () => {
    it('sends with correct subject and deletion date', async () => {
      await sendDeletionConfirmationEmail(
        'user@example.com',
        'Dan',
        'January 15, 2026',
      );

      expect(mockSend).toHaveBeenCalledOnce();
      const args = mockSend.mock.calls[0][0];
      expect(args.to).toBe('user@example.com');
      expect(args.subject).toBe('Account Deletion Requested — DailyDish');
      expect(args.from).toContain('chef@dailydish.com');
      expect(args.html).toContain('January 15, 2026');
      expect(args.html).toContain('Dan');
    });
  });

  describe('sendDeletionReminderEmail', () => {
    it('sends with correct subject including days remaining', async () => {
      await sendDeletionReminderEmail('user@example.com', 'Eve', 7);

      expect(mockSend).toHaveBeenCalledOnce();
      const args = mockSend.mock.calls[0][0];
      expect(args.to).toBe('user@example.com');
      expect(args.subject).toBe(
        'Your DailyDish account will be deleted in 7 days',
      );
      expect(args.from).toContain('chef@dailydish.com');
      expect(args.html).toContain('Eve');
      expect(args.html).toContain('7');
    });
  });

  describe('sendDeletionFinalWarningEmail', () => {
    it('sends with correct subject', async () => {
      await sendDeletionFinalWarningEmail('user@example.com', 'Frank');

      expect(mockSend).toHaveBeenCalledOnce();
      const args = mockSend.mock.calls[0][0];
      expect(args.to).toBe('user@example.com');
      expect(args.subject).toBe(
        'Final Warning: Your DailyDish account will be deleted tomorrow',
      );
      expect(args.from).toContain('chef@dailydish.com');
      expect(args.html).toContain('Frank');
    });
  });

  describe('sendProvisioningFailedEmail', () => {
    it('sends with correct subject', async () => {
      await sendProvisioningFailedEmail('user@example.com', 'Grace');

      expect(mockSend).toHaveBeenCalledOnce();
      const args = mockSend.mock.calls[0][0];
      expect(args.to).toBe('user@example.com');
      expect(args.subject).toBe(
        "We're setting up your AI Chef — slight delay",
      );
      expect(args.from).toContain('chef@dailydish.com');
      expect(args.html).toContain('Grace');
    });
  });

  describe('sendBatchEmails', () => {
    it('sends a batch of emails using batch API', async () => {
      const emails = [
        {
          to: 'a@example.com',
          subject: 'Test 1',
          html: '<p>Hello A</p>',
        },
        {
          to: 'b@example.com',
          subject: 'Test 2',
          html: '<p>Hello B</p>',
        },
      ];

      await sendBatchEmails(emails);

      expect(mockBatchSend).toHaveBeenCalledOnce();
      const batchArgs = mockBatchSend.mock.calls[0][0];
      expect(batchArgs).toHaveLength(2);
      expect(batchArgs[0].from).toContain('chef@dailydish.com');
      expect(batchArgs[0].to).toBe('a@example.com');
      expect(batchArgs[1].to).toBe('b@example.com');
    });

    it('splits arrays larger than 100 into multiple batch calls', async () => {
      const emails = Array.from({ length: 250 }, (_, i) => ({
        to: `user${i}@example.com`,
        subject: `Email ${i}`,
        html: `<p>Hello ${i}</p>`,
      }));

      await sendBatchEmails(emails);

      expect(mockBatchSend).toHaveBeenCalledTimes(3);
      expect(mockBatchSend.mock.calls[0][0]).toHaveLength(100);
      expect(mockBatchSend.mock.calls[1][0]).toHaveLength(100);
      expect(mockBatchSend.mock.calls[2][0]).toHaveLength(50);
    });

    it('each batch email includes correct from address', async () => {
      const emails = [
        {
          to: 'test@example.com',
          subject: 'Check from',
          html: '<p>test</p>',
        },
      ];

      await sendBatchEmails(emails);

      const batchArgs = mockBatchSend.mock.calls[0][0];
      for (const email of batchArgs) {
        expect(email.from).toContain('chef@dailydish.com');
      }
    });
  });

  describe('all email subjects match expected strings', () => {
    const expectedSubjects = [
      {
        fn: () => sendWelcomeEmail('a@b.com', 'X'),
        subject: 'Welcome to DailyDish! Your AI Chef is Ready 🍳',
      },
      {
        fn: () => sendGroceryListEmail('a@b.com', 'X', 'list'),
        subject: 'Your Personalized Grocery List is Ready 🛒',
      },
      {
        fn: () => sendMealPlanEmail('a@b.com', 'X', 'plan'),
        subject: "Today's Meal Plan 🍽️",
      },
      {
        fn: () =>
          sendDeletionConfirmationEmail('a@b.com', 'X', '2026-01-01'),
        subject: 'Account Deletion Requested — DailyDish',
      },
      {
        fn: () => sendDeletionReminderEmail('a@b.com', 'X', 5),
        subject: 'Your DailyDish account will be deleted in 5 days',
      },
      {
        fn: () => sendDeletionFinalWarningEmail('a@b.com', 'X'),
        subject:
          'Final Warning: Your DailyDish account will be deleted tomorrow',
      },
      {
        fn: () => sendProvisioningFailedEmail('a@b.com', 'X'),
        subject: "We're setting up your AI Chef — slight delay",
      },
    ];

    it.each(expectedSubjects)(
      'sends "$subject"',
      async ({ fn, subject }) => {
        mockSend.mockClear();
        await fn();
        expect(mockSend.mock.calls[0][0].subject).toBe(subject);
      },
    );
  });
});
