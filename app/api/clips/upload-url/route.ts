import { randomUUID } from 'crypto';
import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { CLIP_RULES } from '@/lib/constants';
import { HttpError, ok, parseBody, withErrorHandling } from '@/lib/http';
import { createSignedUploadTarget } from '@/lib/storage';

const schema = z.object({
  contentType: z.string().min(5).max(80).default('video/mp4'),
  sizeBytes: z.number().int().positive().max(CLIP_RULES.MAX_FILE_BYTES),
});

export const POST = withErrorHandling(async (req) => {
  const { user } = await requireUser(req);
  const body = await parseBody(req, schema);
  if (!body.contentType.startsWith('video/')) {
    throw new HttpError(400, 'Only video files are allowed.', 'BAD_MIME');
  }
  const ext = body.contentType.includes('webm') ? 'webm' : 'mp4';
  const safeUid = user.uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'user';
  const storageKey = `${safeUid}/${Date.now()}-${randomUUID().slice(0, 8)}.${ext}`;
  const target = await createSignedUploadTarget(storageKey);
  return ok(target);
});

export const dynamic = 'force-dynamic';
