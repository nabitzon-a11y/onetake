import { randomUUID } from 'crypto';
import { z } from 'zod';
import { analyzeActionClip } from '@/lib/analyzer';
import { requireUser } from '@/lib/auth';
import { CLIP_RULES, CONTEST, PASS } from '@/lib/constants';
import { HttpError, ok, parseBody, withErrorHandling } from '@/lib/http';
import { SUPPORTED_LOCALES } from '@/lib/i18n';
import { withLock } from '@/lib/lock';
import { assertRateLimit } from '@/lib/rateLimit';
import { getRepository } from '@/lib/repository';
import { deleteStoredClip, sanitizeStorageKey } from '@/lib/storage';
import { isProActive } from '@/lib/subscription';
import type { ActionClip, Locale } from '@/types';

let lastRejectedCleanupAt = 0;

const LOCALE_CODES = SUPPORTED_LOCALES.map((l) => l.code) as [Locale, ...Locale[]];

const createClipSchema = z.object({
  missionId: z.string().min(2).max(64),
  customTitle: z.string().trim().min(2).max(100).optional(),
  viewpoint: z.enum(['egocentric_hand', 'static_third_person']),
  durationSec: z.number().min(CLIP_RULES.MIN_DURATION_SEC).max(CLIP_RULES.MAX_DURATION_SEC),
  locale: z.enum(LOCALE_CODES).default('en'),
  storageKey: z.string().max(240).nullable().optional(),
  thumbnailUrl: z.string().max(400_000).nullable().optional(),
  frameSamples: z.array(z.string().max(250_000)).max(5).optional(),
  metrics: z
    .object({
      overexposedRatio: z.number().min(0).max(1).optional(),
      darkRatio: z.number().min(0).max(1).optional(),
      shakeScore: z.number().min(0).max(100).optional(),
      sampledFrames: z.number().int().min(0).max(60).optional(),
    })
    .nullable()
    .optional(),
  consentRobotTraining: z.literal(true),
});

export const GET = withErrorHandling(async (req) => {
  await requireUser(req);
  const url = new URL(req.url);
  const filter = url.searchParams.get('status');
  const repo = getRepository();
  const rawClips = await repo.listClips();
  // 적합도 기준 완화(80 -> 70) 이전에 70~79점으로 AI 반려된 안전 클립은 자동으로 검수 대기(pending) 복원
  const clips = await Promise.all(
    rawClips.map(async (c) => {
      if (
        c.status === 'rejected' &&
        c.aiQualityScore >= CLIP_RULES.MIN_QUALITY_SCORE &&
        !c.cutsDetected &&
        c.piiClean !== false &&
        c.safetyClean !== false &&
        (c.reportCount ?? 0) === 0 &&
        c.rejectVotes < CLIP_RULES.CONSENSUS_THRESHOLD
      ) {
        const revived: ActionClip = {
          ...c,
          status: 'pending',
          rewardAp: c.rewardAp && c.rewardAp > 0 ? c.rewardAp : 100,
        };
        await repo.saveClip(revived);
        return revived;
      }
      return c;
    }),
  );
  // 반려(rejected) 후 3일 경과한 클립은 스토리지 파일 + DB 레코드 자동 정리 (최대 1시간에 1회, 비차단)
  const nowMs = Date.now();
  const retentionMs = CLIP_RULES.REJECTED_RETENTION_DAYS * 86_400_000;
  if (nowMs - lastRejectedCleanupAt > 3_600_000) {
    lastRejectedCleanupAt = nowMs;
    const expiredRejected = clips.filter(
      (c) =>
        c.status === 'rejected' &&
        !c.rewardPaid &&
        nowMs - Date.parse(c.createdAt) >= retentionMs,
    );
    if (expiredRejected.length > 0) {
      void Promise.allSettled(
        expiredRejected.map(async (c) => {
          await deleteStoredClip(c.storageKey);
          await repo.deleteClip(c.id);
        }),
      );
    }
  }
  // 유해 콘텐츠(safetyClean=false) 또는 신고 격리(reportCount>=1)된 클립은 피드에서 즉시 숨김
  const safeClips = clips.filter(
    (c) =>
      c.safetyClean !== false &&
      (c.reportCount ?? 0) === 0 &&
      !(c.status === 'rejected' && !c.rewardPaid && nowMs - Date.parse(c.createdAt) >= retentionMs),
  );
  const filtered =
    filter === 'pending' || filter === 'verified' ? safeClips.filter((c) => c.status === filter) : safeClips;
  if (filter === 'pending') {
    filtered.sort(
      (a, b) =>
        Number((b.rewardAp ?? 100) >= 120) - Number((a.rewardAp ?? 100) >= 120) ||
        b.createdAt.localeCompare(a.createdAt),
    );
  }
  return ok({ clips: filtered });
});

/**
 * 촬영 데이터 제출
 * - 보상은 "정확한 기준을 통과한 촬영 데이터"에만 지급합니다.
 *   1) AI 품질 게이트 미달(컷 편집·얼굴 노출·적합도 80점 미만) → 즉시 반려, 보상 없음
 *   2) 게이트 통과 → 검수 대기. 보상액은 지금 확정하되, 인간 합의(verified) 시점에 지급
 */
