import { NextResponse } from 'next/server';
import { checkPhotoAccess } from '@/lib/access';
import { route } from '@/lib/auth';
import { PhotoModel } from '@/models/photo.model';

export const dynamic = 'force-dynamic';

export const GET = route('signed-in', async ({ user, params }) => {
  await checkPhotoAccess(user, await PhotoModel.scopeOf(params.id));
  const { mime, bytes } = await PhotoModel.read(params.id);
  return new NextResponse(bytes, {
    headers: { 'Content-Type': mime, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=300' },
  });
});
