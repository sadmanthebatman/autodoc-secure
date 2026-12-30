import 'server-only';
import { oneOf, text } from './validate';
import { PhotoModel } from '@/models/photo.model';
import type { RequestContent } from '@/models/request.model';

export async function readRequest(id: string, body: Record<string, any>): Promise<RequestContent> {
  return {
    title: text(body.title, 'Title'),
    description: text(body.description, 'Description', { max: 3000 }),
    category: text(body.category, 'Category', { max: 100 }),
    location: text(body.location, 'Location'),
    urgency: oneOf(body.urgency ?? 'medium', ['low', 'medium', 'high'] as const, 'Urgency'),
    photos: await PhotoModel.store(body.photos, `request:${id}`),
  };
}
