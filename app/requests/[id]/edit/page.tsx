'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { PageHeader } from '@/components/shared/page-header';
import { PhotoUpload } from '@/components/shared/photo-upload';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { SERVICE_CATEGORIES } from '@/lib/constants';
import type { ServiceRequest } from '@/lib/types';
import { getRequest, updateRequest } from '@/services';

type Form = Pick<ServiceRequest, 'title' | 'description' | 'category' | 'location' | 'urgency' | 'photos'>;
const selectStyle = 'h-11 w-full rounded-xl border border-input bg-background px-3 text-sm';

export default function EditRequestPage() {
  const id = useParams().id as string;
  const router = useRouter();
  const [form, setForm] = useState<Form | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getRequest(id).then((request) => {
      if (request) {
        const { title, description, category, location, urgency, photos } = request;
        setForm({ title, description, category, location, urgency, photos });
      }
      setLoading(false);
    });
  }, [id]);

  if (loading) return <div className="h-96 animate-pulse rounded-2xl border border-border bg-card" />;
  if (!form) return <p className="p-6 text-muted-foreground">Service request record not found.</p>;

  const set = (change: Partial<Form>) => setForm((current) => ({ ...current!, ...change }));
  const categories = Array.from(new Set([form.category, ...SERVICE_CATEGORIES]));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateRequest(id, form);
      router.push(`/requests/${id}`);
    } catch (err: any) {
      alert(err.message);
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8 font-hydro-body">
      <PageHeader title="Edit Repair Request" description="You can change a request until you accept a quote." backHref={`/requests/${id}`} />
      <form onSubmit={handleSubmit} className="hydro-card-surface space-y-5 rounded-2xl border border-border p-6 sm:p-8">
        <div className="space-y-1.5">
          <Label htmlFor="title">Title</Label>
          <Input id="title" required maxLength={200} className="h-11 rounded-xl" value={form.title} onChange={(e) => set({ title: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="description">Description</Label>
          <Textarea id="description" required maxLength={3000} rows={5} className="rounded-xl" value={form.description} onChange={(e) => set({ description: e.target.value })} />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="category">Category</Label>
            <select id="category" className={selectStyle} value={form.category} onChange={(e) => set({ category: e.target.value })}>
              {categories.map((category) => <option key={category}>{category}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="urgency">Urgency</Label>
            <select id="urgency" className={selectStyle} value={form.urgency} onChange={(e) => set({ urgency: e.target.value as Form['urgency'] })}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="location">Location</Label>
            <Input id="location" required className="h-11 rounded-xl" value={form.location} onChange={(e) => set({ location: e.target.value })} />
          </div>
        </div>
        <PhotoUpload existingPhotos={form.photos} onChange={(photos) => set({ photos })} />
        <Button type="submit" disabled={saving} className="rounded-full bg-[#FF5500] px-8 font-bold text-white hover:bg-[#FF7700]">
          {saving ? 'Saving...' : 'Save changes'}
        </Button>
      </form>
    </div>
  );
}
