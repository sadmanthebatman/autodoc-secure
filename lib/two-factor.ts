import 'server-only';
import QRCode from 'qrcode';
import { sql } from './db';
import { clearAttempts, countAttempt, type Context } from './auth';
import { HttpError, forbidden } from './errors';
import { generateTotpSecret, hashPassword, totpUri, verifyPassword, verifyTotp } from './security';
import { security } from './security/server';
import { UserModel, publicUser, type Account } from '@/models/user.model';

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
  if (user.totpEnabled) return { step: 'code' as const };

  const secret = generateTotpSecret();
  await UserModel.setTotpSecret(user.id, secret);
  const qrCode = await QRCode.toDataURL(totpUri(secret, user.email), { margin: 1, width: 220 });
  return { step: 'setup' as const, secret, qrCode };
}

/** Step 2. Only now does the user get a full session, with a new token. */
export async function finishSecondStep(code: string, { sessionToken, userAgent, setSession }: Context) {
  const { sessions } = await security();
  const pending = await sessions.verify(sessionToken, 'pending_2fa', userAgent);
  const user = pending && (await UserModel.findById(pending.userId));
  if (!user) throw new HttpError(401, 'Your sign-in expired. Please enter your password again.');

  await countAttempt(`code:${user.id}`);
  const secret = await UserModel.totpSecret(user.id);
  const step = secret ? verifyTotp(secret, code, { lastStep: user.totpLastStep }) : null;
  if (step === null || !(await UserModel.useTotpStep(user.id, step))) {
    throw new HttpError(401, 'Wrong or already used code. Wait for the next one and try again.');
  }
  await clearAttempts(`code:${user.id}`);

  const account = user.totpEnabled ? user : await UserModel.setAccount(user.id, { totp_enabled: true });
  const token = await sessions.upgrade(sessionToken, userAgent);
  if (!token || !account) throw new HttpError(401, 'Your sign-in expired. Please enter your password again.');
  setSession(token);
  return publicUser(account);
}
