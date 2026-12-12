import { NextResponse } from 'next/server';
import { readAuth, verifyAuthToken } from '@/lib/auth';
import { HttpError, withErrorHandling } from '@/lib/http';
import { getRepository } from '@/lib/repository';
import { createSignedReadUrl, readLocalClipBuffer } from '@/lib/storage';

export const GET = withErrorHandling(async (req) => {
  const url = new URL(req.url);
  const parts = url.pathname.split('/');
  const clipId = parts[parts.length - 2];
  if (!clipId) throw new HttpError(400, 'Missing clip id.', 'BAD_CLIP_ID');

  // 인증: Bearer 헤더, ?token= (HTML <video> 재생용), 또는 SOLOHOST_API_KEY
  const authHeader = readAuth(req);
  const tokenParam = verifyAuthToken(url.searchParams.get('token'));
  const apiKey = url.searchParams.get('key')?.trim() || req.headers.get('x-solohost-key')?.trim() || '';
  const serverKey = process.env.SOLOHOST_API_KEY?.trim() || '';
  const hasApiKey = Boolean(serverKey && apiKey && apiKey === serverKey);

  if (!authHeader && !tokenParam && !hasApiKey) {
    throw new HttpError(401, 'Unauthorized.', 'UNAUTHORIZED');
  }

  const repo = getRepository();
  const clip = await repo.getClip(clipId);
  if (!clip || !clip.storageKey || clip.safetyClean === false || (clip.reportCount ?? 0) > 0) {
    throw new HttpError(404, 'Video not found or removed by safety policy.', 'VIDEO_NOT_FOUND');
  }

  const signed = await createSignedReadUrl(clip.storageKey);
  if (signed) {
    return NextResponse.redirect(signed, 302);
  }

  const buf = readLocalClipBuffer(clip.storageKey);
  if (!buf) throw new HttpError(404, 'Local video file not found.', 'VIDEO_NOT_FOUND');

  const contentType = clip.storageKey.endsWith('.webm') ? 'video/webm' : 'video/mp4';
  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Length': String(buf.byteLength),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, max-age=3600',
    },
  });
});

export const dynamic = 'force-dynamic';
