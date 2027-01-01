'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { homeFor, useRole, type SecondStep } from '@/lib/role-context';

/** Second step of signing in: the code from the authenticator app. */
export function TwoFactorForm({ second, onCancel }: { second: SecondStep; onCancel: () => void }) {
  const router = useRouter();
  const { verifyCode } = useRole();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      router.push(homeFor((await verifyCode(code)).role));
    } catch (err: any) {
      setError(err.message);
      setCode('');
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {second.step === 'setup' ? (
        <div className="space-y-4 text-sm text-slate-600 dark:text-slate-300">
          <ol className="list-decimal space-y-1 pl-5">
            <li>Install an authenticator app, such as Google Authenticator.</li>
            <li>Scan this code with the app.</li>
            <li>
              Enter the 6 digits of the entry named <strong className="break-all">{second.entry}</strong>.
            </li>
          </ol>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={second.qrCode} alt="QR code for your authenticator app" className="mx-auto h-48 w-48 rounded-2xl border border-slate-200 bg-white p-2" />
          <p className="text-xs">
            On the same device? Press and hold this key to copy it, then choose &quot;Enter a setup key&quot; in the app:
            <code className="mt-1 block select-all break-all rounded-lg bg-slate-100 p-2 font-mono text-slate-800">{second.secret}</code>
          </p>
          <p className="text-xs">This key stays the same for 15 minutes, even if the page reloads and you sign in again.</p>
        </div>
      ) : (
        <p className="text-sm text-slate-600 dark:text-slate-300">Open your authenticator app and enter the 6-digit code for <strong className="break-all">{second.account}</strong>.</p>
      )}

      {error && (
        <div role="alert" className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-600">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="code" className="font-display text-xs font-semibold text-slate-700 dark:text-slate-300">6-digit code</Label>
        <Input
          id="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          autoFocus
          required
          className="h-12 rounded-full text-center font-mono text-lg tracking-[0.5em]"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
        />
      </div>

      <Button type="submit" disabled={loading || code.length !== 6} className="h-12 w-full rounded-full bg-[#606BDF] text-sm font-semibold text-white hover:bg-[#4F59C3]">
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Verify and sign in'}
      </Button>
      <button type="button" onClick={onCancel} className="block w-full text-center text-xs text-slate-500 hover:text-[#606BDF]">
        Start over
      </button>
    </form>
  );
}
