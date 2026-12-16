import { randomUUID } from 'crypto';
import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { HttpError, ok, parseBody, withErrorHandling } from '@/lib/http';
import { withLock } from '@/lib/lock';
import { assertRateLimit } from '@/lib/rateLimit';
import { getRepository } from '@/lib/repository';
import type { ClipComment } from '@/types';

const createCommentSchema = z.object({
  text: z.string().trim().min(1).max(120),
});

const UNSAFE_COMMENT_PATTERNS: RegExp[] = [
  /https?:\/\/|www\.|\.(com|net|org|io|xyz|me|ly|gg|co|kr)\b|t\.me\//i,
  /\bG[A-Z2-7]{55}\b|\b0x[a-fA-F0-9]{40}\b/,
  /\b\d{3}[-.\s]?\d{3,4}[-.\s]?\d{4}\b/,
  /시발|씨발|병신|개새|지랄|꺼져|미친놈|존나|fuck|shit|bitch|asshole|slut|whore|nigger|retard|porn|nude|sex\s*chat|scam|airdrop\s*claim/i,
];

function assertCleanComment(text: string): void {
  for (const re of UNSAFE_COMMENT_PATTERNS) {
    if (re.test(text)) {
      throw new HttpError(
        400,
        'Links, wallet addresses, phone numbers, or offensive words are not allowed in comments.',
        'UNSAFE_COMMENT',
      );
    }
  }
}

export const POST = withErrorHandling(async (req) => {
  const { user } = await requireUser(req);
  assertRateLimit(`comment:${user.uid}`, 15, 60_000);

  const url = new URL(req.url);
  const parts = url.pathname.split('/');
  const clipId = parts[parts.length - 2];
  if (!clipId) throw new HttpError(400, 'Missing clip id.', 'BAD_CLIP_ID');

  const body = await parseBody(req, createCommentSchema);
  assertCleanComment(body.text);

  const rawGeo =
    req.headers.get('x-vercel-ip-country') ||
    req.headers.get('cf-ipcountry') ||
    '';
  const countryCode = /^[A-Z]{2}$/i.test(rawGeo.trim()) ? rawGeo.trim().toUpperCase() : null;

  const repo = getRepository();
  return withLock(`comment:${clipId}`, async () => {
    const clip = await repo.getClip(clipId);
    if (!clip) throw new HttpError(404, 'Clip not found.', 'NOT_FOUND');

    const comment: ClipComment = {
      id: randomUUID(),
      uid: user.uid,
      username: user.username,
      countryCode,
      text: body.text,
      createdAt: new Date().toISOString(),
    };

    const nextComments = [...(clip.comments ?? []), comment].slice(-50);
    await repo.saveClip({ ...clip, comments: nextComments });
    return ok({ comment, comments: nextComments });
  });
});

export const DELETE = withErrorHandling(async (req) => {
  const { user } = await requireUser(req);
  const url = new URL(req.url);
  const parts = url.pathname.split('/');
  const clipId = parts[parts.length - 2];
  const commentId = url.searchParams.get('commentId');
  if (!clipId || !commentId) throw new HttpError(400, 'Missing clip or comment id.', 'BAD_REQUEST');

  const repo = getRepository();
  return withLock(`comment:${clipId}`, async () => {
    const clip = await repo.getClip(clipId);
    if (!clip) throw new HttpError(404, 'Clip not found.', 'NOT_FOUND');

    const existing = clip.comments ?? [];
    const target = existing.find((c) => c.id === commentId);
    if (!target) throw new HttpError(404, 'Comment not found.', 'NOT_FOUND');

    const uname = (user.username || '').toLowerCase();
    const isAuthor =
      target.uid === user.uid || (Boolean(uname) && target.username.toLowerCase() === uname);
    const isClipOwner =
      clip.uid === user.uid || (Boolean(uname) && clip.username.toLowerCase() === uname);

    if (!isAuthor && !isClipOwner) {
      throw new HttpError(403, 'You can only delete your own comment.', 'FORBIDDEN');
    }

    const nextComments = existing.filter((c) => c.id !== commentId);
    await repo.saveClip({ ...clip, comments: nextComments });
    return ok({ deletedCommentId: commentId, comments: nextComments });
  });
});

export const dynamic = 'force-dynamic';
