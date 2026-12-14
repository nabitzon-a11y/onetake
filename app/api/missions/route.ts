import { requireUser } from '@/lib/auth';
import { ok, withErrorHandling } from '@/lib/http';
import { getRepository } from '@/lib/repository';
import { createSeedState } from '@/lib/repository/memory';

export const GET = withErrorHandling(async (req) => {
  await requireUser(req);
  const rawMissions = await getRepository().listMissions();
  const latestSeeds = createSeedState().missions;

  // 기존 DB에 구버전 문구가 남아 있어도 최신 놀이터 챌린지(m-bottle-cap, m-desk-reset)로 동기화해 표시
  const missions = rawMissions.map((m) => {
    const fresh = latestSeeds[m.id];
    if (fresh && (m.id === 'm-bottle-cap' || m.id === 'm-desk-reset')) {
      return {
        ...m,
        title: fresh.title,
        instruction: fresh.instruction,
        rewardAp: fresh.rewardAp,
        creatorName: fresh.creatorName,
      };
    }
    return m;
  });

  // 놀이터 기본 챌린지 2개를 최상단에 배치
  missions.sort((a, b) => {
    const rank = (id: string) => (id === 'm-bottle-cap' ? 0 : id === 'm-desk-reset' ? 1 : 2);
    return rank(a.id) - rank(b.id);
  });

  return ok({ missions });
});

export const dynamic = 'force-dynamic';
