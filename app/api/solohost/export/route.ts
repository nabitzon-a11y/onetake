import { NextResponse } from 'next/server';
import { optionalUser } from '@/lib/auth';
import { DATASET_PACK, type DatasetCategory } from '@/lib/constants';
import { withErrorHandling } from '@/lib/http';
import { getRepository } from '@/lib/repository';
import { createSignedReadUrl } from '@/lib/storage';

function classifyDatasetCategory(title: string): Exclude<DatasetCategory, 'all'> {
  const lower = title.toLowerCase();
  if (/물|컵|따르|뚜껑|bottle|pour|cup|water|drink|kitchen/.test(lower)) return 'kitchen_pour';
  if (/지퍼|포장|봉투|접기|zip|bag|fold|pack|seal/.test(lower)) return 'zipper_pack';
  return 'grasp_move';
}

/**
 * 기업 데이터 마켓 / Pi SoloHost Export Endpoint
 * - 전체 JSONL 다운로드: SOLOHOST_API_KEY 헤더/쿼리, 또는 전체 팩(5 Pi) 구매자
 * - 개별 카테고리 팩 다운로드: 해당 카테고리 팩(1 Pi) 구매자
 * - 미인증/미구매 상태: 샘플 2건(SAMPLE_PREVIEW_LIMIT)만 무료 미리보기 제공
 */
