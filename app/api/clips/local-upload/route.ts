import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/auth';
import { CLIP_RULES } from '@/lib/constants';
import { HttpError, withErrorHandling } from '@/lib/http';
import { isSupabaseStorageConfigured, sanitizeStorageKey, saveLocalClipBuffer } from '@/lib/storage';

export const PUT = withErrorHandling(async (req) => {
  if (isSupabaseStorageConfigured()) {
    throw new HttpError(400, 'Use Supabase signed upload URL.', 'USE_SUPABASE');
  }
  await requireUser(req);
  const url = new URL(req.url);
  const key = sanitizeStorageKey(url.searchParams.get('key') || '');
  if (!key) throw new HttpError(400, 'Invalid key.', 'BAD_KEY');

  const ab = await req.arrayBuffer();
  if (ab.byteLength === 0 || ab.byteLength > CLIP_RULES.MAX_FILE_BYTES) {
    throw new HttpError(413, 'Invalid file size.', 'BAD_SIZE');
  }
  saveLocalClipBuffer(key, Buffer.from(ab));
  return NextResponse.json({ ok: true, data: { storageKey: key, sizeBytes: ab.byteLength } });
});

export const dynamic = 'force-dynamic';
