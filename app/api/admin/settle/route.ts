import { randomUUID } from 'crypto';
import { z } from 'zod';
import { CONTEST, roundPi } from '@/lib/constants';
import { HttpError, ok, parseBody, withErrorHandling } from '@/lib/http';
import { withLock } from '@/lib/lock';
import { getRepository } from '@/lib/repository';

const MIN_PAYOUT_PI = 0.1;

function assertAdminKey(req: Request, url: URL) {
  const configured = process.env.ADMIN_API_KEY?.trim() || '';
  const provided = req.headers.get('x-admin-key')?.trim() || url.searchParams.get('key')?.trim() || '';
  if (!configured || provided !== configured) {
    throw new HttpError(401, 'Admin authorization required.', 'UNAUTHORIZED_ADMIN');
  }
}

const postSchema = z.object({
  mode: z.enum(['weekly', 'contest']),
  poolPi: z.number().min(0).max(100_000).default(0),
  confirm: z.literal(true),
});

/**
 * 주간(매주 월요일) TK 풀 배분 및 콘테스트 Top 3 상금 집계·정산 관리자 API
 * - GET: 미리보기(dry-run) 계산 결과 조회
 * - POST: 실제 주간 정산 확정 및 TK 차감/원장 기록 (0.1 Pi 미만은 다음 주 자동 이월)
 */
export const GET = withErrorHandling(async (req) => {
  const url = new URL(req.url);
  assertAdminKey(req, url);

  const poolPi = Math.max(0, Number(url.searchParams.get('poolPi') || 0));
  const repo = getRepository();
  const [users, clips] = await Promise.all([repo.listUsers(), repo.listClips()]);

  const activeTkUsers = users.filter((u) => u.apPoints > 0);
  const totalTk = activeTkUsers.reduce((acc, u) => acc + u.apPoints, 0);

  const weeklyPreview = activeTkUsers.map((u) => {
    const share = totalTk > 0 ? u.apPoints / totalTk : 0;
    const payoutPi = roundPi(poolPi * share);
    const eligible = payoutPi >= MIN_PAYOUT_PI;
    return {
      uid: u.uid,
      username: u.username,
      tk: u.apPoints,
      sharePct: Math.round(share * 10000) / 100,
      payoutPi,
      status: eligible ? 'payout_ready' : 'rollover_below_0_1_pi',
    };
  });

  const contestClips = clips
    .filter((c) => c.missionId === CONTEST.ID && c.status !== 'rejected')
    .sort(
      (a, b) =>
        b.passVotes - a.passVotes ||
        b.aiQualityScore - a.aiQualityScore ||
        a.createdAt.localeCompare(b.createdAt),
    );
  const contestPoolPi = roundPi(contestClips.length * CONTEST.ENTRY_FEE_PI * CONTEST.POOL_RATIO);
  const splits = [CONTEST.PRIZE_SPLIT.first, CONTEST.PRIZE_SPLIT.second, CONTEST.PRIZE_SPLIT.third];
  const contestTop3 = contestClips.slice(0, 3).map((c, idx) => ({
    rank: idx + 1,
    clipId: c.id,
    uid: c.uid,
    username: c.username,
    passVotes: c.passVotes,
    aiQualityScore: c.aiQualityScore,
    prizePi: roundPi(contestPoolPi * splits[idx]),
  }));

  return ok({
    mode: 'dry_run',
    weekly: {
      poolPi,
      totalTk,
      minPayoutPi: MIN_PAYOUT_PI,
      payoutCount: weeklyPreview.filter((x) => x.status === 'payout_ready').length,
      rolloverCount: weeklyPreview.filter((x) => x.status !== 'payout_ready').length,
      users: weeklyPreview,
    },
    contest: {
      contestId: CONTEST.ID,
      entries: contestClips.length,
      contestPoolPi,
      top3: contestTop3,
    },
  });
});

export const POST = withErrorHandling(async (req) => {
  const url = new URL(req.url);
  assertAdminKey(req, url);
  const body = await parseBody(req, postSchema);
  const repo = getRepository();

  if (body.mode === 'contest') {
    const clips = await repo.listClips();
    const contestClips = clips
      .filter((c) => c.missionId === CONTEST.ID && c.status !== 'rejected')
      .sort(
        (a, b) =>
          b.passVotes - a.passVotes ||
          b.aiQualityScore - a.aiQualityScore ||
          a.createdAt.localeCompare(b.createdAt),
      );
    const contestPoolPi = roundPi(contestClips.length * CONTEST.ENTRY_FEE_PI * CONTEST.POOL_RATIO);
    const splits = [CONTEST.PRIZE_SPLIT.first, CONTEST.PRIZE_SPLIT.second, CONTEST.PRIZE_SPLIT.third];
    const now = new Date().toISOString();
    const winners = [];

    for (let i = 0; i < Math.min(3, contestClips.length); i++) {
      const c = contestClips[i];
      const prizePi = roundPi(contestPoolPi * splits[i]);
      if (prizePi > 0) {
        await repo.addLedgerEntry({
          id: randomUUID(),
          uid: c.uid,
          type: 'ap_reward',
          amountPi: prizePi,
          amountAp: 0,
          memo: `contest_prize:${CONTEST.ID}:rank_${i + 1}`,
          createdAt: now,
        });
      }
      winners.push({ rank: i + 1, uid: c.uid, username: c.username, clipId: c.id, prizePi });
    }

    return ok({ settled: 'contest', contestPoolPi, winners });
  }

  return withLock('admin:weekly-settle', async () => {
    const users = await repo.listUsers();
    const active = users.filter((u) => u.apPoints > 0);
    const totalTk = active.reduce((acc, u) => acc + u.apPoints, 0);
    if (totalTk <= 0 || body.poolPi <= 0) {
      return ok({ settled: 'weekly', totalTk, poolPi: body.poolPi, payouts: [], rollovers: active.length });
    }

    const now = new Date().toISOString();
    const payouts: Array<{ uid: string; username: string; settledTk: number; payoutPi: number }> = [];
    let rollovers = 0;

    for (const u of active) {
      const payoutPi = roundPi((body.poolPi * u.apPoints) / totalTk);
      if (payoutPi < MIN_PAYOUT_PI) {
        rollovers++;
        continue;
      }
      const settledTk = u.apPoints;
      await repo.saveUser({ ...u, apPoints: 0, updatedAt: now });
      await repo.addLedgerEntry({
        id: randomUUID(),
        uid: u.uid,
        type: 'ap_reward',
        amountPi: payoutPi,
        amountAp: -settledTk,
        memo: `weekly_settle:${now.slice(0, 10)}`,
        createdAt: now,
      });
      payouts.push({ uid: u.uid, username: u.username, settledTk, payoutPi });
    }

    return ok({ settled: 'weekly', totalTk, poolPi: body.poolPi, payouts, rollovers });
  });
});

export const dynamic = 'force-dynamic';
