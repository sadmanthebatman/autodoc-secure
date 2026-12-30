import { NextRequest, NextResponse } from 'next/server';
import { stripe } from '@/lib/stripe';
import { security } from '@/lib/security/server';
import { OrderModel } from '@/models/order.model';

export const dynamic = 'force-dynamic';

/** Called by Stripe. Not made with route(), because the signature covers the exact text of the request. */
export async function POST(req: NextRequest) {
  const client = stripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!client || !secret) return NextResponse.json({ error: 'Stripe is not set up' }, { status: 503 });
  let event;
  try {
    event = client.webhooks.constructEvent(await req.text(), req.headers.get('stripe-signature') ?? '', secret);
  } catch {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
  }
  if (event.type === 'checkout.session.completed') {
    await security();
    await OrderModel.fulfill(event.data.object.id, String(event.data.object.payment_intent ?? ''));
  }
  return NextResponse.json({ received: true });
}
