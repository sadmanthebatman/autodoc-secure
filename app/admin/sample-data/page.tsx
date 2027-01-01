'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';

interface Loaded {
  password: string;
  accounts: { name: string; email: string; role: string }[];
  vehicles: number;
  requests: number;
  bookings: number;
  products: number;
}

const URL = '/api/admin/sample-data';
const cardStyle = 'rounded-2xl border border-slate-200 bg-white p-5 text-sm';

export default function SampleDataPage() {
  const [users, setUsers] = useState<number | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const refresh = () => api<{ users: number }>(URL).then((result) => setUsers(result.users));
  useEffect(() => { refresh().catch((err) => setMessage(err.message)); }, []);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch (err: any) {
      setMessage(err.message);
    }
    await refresh().catch(() => {});
    setBusy(false);
  };

  const load = () => run(async () => setLoaded(await api<Loaded>(URL, 'POST')));
  const remove = () => {
    if (!confirm('Remove all sample accounts and everything they created? Your own accounts and records stay.')) return;
    run(async () => {
      await api(URL, 'DELETE');
      setLoaded(null);
      setMessage('The sample data was removed.');
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Sample Data" description="Invented customers, garages, mechanics and repairs for a demo. They are encrypted exactly like real data." />
      {message && <p role="status" className={cardStyle}>{message}</p>}

      <section className={`${cardStyle} flex flex-wrap items-center justify-between gap-4`}>
        <p>{users === null ? 'Checking...' : users ? `Sample data is loaded: ${users} accounts.` : 'No sample data is loaded.'}</p>
        {users ? (
          <Button variant="outline" disabled={busy} onClick={remove} className="rounded-full">
            {busy ? 'Working...' : 'Remove sample data'}
          </Button>
        ) : (
          <Button disabled={busy || users === null} onClick={load} className="rounded-full bg-[#606BDF] text-white hover:bg-[#4F59C3]">
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {busy ? 'Encrypting, about 30 seconds...' : 'Load sample data'}
          </Button>
        )}
      </section>

      {loaded && (
        <section className={`${cardStyle} space-y-4`}>
          <p>
            Added {loaded.accounts.length} accounts, {loaded.vehicles} vehicles, {loaded.requests} repair requests, {loaded.bookings} bookings
            and {loaded.products} spare parts.
          </p>
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
            <p className="font-semibold">Save this password now. It is shown only once.</p>
            <p>All sample accounts use it. Each one sets up two-step login the first time you sign in with it.</p>
            <code className="mt-2 block select-all break-all font-mono text-base">{loaded.password}</code>
          </div>
          <ul className="divide-y divide-slate-100">
            {loaded.accounts.map(({ name, email, role }) => (
              <li key={email} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="font-medium">{name}</span>
                <span className="font-mono text-xs">{email}</span>
                <span className="capitalize text-slate-500">{role}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
