import 'server-only';
import QRCode from 'qrcode';
import { sql } from './db';
import { clearAttempts, countAttempt, type Context } from './auth';
import { HttpError, forbidden } from './errors';
import { clockDifference, generateTotpSecret, hashPassword, totpUri, verifyPassword, verifyTotp } from './security';
import { sha256 } from './security/crypto/hash';
import { security } from './security/server';
import { UserModel, publicUser, type Account } from '@/models/user.model';

const SETUP_MS = 15 * 60_000;

/** A short name for a key, so that old and new entries in the authenticator app can be told apart. */
const keyTag = (secret: string) => sha256(secret).toString('hex').slice(0, 4).toUpperCase();

// Checked when the email is unknown, so the answer takes equally long and reveals nothing.
let decoyHash: string | undefined;

export async function checkPassword(email: string, password: string): Promise<Account> {
  const { cipher } = await security();
  const attempt = `password:${cipher.emailIndex(email)}`;
  await countAttempt(attempt);
  const user = await UserModel.findByEmail(email);
  decoyHash ??= hashPassword('decoy');
  if (!verifyPassword(password, user?.passwordHash ?? decoyHash) || !user) throw new HttpError(401, 'Wrong email or password');
  await clearAttempts(attempt);
  if (user.status !== 'active') throw forbidden(`Account suspended: ${user.suspensionReason ?? 'policy violation'}`);
  return user;
}

/**
 * Step 1 is done. The session created here can only be used to enter the one-time code.
 * Users without an authenticator app get the QR code to set one up.
 */
export async function beginSecondStep(user: Account, { userAgent, setSession }: Context) {
  const { sessions } = await security();
  await sql`DELETE FROM sessions WHERE expires_at <= ${Date.now()}`;
  setSession(await sessions.create(user.id, 'pending_2fa', userAgent));
  if (user.totpEnabled) return { step: 'code' as const, account: user.email };

  // Reloading the page or signing in again shows the same key for 15 minutes.
  // A new key each time would silently break the entry that was just added to the app.
  const pending = await UserModel.totpSecret(user.id);
  const keep = pending.secret && Date.now() - pending.createdAt < SETUP_MS;
  const secret = keep ? pending.secret : generateTotpSecret();
  if (!keep) await UserModel.setTotpSecret(user.id, secret);

  const entry = `${user.email} ${keyTag(secret)}`;
  const qrCode = await QRCode.toDataURL(totpUri(secret, entry), { margin: 1, width: 220 });
  return { step: 'setup' as const, account: user.email, entry, secret, qrCode };
}

/** Says what is wrong with a code, without helping somebody who is guessing. */
function explain(user: Account, secret: string, code: string): string {
  if (secret && verifyTotp(secret, code) !== null) return 'This code was already used. Wait until the app shows a new one.';
  if (user.totpEnabled) {
    return `Wrong code. Use the entry for ${user.email} in your authenticator app, and check that your phone sets its time automatically.`;
  }
  const minutes = secret ? clockDifference(secret, code) : null;
  if (minutes !== null) {
    const amount = Math.abs(minutes) >= 60 ? `${Math.round(Math.abs(minutes) / 60)} hour(s)` : `${Math.ceil(Math.abs(minutes))} minute(s)`;
    return `Your phone's clock is about ${amount} ${minutes > 0 ? 'ahead' : 'behind'}. Turn on automatic date and time, then enter a new code.`;
  }
  return `Wrong code. Use the newest AutoDoc entry, the one ending in ${keyTag(secret)}. Older entries no longer work, so you can delete them.`;
}

/** Step 2. Only now does the user get a full session, with a new token. */
export async function finishSecondStep(code: string, { sessionToken, userAgent, setSession }: Context) {
  const { sessions } = await security();
  const pending = await sessions.verify(sessionToken, 'pending_2fa', userAgent);
  const user = pending && (await UserModel.findById(pending.userId));
  if (!user) throw new HttpError(401, 'Your sign-in expired. Please enter your password again.');

  await countAttempt(`code:${user.id}`);
  const { secret } = await UserModel.totpSecret(user.id);
  const step = secret ? verifyTotp(secret, code, { lastStep: user.totpLastStep }) : null;
  if (step === null || !(await UserModel.useTotpStep(user.id, step))) {
    throw new HttpError(401, explain(user, secret, code));
  }
  await clearAttempts(`code:${user.id}`);

  const account = user.totpEnabled ? user : await UserModel.setAccount(user.id, { totp_enabled: true });
  const token = await sessions.upgrade(sessionToken, userAgent);
  if (!token || !account) throw new HttpError(401, 'Your sign-in expired. Please enter your password again.');
  setSession(token);
  return publicUser(account);
}
