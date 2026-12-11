import crypto from 'node:crypto';
import Stripe from 'stripe';
import { getServerEnv } from './env.ts';
import { testWebhookSchema } from './schemas.ts';

export interface TestCheckoutSessionResult {
  mode: 'stripe_test_api' | 'simulated_test_mode';
  sessionId: string;
  checkoutUrl: string | null;
  testModeNotice: string;
}

function getStripeClient(): Stripe | null {
  const secretKey = getServerEnv().STRIPE_SECRET_KEY;
  if (!secretKey) return null;
  return new Stripe(secretKey);
}

export async function createTestCheckoutSession(params: {
  orderId: string;
  email: string;
  origin: string;
  shippingCents: number;
  items: Array<{
    productName: string;
    colorwayName: string;
    unitPriceCents: number;
    quantity: number;
  }>;
}): Promise<TestCheckoutSessionResult> {
  const stripe = getStripeClient();
  const testModeNotice = 'Test mode, no real payments';

  if (stripe) {
    const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = params.items.map(
      (item) => ({
        price_data: {
          currency: 'usd',
          product_data: {
            name: `${item.productName} (${item.colorwayName})`,
          },
          unit_amount: item.unitPriceCents,
        },
        quantity: item.quantity,
      })
    );

    if (params.shippingCents > 0) {
      lineItems.push({
        price_data: {
          currency: 'usd',
          product_data: { name: 'Standard Shipping' },
          unit_amount: params.shippingCents,
        },
        quantity: 1,
      });
    }

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      customer_email: params.email,
      line_items: lineItems,
      metadata: { orderId: params.orderId },
      success_url: `${params.origin}/?checkout=success&orderId=${encodeURIComponent(params.orderId)}`,
      cancel_url: `${params.origin}/?checkout=cancelled&orderId=${encodeURIComponent(params.orderId)}`,
    });

    return {
      mode: 'stripe_test_api',
      sessionId: session.id,
      checkoutUrl: session.url,
      testModeNotice,
    };
  }

  return {
    mode: 'simulated_test_mode',
    sessionId: `cs_test_orbia_${crypto.randomBytes(8).toString('hex')}`,
    checkoutUrl: null,
    testModeNotice,
  };
}

export function verifyStripeWebhookPayload(params: {
  rawBody: Buffer | string;
  signatureHeader: string | undefined;
  parsedBody: unknown;
}): {
  verified: boolean;
  mode: 'stripe_signature' | 'test_mode_webhook';
  eventId: string;
  eventType: string;
  orderId: string;
  paymentIntentId: string;
} {
  const webhookSecret = getServerEnv().STRIPE_WEBHOOK_SECRET;

  if (webhookSecret && params.signatureHeader) {
    const event = Stripe.webhooks.constructEvent(
      params.rawBody,
      params.signatureHeader,
      webhookSecret
    );
    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as Stripe.Checkout.Session;
      const orderId = session.metadata?.orderId;
      if (!orderId) {
        throw new Error('Stripe webhook session missing metadata.orderId');
      }
      return {
        verified: true,
        mode: 'stripe_signature',
        eventId: event.id,
        eventType: event.type,
        orderId,
        paymentIntentId:
          typeof session.payment_intent === 'string'
            ? session.payment_intent
            : `pi_test_${crypto.randomBytes(6).toString('hex')}`,
      };
    }
    throw new Error(`Unhandled Stripe event type: ${event.type}`);
  }

  const parsed = testWebhookSchema.safeParse(params.parsedBody);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || 'Invalid test webhook payload.');
  }

  // Deterministic eventId fallback when omitted in test mode so repeated identical payloads are idempotent
  const eventId =
    parsed.data.eventId ??
    `evt_test_${parsed.data.type}_${parsed.data.orderId}`;

  return {
    verified: true,
    mode: 'test_mode_webhook',
    eventId,
    eventType: parsed.data.type,
    orderId: parsed.data.orderId,
    paymentIntentId: `pi_test_${crypto.randomBytes(6).toString('hex')}`,
  };
}
