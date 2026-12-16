import { randomUUID } from 'crypto';
import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { CLIP_RULES, PASS } from '@/lib/constants';
import { HttpError, ok, parseBody, withErrorHandling } from '@/lib/http';
import { withLock } from '@/lib/lock';
import { assertRateLimit } from '@/lib/rateLimit';
import { getRepository } from '@/lib/repository';
import { isProActive } from '@/lib/subscription';
import type { ClipStatus } from '@/types';

const voteSchema = z.object({
  decision: z.enum(['pass', 'reject']),
});

/**
 * 1인 1표 검수 및 사후 정산 (Pi 로그인 사용자만)
 * - 촬영자 보상(1.0): 최종 합의가 verified 로 확정될 때 1회 지급
 * - 검수자 보상(0.05 = 5%): 최종 합의 결과(verified -> pass, rejected -> reject)와
 *   일치한 검수자에게만 확정 시점에 사후 정산 (틀리면 0)
 */
export const POST = withErrorHandling(async (req) => {
  const { user } = await requireUser(req);
  const url = new URL(req.url);
  const parts = url.pathname.split('/');
  const clipId = parts[parts.length - 2];
  if (!clipId) throw new HttpError(400, 'Missing clip id.', 'BAD_CLIP_ID');

  const body = await parseBody(req, voteSchema);
  const repo = getRepository();
  const isPro = isProActive(user.proExpiresAt);
  const dailyReviewLimit = isPro ? PASS.PRO_DAILY_REVIEWS : PASS.FREE_DAILY_REVIEWS;
  const today = new Date().toISOString().slice(0, 10);
  assertRateLimit(`vote-daily:${user.uid}:${today}`, dailyReviewLimit, 86_400_000);

  return withLock(`vote:${clipId}`, async () => {
    const clip = await repo.getClip(clipId);
    if (!clip) throw new HttpError(404, 'Clip not found.', 'NOT_FOUND');
    if (clip.status !== 'pending') throw new HttpError(409, 'Review already closed.', 'REVIEW_CLOSED');
    const isSameOwner =
      clip.uid === user.uid ||
      (Boolean(clip.username) &&
        Boolean(user.username) &&
        clip.username.toLowerCase() === user.username.toLowerCase());
    if (isSameOwner) throw new HttpError(400, 'Cannot vote on your own clip.', 'SELF_VOTE');
    if (clip.votedBy[user.uid]) throw new HttpError(409, 'Already voted.', 'ALREADY_VOTED');

    const passVotes = clip.passVotes + (body.decision === 'pass' ? 1 : 0);
    const rejectVotes = clip.rejectVotes + (body.decision === 'reject' ? 1 : 0);
    let status: ClipStatus = clip.status;
    if (passVotes >= CLIP_RULES.CONSENSUS_THRESHOLD) status = 'verified';
    else if (rejectVotes >= CLIP_RULES.CONSENSUS_THRESHOLD) status = 'rejected';

    const votedBy = { ...clip.votedBy, [user.uid]: body.decision };
    const now = new Date().toISOString();
    const isFinalized = status === 'verified' || status === 'rejected';
    const shouldPay = isFinalized && !clip.rewardPaid;

    const updatedClip = await repo.saveClip({
      ...clip,
      passVotes,
      rejectVotes,
      status,
      votedBy,
      rewardPaid: Boolean(clip.rewardPaid) || shouldPay,
    });

    // 검수자 카운트 먼저 갱신 (본인이 합의에 포함된 경우 정산 반영 위해)
    let currentUser = await repo.saveUser({
      ...user,
      reviewsDone: user.reviewsDone + 1,
      updatedAt: now,
    });

    if (shouldPay) {
      const baseReward = clip.rewardAp ?? 0;

      // 1) 촬영자 1.0 보상 (verified 일 때만)
      if (status === 'verified' && baseReward > 0) {
        const creator = await repo.getUser(clip.uid);
        if (creator) {
          await repo.saveUser({ ...creator, apPoints: creator.apPoints + baseReward, updatedAt: now });
          await repo.addLedgerEntry({
            id: randomUUID(),
            uid: creator.uid,
            type: 'ap_reward',
            amountPi: 0,
            amountAp: baseReward,
            memo: `Verified OneTake: ${clip.missionTitle.slice(0, 44)}`,
            createdAt: now,
          });
        }
      }

      // 2) 정확 검수자 0.05 (5%) 사후 정산 (최종 판정과 일치한 검수자에게만, 틀리면 0)
      const winningDecision: 'pass' | 'reject' = status === 'verified' ? 'pass' : 'reject';
      const mission = await repo.getMission(clip.missionId);
      const refReward = baseReward > 0 ? baseReward : (mission?.rewardAp ?? 40);
      const reviewAp = Math.max(1, Math.round(refReward * CLIP_RULES.REVIEW_REWARD_RATIO));

      for (const [reviewerUid, choice] of Object.entries(votedBy)) {
        if (choice !== winningDecision) continue;
        const reviewer = reviewerUid === currentUser.uid ? currentUser : await repo.getUser(reviewerUid);
        if (!reviewer) continue;

        const savedReviewer = await repo.saveUser({
          ...reviewer,
          apPoints: reviewer.apPoints + reviewAp,
          updatedAt: now,
        });
        if (reviewerUid === currentUser.uid) currentUser = savedReviewer;

        await repo.addLedgerEntry({
          id: randomUUID(),
          uid: reviewer.uid,
          type: 'ap_reward',
          amountPi: 0,
          amountAp: reviewAp,
          memo: `Accurate Review 5% (${clip.id})`,
          createdAt: now,
        });
      }
    }

    return ok({ clip: updatedClip, user: currentUser });
  });
});

export const dynamic = 'force-dynamic';
