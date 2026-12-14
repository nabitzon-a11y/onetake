import { CONTEST } from '@/lib/constants';
import { requireUser } from '@/lib/auth';
import { ok, withErrorHandling } from '@/lib/http';
import { getRepository } from '@/lib/repository';
import { createSeedState } from '@/lib/repository/memory';

export const GET = withErrorHandling(async (req) => {
  await requireUser(req);
  const repo = getRepository();
  const rawMissions = await repo.listMissions();
  const latestSeeds = createSeedState().missions;

  // 스페셜 콘테스트 미션이 DB에 없으면 자동 시드
  if (!rawMissions.some((m) => m.id === 'm-contest-moonwalk') && latestSeeds['m-contest-moonwalk']) {
    const seededContest = await repo.saveMission(latestSeeds['m-contest-moonwalk']);
    rawMissions.unshift(seededContest);
  }

  // 모든 기본 미션 보상을 100 OT(1.0 Pi 기준)로 통일하고 최신 놀이터 챌린지 동기화
  const missions = rawMissions.map((m) => {
    const fresh = latestSeeds[m.id];
    if (fresh && (m.id === 'm-bottle-cap' || m.id === 'm-desk-reset')) {
      return {
        ...m,
        title: fresh.title,
        instruction: fresh.instruction,
        rewardAp: 100,
        creatorName: fresh.creatorName,
      };
    }
    return { ...m, rewardAp: m.id === CONTEST.ID ? 0 : 100 };
  });

  // 10π+ 프리미엄 의뢰 최상단 고정 → 기본 챌린지 2종 → 5π+ 부스트 의뢰 → 일반 순
  missions.sort((a, b) => {
    const rank = (m: (typeof missions)[number]) => {
      if (m.kind === 'custom_bounty' && m.bountyPi >= 10) return 0;
      if (m.id === 'm-bottle-cap') return 1;
      if (m.id === 'm-desk-reset') return 2;
      if (m.kind === 'custom_bounty' && m.bountyPi >= 5) return 3;
      return 4;
    };
    const diff = rank(a) - rank(b);
    if (diff !== 0) return diff;
    if (b.bountyPi !== a.bountyPi) return b.bountyPi - a.bountyPi;
    return b.createdAt.localeCompare(a.createdAt);
  });

  return ok({ missions });
});

export const dynamic = 'force-dynamic';
