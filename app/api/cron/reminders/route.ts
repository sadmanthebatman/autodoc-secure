import { route } from '@/lib/auth';
import { HttpError } from '@/lib/errors';
import { hmacSha256 } from '@/lib/security/crypto/hmac';
import { equalBytes } from '@/lib/security/crypto/bytes';
import { VehicleModel } from '@/models/vehicle.model';

export const dynamic = 'force-dynamic';

/** Called daily by Vercel, which sends CRON_SECRET. The answer holds counts only, no personal data. */
export const GET = route('public', async ({ req }) => {
  const secret = process.env.CRON_SECRET;
  const given = req.headers.get('authorization') ?? '';
  if (!secret || !equalBytes(hmacSha256('cron', given), hmacSha256('cron', `Bearer ${secret}`))) throw new HttpError(401, 'Not allowed');
  const reminders = (await VehicleModel.find()).flatMap((vehicle) => vehicle.reminders);
  return { checkedAt: new Date().toISOString(), reminders: reminders.length, urgent: reminders.filter((r) => r.severity === 'urgent').length };
});
