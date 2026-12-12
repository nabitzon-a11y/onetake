import { NextResponse } from 'next/server';
import { optionalUser } from '@/lib/auth';
import { DATASET_PACK } from '@/lib/constants';
import { withErrorHandling } from '@/lib/http';
import { getRepository } from '@/lib/repository';
import { createSignedReadUrl } from '@/lib/storage';

/**
 * 기업 데이터 마켓 / Pi SoloHost Export Endpoint
 * - 전체 JSONL 다운로드: SOLOHOST_API_KEY 헤더/쿼리, 또는 Dataset Access (5 Pi) 구매자만 허용
 * - 일반 촬영자용 Pro Pass(1 Pi)는 전체 B2B 데이터셋 열람 권한을 포함하지 않음
 * - 미인증/미구매 상태: 샘플 2건(SAMPLE_PREVIEW_LIMIT)만 무료 미리보기 제공
 */
export const GET = withErrorHandling(async (req) => {
  const url = new URL(req.url);
  const format = url.searchParams.get('format');
  const providedKey = req.headers.get('x-solohost-key')?.trim() || url.searchParams.get('key')?.trim() || '';
  const serverKey = process.env.SOLOHOST_API_KEY?.trim() || '';

  const user = await optionalUser(req);
  const hasKeyAccess = Boolean(serverKey && providedKey && providedKey === serverKey);
  const hasUserAccess = Boolean(user && user.datasetAccess);
  const unlocked = hasKeyAccess || hasUserAccess;

  const clips = await getRepository().listClips();
  const verified = clips.filter(
    (c) =>
      c.status === 'verified' &&
      c.consentRobotTraining &&
      c.piiClean &&
      c.safetyClean !== false &&
      (c.reportCount ?? 0) === 0,
  );
  const targetClips = unlocked ? verified : verified.slice(0, DATASET_PACK.SAMPLE_PREVIEW_LIMIT);

  const exportRecords = await Promise.all(
    targetClips.map(async (c) => {
      let videoUrl: string | null = null;
      if (unlocked && c.storageKey) {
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

  return NextResponse.json({
    ok: true,
    data: {
      schema: 'onetake.om1.v1',
      compatibleTargets: ['Pi SoloHost', 'Raspberry Pi Edge Node', 'OpenMind OM1', 'RoboPay Pipeline'],
      verifiedCount: verified.length,
      unlocked,
      sampleLimit: DATASET_PACK.SAMPLE_PREVIEW_LIMIT,
      records: exportRecords,
    },
  });
});

export const dynamic = 'force-dynamic';