export const GET = withErrorHandling(async (req) => {
  const url = new URL(req.url);
  const format = url.searchParams.get('format');
  const clipIdParam = url.searchParams.get('clipId')?.trim() || '';
  const missionIdParam = url.searchParams.get('missionId')?.trim() || '';
  const rawCategory = (url.searchParams.get('category') || 'all') as DatasetCategory;
  const category: DatasetCategory = ['all', 'kitchen_pour', 'grasp_move', 'zipper_pack'].includes(rawCategory)
    ? rawCategory
    : 'all';

  const providedKey = req.headers.get('x-solohost-key')?.trim() || url.searchParams.get('key')?.trim() || '';
  const serverKey = process.env.SOLOHOST_API_KEY?.trim() || '';

  const repo = getRepository();
  const user = await optionalUser(req);
  const hasKeyAccess = Boolean(serverKey && providedKey && providedKey === serverKey);
  const hasFullAccess = Boolean(user && user.datasetAccess);

  const unlockedPacks: string[] = [];
  const unlockedClipIds: string[] = [];
  if (user) {
    const ledger = await repo.listLedger(user.uid, 100);
    for (const entry of ledger) {
      if (entry.type !== 'dataset_pack_purchase') continue;
      const parts = entry.memo.split(':');
      const prefix = parts[0];
      if (['om1_verified_all', 'kitchen_pour', 'grasp_move', 'zipper_pack'].includes(prefix)) {
        if (!unlockedPacks.includes(prefix)) unlockedPacks.push(prefix);
      } else if (prefix === 'clip' && parts[1]) {
        if (!unlockedClipIds.includes(parts[1])) unlockedClipIds.push(parts[1]);
      }
    }
  }
  if (hasFullAccess && !unlockedPacks.includes('om1_verified_all')) {
    unlockedPacks.push('om1_verified_all');
  }

  const hasAllAccess = hasKeyAccess || hasFullAccess || unlockedPacks.includes('om1_verified_all');
  const hasCatAccess = category !== 'all' && unlockedPacks.includes(category);
  const unlocked = hasAllAccess || hasCatAccess;

  const clips = await repo.listClips();
  const allVerified = clips
    .filter(
      (c) =>
        c.status === 'verified' &&
        c.consentRobotTraining &&
        c.piiClean &&
        c.safetyClean !== false &&
        (c.reportCount ?? 0) === 0,
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const categoryCounts = {
    all: allVerified.length,
    kitchen_pour: allVerified.filter((c) => classifyDatasetCategory(c.missionTitle) === 'kitchen_pour').length,
    grasp_move: allVerified.filter((c) => classifyDatasetCategory(c.missionTitle) === 'grasp_move').length,
    zipper_pack: allVerified.filter((c) => classifyDatasetCategory(c.missionTitle) === 'zipper_pack').length,
  };

  const verified =
    category === 'all' ? allVerified : allVerified.filter((c) => classifyDatasetCategory(c.missionTitle) === category);

  let targetClips = verified;
  if (missionIdParam) {
    const reqMission = await repo.getMission(missionIdParam);
    const uname = (user?.username || '').toLowerCase();
    const isMissionRequester = Boolean(
      user &&
        reqMission &&
        (reqMission.creatorUid === user.uid ||
          (Boolean(uname) && reqMission.creatorName?.toLowerCase() === uname)),
    );
    const missionVerified = allVerified.filter((c) => c.missionId === missionIdParam);
    targetClips = isMissionRequester || hasAllAccess ? missionVerified : missionVerified.slice(0, DATASET_PACK.SAMPLE_PREVIEW_LIMIT);
  } else if (clipIdParam) {
    const matched = allVerified.find((c) => c.id === clipIdParam);
    const clipUnlocked = Boolean(matched && (unlocked || unlockedClipIds.includes(matched.id)));
    targetClips = matched && clipUnlocked ? [matched] : [];
  } else if (hasKeyAccess) {
    targetClips = verified;
  } else if (hasAllAccess) {
    targetClips = verified.slice(0, DATASET_PACK.ALL_LIMIT);
  } else if (hasCatAccess) {
    targetClips = verified.slice(0, DATASET_PACK.CATEGORY_LIMIT);
  } else {
    targetClips = verified.slice(0, DATASET_PACK.SAMPLE_PREVIEW_LIMIT);
  }

  const exportRecords = await Promise.all(
    targetClips.map(async (c) => {
      const clipUnlocked = unlocked || unlockedClipIds.includes(c.id);
      let videoUrl: string | null = null;
      if (clipUnlocked && c.storageKey) {
        videoUrl = (await createSignedReadUrl(c.storageKey, 7200)) || `${url.origin}/api/clips/${c.id}/video`;
      }
      return {
        schema: 'onetake.om1.v1',
        clip_id: c.id,
        task_instruction: c.missionTitle,
        viewpoint: c.viewpoint,
        duration_sec: c.durationSec,
        quality_score: c.aiQualityScore,
        cuts_detected: c.cutsDetected,
        pii_clean: c.piiClean,
        video_url: videoUrl,
        human_consensus: {
          pass_votes: c.passVotes,
          reject_votes: c.rejectVotes,
          verified_by: 'pi_kyc_1p1v',
        },
        action_segments: c.actionSegments,
        created_at: c.createdAt,
      };
    }),
  );

  if (format === 'jsonl') {
    const body = exportRecords.map((r) => JSON.stringify(r)).join('\n');
    return new NextResponse(body, {
      status: 200,
      headers: {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Content-Disposition': `attachment; filename="${unlocked ? 'onetake-verified-om1.jsonl' : 'onetake-sample-om1.jsonl'}"`,
        'X-OneTake-Dataset-Mode': unlocked ? 'full' : 'sample',
        'Cache-Control': 'no-store',
      },
    });
  }

  const clipCatalog = verified.slice(0, 12).map((c) => ({
    id: c.id,
    title: c.missionTitle,
    viewpoint: c.viewpoint,
    durationSec: c.durationSec,
    qualityScore: c.aiQualityScore,
    unlocked: unlocked || unlockedClipIds.includes(c.id),
  }));

  return NextResponse.json({
    ok: true,
    data: {
      schema: 'onetake.om1.v1',
      compatibleTargets: ['Pi SoloHost', 'Raspberry Pi Edge Node', 'OpenMind OM1', 'RoboPay Pipeline'],
      category,
      categoryCounts,
      verifiedCount: verified.length,
      unlocked,
      unlockedPacks,
      unlockedClipIds,
      packLimits: { category: DATASET_PACK.CATEGORY_LIMIT, all: DATASET_PACK.ALL_LIMIT },
      singleClipPricePi: DATASET_PACK.SINGLE_CLIP_PRICE_PI,
      sampleLimit: DATASET_PACK.SAMPLE_PREVIEW_LIMIT,
      clipCatalog,
      records: exportRecords,
    },
  });
});

export const dynamic = 'force-dynamic';
