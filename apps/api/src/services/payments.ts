import {
  lemonSqueezySetup,
  createCheckout,
  cancelSubscription,
} from '@lemonsqueezy/lemonsqueezy.js';
import crypto from 'node:crypto';

lemonSqueezySetup({
  apiKey: process.env.LEMON_SQUEEZY_API_KEY!,
  onError: (error) => console.error('[LemonSqueezy] SDK error:', error),
});

export async function createCheckoutUrl(
  userId: string,
  email: string,
): Promise<string> {
  const storeId = process.env.LEMON_SQUEEZY_STORE_ID!;
  const variantId = process.env.LEMON_SQUEEZY_VARIANT_ID!;

  const { data, error } = await createCheckout(storeId, variantId, {
    checkoutData: {
      email,
      custom: {
        user_id: userId,
      },
    },
    productOptions: {
      redirectUrl: 'https://app.dailydish.com/onboarding',
    },
  });

  if (error) {
    throw new Error(`Failed to create checkout: ${error.message}`);
  }

  const url = data?.data.attributes.url;
  if (!url) {
    throw new Error('Checkout URL not returned from Lemon Squeezy');
  }

  return url;
}

/**
 * Verify Lemon Squeezy webhook signature using HMAC SHA-256
 * with timing-safe comparison to prevent timing attacks.
 */
export function verifyWebhookSignature(
  rawBody: string,
  signature: string,
  secret: string,
): boolean {
  if (!rawBody || !signature || !secret) {
    return false;
  }

  try {
    const hmac = crypto.createHmac('sha256', secret);
    const digest = hmac.update(rawBody).digest('hex');

    const signatureBuffer = Buffer.from(signature, 'hex');
    const digestBuffer = Buffer.from(digest, 'hex');

    if (signatureBuffer.length !== digestBuffer.length) {
      return false;
    }

    return crypto.timingSafeEqual(signatureBuffer, digestBuffer);
  } catch {
    return false;
  }
}

export async function cancelLemonSubscription(
  subscriptionId: string,
): Promise<void> {
  const { error } = await cancelSubscription(subscriptionId);
  if (error) {
    throw new Error(
      `Failed to cancel subscription ${subscriptionId}: ${error.message}`,
    );
  }
}
