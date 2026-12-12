import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { HttpError, ok, parseBody, withErrorHandling } from '@/lib/http';
import { withLock } from '@/lib/lock';
import { getRepository } from '@/lib/repository';

const reportSchema = z.object({
  reason: z.enum(['adult_nsfw', 'hate_violence', 'privacy_pii', 'other']),
});

/**
 * 유해·음란·혐오·반인륜 클립 즉시 신고 및 격리(Quarantine)
 * - 1회라도 신고되면 즉시 피드·영상 재생·SoloHost 수출에서 차단되어 확산 방지
 */
export const POST = withErrorHandling(async (req) => {
  const { user } = await requireUser(req);
  const url = new URL(req.url);
  const parts = url.pathname.split('/');
  const clipId = parts[parts.length - 2];
  if (!clipId) throw new HttpError(400, 'Missing clip id.', 'BAD_CLIP_ID');

  const body = await parseBody(req, reportSchema);
  const repo = getRepository();

  return withLock(`report:${clipId}`, async () => {
    const clip = await repo.getClip(clipId);
    if (!clip) throw new HttpError(404, 'Clip not found.', 'NOT_FOUND');

    const reportedBy = { ...(clip.reportedBy ?? {}), [user.uid]: body.reason };
    const reportCount = Object.keys(reportedBy).length;

    const updated = await repo.saveClip({
      ...clip,
      safetyClean: false,
      status: 'rejected',
      reportCount,
      reportedBy,
    });

    return ok({ clipId: updated.id, quarantined: true, reportCount });
  });
});

export const dynamic = 'force-dynamic';
