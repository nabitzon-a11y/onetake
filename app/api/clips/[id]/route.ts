import { requireUser } from '@/lib/auth';
import { HttpError, ok, withErrorHandling } from '@/lib/http';
import { withLock } from '@/lib/lock';
import { getRepository } from '@/lib/repository';
import { deleteStoredClip } from '@/lib/storage';

/**
 * 작성자 본인 클립 삭제
 * - 정산 지급 완료(rewardPaid=true)된 클립은 삭제 불가
 * - DB 레코드 + 스토리지 영상 파일 함께 삭제
 */
export const DELETE = withErrorHandling(async (req) => {
  const { user } = await requireUser(req);
  const url = new URL(req.url);
  const parts = url.pathname.split('/');
  const clipId = parts[parts.length - 1];
  if (!clipId) throw new HttpError(400, 'Missing clip id.', 'BAD_CLIP_ID');

  const repo = getRepository();

  return withLock(`delete:${clipId}`, async () => {
    const clip = await repo.getClip(clipId);
    if (!clip) throw new HttpError(404, 'Clip not found.', 'CLIP_NOT_FOUND');
    const isSameOwner =
      clip.uid === user.uid ||
      (Boolean(clip.username) &&
        Boolean(user.username) &&
        clip.username.toLowerCase() === user.username.toLowerCase());
    if (!isSameOwner) {
      throw new HttpError(403, 'You can only delete your own clip.', 'FORBIDDEN');
    }
    if (clip.rewardPaid) {
      throw new HttpError(400, 'Verified & settled clips cannot be deleted.', 'ALREADY_SETTLED');
    }

    await Promise.all([
      repo.deleteClip(clip.id),
      deleteStoredClip(clip.storageKey),
      clip.status !== 'rejected'
        ? repo.getMission(clip.missionId).then((mission) =>
            mission && mission.completedCount > 0
              ? repo.saveMission({
                  ...mission,
                  completedCount: Math.max(0, mission.completedCount - 1),
                })
              : null,
          )
        : Promise.resolve(null),
    ]);

    return ok({ deletedId: clip.id });
  });
});

export const dynamic = 'force-dynamic';
