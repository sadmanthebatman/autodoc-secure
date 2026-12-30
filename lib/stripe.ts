import 'server-only';
import Stripe from 'stripe';

/** Null when no Stripe key is set. The shop then simulates payments, for development and demos. */
export const stripe = () => (process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null);

export const SIMULATED = 'simulated_';
