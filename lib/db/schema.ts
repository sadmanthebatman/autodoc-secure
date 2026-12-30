// Every "sealed" column holds the record's content as one encrypted, HMAC-protected value.
// Only ids, statuses and timestamps stay readable, because the database has to search by them.
export const SCHEMA = [
  // Security
  `CREATE TABLE IF NOT EXISTS crypto_keys (
    kid text PRIMARY KEY, purpose text NOT NULL,
    algorithm text NOT NULL CHECK (algorithm IN ('RSA', 'ECC', 'HMAC')),
    public_key text, wrapped_secret text NOT NULL, record_mac text NOT NULL,
    status text NOT NULL CHECK (status IN ('active', 'retired')),
    created_at timestamptz NOT NULL DEFAULT now(), retired_at timestamptz)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS one_active_key_per_purpose ON crypto_keys (purpose) WHERE status = 'active'`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash text PRIMARY KEY, user_id text NOT NULL,
    stage text NOT NULL CHECK (stage IN ('pending_2fa', 'full')),
    agent_hash text NOT NULL, last_seen bigint NOT NULL, expires_at bigint NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS sessions_by_user ON sessions (user_id)`,

  // Users: each personal field is encrypted separately with ECC
  `CREATE TABLE IF NOT EXISTS users (
    id text PRIMARY KEY, email_index text UNIQUE NOT NULL,
    name text NOT NULL, email text NOT NULL, phone text, location text, avatar_url text, suspension_reason text,
    password_hash text NOT NULL, totp_secret text, totp_enabled boolean NOT NULL DEFAULT false,
    totp_last_step bigint NOT NULL DEFAULT 0,
    role text NOT NULL CHECK (role IN ('customer', 'mechanic', 'garage', 'admin')),
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
    account_mac text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`,

  // Marketplace records
  `CREATE TABLE IF NOT EXISTS garages (
    id text PRIMARY KEY, owner_id text UNIQUE NOT NULL, sealed text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS mechanics (
    id text PRIMARY KEY, user_id text UNIQUE NOT NULL, garage_id text, application_status text NOT NULL,
    sealed text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS verifications (
    id text PRIMARY KEY, status text NOT NULL, sealed text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS vehicles (
    id text PRIMARY KEY, owner_id text NOT NULL, sealed text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS vehicle_documents (
    id text PRIMARY KEY, vehicle_id text NOT NULL, sealed text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS service_requests (
    id text PRIMARY KEY, owner_id text NOT NULL, vehicle_id text NOT NULL, status text NOT NULL, accepted_quote_id text,
    sealed text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS quotes (
    id text PRIMARY KEY, request_id text NOT NULL, garage_id text NOT NULL,
    sealed text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS service_bookings (
    id text PRIMARY KEY, request_id text UNIQUE NOT NULL, vehicle_id text NOT NULL, customer_id text NOT NULL,
    garage_id text NOT NULL, mechanic_id text, status text NOT NULL,
    sealed text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS booking_messages (
    id text PRIMARY KEY, booking_id text NOT NULL, sender_id text NOT NULL,
    sealed text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS invoices (
    id text PRIMARY KEY, booking_id text UNIQUE NOT NULL, sealed text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS reviews (
    id text PRIMARY KEY, booking_id text UNIQUE NOT NULL, garage_id text NOT NULL,
    sealed text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS photos (
    id text PRIMARY KEY, scope text NOT NULL, mime text NOT NULL, sealed text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`,

  // Spare parts shop: a public catalogue, plus orders that hold only ids, quantities and prices
  `CREATE TABLE IF NOT EXISTS products (
    id text PRIMARY KEY, name text NOT NULL, description text NOT NULL, price_cents integer NOT NULL, category text NOT NULL,
    image text, stock_quantity integer DEFAULT 0, is_active boolean DEFAULT true, created_at timestamptz DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS cart_items (
    id text PRIMARY KEY, user_id text NOT NULL, product_id text NOT NULL, quantity integer DEFAULT 1,
    created_at timestamptz DEFAULT now(), UNIQUE (user_id, product_id))`,
  `CREATE TABLE IF NOT EXISTS orders (
    id text PRIMARY KEY, user_id text NOT NULL, status text DEFAULT 'PENDING', total_cents integer NOT NULL,
    stripe_checkout_session_id text UNIQUE, stripe_payment_intent_id text,
    created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS order_items (
    id text PRIMARY KEY, order_id text NOT NULL, product_id text NOT NULL, quantity integer NOT NULL, price_cents_at_purchase integer NOT NULL)`,

  // Created last: when this table exists, the whole schema does
  `CREATE TABLE IF NOT EXISTS login_attempts (
    name text PRIMARY KEY, failures integer NOT NULL, locked_until bigint NOT NULL)`,
];
