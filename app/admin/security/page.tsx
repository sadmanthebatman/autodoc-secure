'use client';

import { useEffect, useState } from 'react';
import { KeyRound, Loader2, RefreshCw } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';

type Purpose = 'profile' | 'content' | 'mac';
interface Overview {
  publicKeys: { kid: string; publicKey: string }[];
  history: { kid: string; purpose: Purpose | 'index'; algorithm: string; status: 'active' | 'retired'; createdAt: string }[];
  reencrypted?: number;
}

const KEYS: { purpose: Purpose; title: string; use: string }[] = [
  { purpose: 'profile', title: 'ECC (P-256)', use: 'Names, emails, phones, garages, two-step login secrets' },
  { purpose: 'content', title: 'RSA-2048', use: 'Repair requests, vehicles, quotes, bookings, messages, photos' },
  { purpose: 'mac', title: 'HMAC-SHA256', use: 'Detects changes made outside the application' },
];

export default function EncryptionKeysPage() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [rotating, setRotating] = useState<Purpose | 'rest' | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => { api<Overview>('/api/admin/keys').then(setOverview).catch((err) => setMessage(err.message)); }, []);

  const rotate = async (purpose?: Purpose) => {
    setRotating(purpose ?? 'rest');
    setMessage('');
    try {
      const result = await api<Overview>('/api/admin/keys', 'POST', { purpose });
      setOverview(result);
      setMessage(`${purpose ? 'New key created. ' : ''}${result.reencrypted} stored values were encrypted again.`);
    } catch (err: any) {
      setMessage(err.message);
    }
    setRotating(null);
  };

  return (
    <div className="space-y-8">
      <PageHeader title="Encryption Keys" description="Private keys never leave the server and are stored encrypted. Rotating a key moves all data to a new one." />
      {message && <p role="status" className="rounded-2xl border border-slate-200 bg-white p-4 text-sm">{message}</p>}
      <div className="grid gap-4 lg:grid-cols-3">
        {KEYS.map(({ purpose, title, use }) => {
          const keys = overview?.history.filter((key) => key.purpose === purpose) ?? [];
          const active = keys.find((key) => key.status === 'active');
          const publicKey = overview?.publicKeys.find((key) => key.kid === active?.kid)?.publicKey;
          return (
            <section key={purpose} className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 text-sm">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold"><KeyRound className="h-4 w-4 text-[#606BDF]" />{title}</h2>
              <p className="text-slate-500">{use}</p>
              {active && (
                <dl className="space-y-2 text-xs">
                  <div><dt className="text-slate-500">Active key</dt><dd className="font-mono">{active.kid}</dd></div>
                  <div><dt className="text-slate-500">Created</dt><dd>{new Date(active.createdAt).toLocaleString()}</dd></div>
                  {publicKey && <div><dt className="text-slate-500">Public key</dt><dd className="max-h-20 overflow-y-auto break-all font-mono">{publicKey}</dd></div>}
                  <div><dt className="text-slate-500">Retired keys</dt><dd>{keys.length - 1}</dd></div>
                </dl>
              )}
              <Button onClick={() => rotate(purpose)} disabled={!overview || !!rotating} className="mt-auto rounded-full bg-[#606BDF] text-white hover:bg-[#4F59C3]">
                {rotating === purpose ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                Rotate key
              </Button>
            </section>
          );
        })}
      </div>
      <Button variant="outline" onClick={() => rotate()} disabled={!overview || !!rotating} className="rounded-full">
        {rotating === 'rest' ? 'Working...' : 'Finish an interrupted rotation'}
      </Button>
    </div>
  );
}