export const POST = withErrorHandling(async (req) => {
  const { user } = await requireUser(req);
  assertRateLimit(`clip:${user.uid}`, 10, 60_000);
  const body = await parseBody(req, createClipSchema);

  const repo = getRepository();
  const mission = await repo.getMission(body.missionId);
  if (!mission) throw new HttpError(404, 'Mission not found.', 'MISSION_NOT_FOUND');

  if (mission.id === CONTEST.ID) {
    const ledger = await repo.listLedger(user.uid, 100);
    const hasEntry = ledger.some((entry) => entry.memo.startsWith(`contest:${CONTEST.ID}:`));
    if (!hasEntry) {
      throw new HttpError(402, `Contest entry fee (${CONTEST.ENTRY_FEE_PI} Pi) required first.`, 'CONTEST_ENTRY_REQUIRED');
    }
  }

  return withLock(`upload:${user.uid}`, async () => {
    const today = new Date().toISOString().slice(0, 10);
    const isPro = isProActive(user.proExpiresAt);
    const usedToday = await repo.countUserClipsToday(user.uid, today);
    const dailyLimit = isPro ? PASS.PRO_DAILY_CLIPS : PASS.FREE_DAILY_CLIPS;
    if (usedToday >= dailyLimit) {
      throw new HttpError(
        429,
        isPro
          ? `Daily safety limit reached (${PASS.PRO_DAILY_CLIPS} clips/day).`
          : `Daily free limit reached (${PASS.FREE_DAILY_CLIPS}/day). Upgrade to Plus Pass for up to ${PASS.PRO_DAILY_CLIPS}/day!`,
        'QUOTA_EXCEEDED',
      );
    }

    const defaultTitle =
      typeof mission.title === 'string' ? mission.title : mission.title[body.locale] ?? mission.title.en;
    const missionTitle = body.customTitle || defaultTitle;

    const isProGateMission = mission.kind === 'robot_edge' || mission.kind === 'custom_bounty';
    const requiredQualityScore = isProGateMission
      ? CLIP_RULES.PRO_MIN_QUALITY_SCORE
      : CLIP_RULES.MIN_QUALITY_SCORE;

    const analysis = await analyzeActionClip({
      missionTitle,
      viewpoint: body.viewpoint,
      durationSec: body.durationSec,
      locale: body.locale,
      thumbnailBase64: body.thumbnailUrl ?? null,
      frameSamples: body.frameSamples,
      metrics: body.metrics ?? null,
      strictProGate: isProGateMission,
    });

    const passedGate =
      analysis.safetyClean &&
      analysis.aiQualityScore >= requiredQualityScore &&
      !analysis.cutsDetected &&
      analysis.piiClean;
    // 일반/자유(AI 70점+) 100 TK · 고품질 액션 챌린지/Pi 의뢰(AI 82점+) 130 TK 차등 보상 (콘테스트는 순수 Pi 상금 경쟁)
    const baseRewardTk = isProGateMission ? CLIP_RULES.PRO_REWARD_TK : CLIP_RULES.BASE_REWARD_TK;
    const pendingRewardAp =
      passedGate && mission.id !== CONTEST.ID ? Math.round(baseRewardTk * (isPro ? PASS.PRO_AP_MULTIPLIER : 1)) : 0;

    const safeKey = analysis.safetyClean && body.storageKey ? sanitizeStorageKey(body.storageKey) : null;
    const clipId = `clip-${randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const headerCountry = (req.headers.get('x-vercel-ip-country') || req.headers.get('cf-ipcountry') || '')
      .trim()
      .toUpperCase();
    const localeCountryMap: Record<Locale, string> = {
      ko: 'KR',
      en: 'US',
      vi: 'VN',
      id: 'ID',
      ja: 'JP',
      zh: 'CN',
      es: 'ES',
    };
    const countryCode = /^[A-Z]{2}$/.test(headerCountry) ? headerCountry : localeCountryMap[body.locale] ?? 'KR';
    const clip: ActionClip = {
      id: clipId,
      missionId: mission.id,
      missionTitle,
      uid: user.uid,
      username: user.username,
      countryCode,
      viewpoint: body.viewpoint,
      durationSec: Math.round(body.durationSec * 10) / 10,
      storageKey: safeKey,
      videoUrl: safeKey ? `/api/clips/${clipId}/video` : null,
      thumbnailUrl: analysis.safetyClean ? (body.thumbnailUrl ?? null) : null,
      aiQualityScore: analysis.aiQualityScore,
      cutsDetected: analysis.cutsDetected,
      piiClean: analysis.piiClean,
      safetyClean: analysis.safetyClean,
      reportCount: 0,
      reportedBy: {},
      actionSegments: analysis.actionSegments,
      coachingTip: analysis.coachingTip,
      consentRobotTraining: true,
      passVotes: passedGate ? 1 : 0, // AI 품질 게이트 통과 = 1표
      rejectVotes: 0,
      status: passedGate ? 'pending' : 'rejected',
      votedBy: {},
      rewardAp: pendingRewardAp,
      rewardPaid: false,
      createdAt: now,
    };

    await repo.saveClip(clip);
    if (passedGate) {
      await repo.saveMission({ ...mission, completedCount: mission.completedCount + 1 });
    }

    // 연속 루틴(스트릭)은 촬영 참여 자체로 유지, AP 는 기준 통과 후 지급
    const isNewDay = user.lastActiveDate !== today;
    const updatedUser = await repo.saveUser({
      ...user,
      streakDays: isNewDay ? user.streakDays + 1 : Math.max(1, user.streakDays),
      lastActiveDate: today,
      clipsUploaded: user.clipsUploaded + 1,
      updatedAt: now,
    });

    return ok({ clip, user: updatedUser, passedGate, pendingRewardAp, engine: analysis.engine });
  });
});

export const dynamic = 'force-dynamic';
