export const APP_NAME = 'OneTake';

/** DEX 시세·수수료 변동 대응용 단가 배율 (기본값 1, 예: 0.5 설정 시 전체 Pi 단가 50%로 탄력 조정) */
const rawScale = Number(process.env.NEXT_PUBLIC_PRICE_SCALE ?? '1');
export const PRICE_SCALE = Number.isFinite(rawScale) && rawScale >= 0.01 && rawScale <= 100 ? rawScale : 1;
export function scalePi(basePi: number): number {
  return Math.max(0.01, Math.round(basePi * PRICE_SCALE * 100) / 100);
}

export const PASS = {
  PRICE_PI: scalePi(3),
  PERIOD_DAYS: 30,
  PLAN_ID: 'pro_30d' as const,
  FREE_DAILY_CLIPS: 3,
  PRO_DAILY_CLIPS: 10, // 플러스 일일 제출 안전 상한
  FREE_DAILY_REVIEWS: 10, // 무료 일일 검수 상한
  PRO_DAILY_REVIEWS: 40, // 플러스 일일 검수 상한
  PRO_AP_MULTIPLIER: 1.2, // 플러스 혜택: 보상 20% 추가
};

export const MISSION_BOUNTY = {
  MIN_PI: scalePi(1),
  MAX_PI: scalePi(10),
  DEFAULT_PI: scalePi(2),
};

export const MISSION_BOUNTY_TIERS = [
  { pi: scalePi(1), targetCount: 2, tier: 'light' as const },
  { pi: scalePi(2), targetCount: 5, tier: 'standard' as const },
  { pi: scalePi(5), targetCount: 12, tier: 'boost' as const },
  { pi: scalePi(10), targetCount: 25, tier: 'premium' as const },
] as const;

export function getMissionBountyTier(pi: number) {
  return (
    MISSION_BOUNTY_TIERS.find((t) => t.pi === pi) ??
    (pi >= 10
      ? MISSION_BOUNTY_TIERS[3]
      : pi >= 5
        ? MISSION_BOUNTY_TIERS[2]
        : pi >= 2
          ? MISSION_BOUNTY_TIERS[1]
          : MISSION_BOUNTY_TIERS[0])
  );
}

export const CLIP_RULES = {
  MIN_DURATION_SEC: 4,
  RECOMMENDED_MIN_SEC: 5,
  RECOMMENDED_MAX_SEC: 15,
  MAX_DURATION_SEC: 20, // 동작이 10초를 살짝 넘겨도 끝이 잘리지 않도록 20초까지 허용
  MAX_FILE_BYTES: 18 * 1024 * 1024, // 18MB (720p 30fps 대응)
  CONSENSUS_THRESHOLD: 5, // 이웃 파이오니어 5인 합의 기준
  /** AI 품질 게이트: 이 점수 미만이거나 컷 편집·얼굴 노출이 감지되면 즉시 반려 (보상 없음) */
  MIN_QUALITY_SCORE: 70,
  /** 액션 챌린지(robot_edge) · 커스텀 Pi 의뢰(custom_bounty) 전용 고품질 합격 기준 (Pi 공식 3대 촬영 기준 반영) */
  PRO_MIN_QUALITY_SCORE: 82,
  /** 기본 챌린지(자유 주제·일상, AI 70점+) 합의 통과 보상 TK */
  BASE_REWARD_TK: 100,
  /** 고품질 챌린지(액션 챌린지·Pi 의뢰, AI 82점+) 차등 보상 TK (+30% 우대) */
  PRO_REWARD_TK: 130,
  /** 반려(rejected) 영상 자동 보관 일수 (경과 시 스토리지 파일 + DB 레코드 자동 삭제) */
  REJECTED_RETENTION_DAYS: 3,
  /** 정확 검수자 보상 비율: 촬영자 보상의 5% (합의 확정 시 일치한 검수자에게만 사후 정산) */
  REVIEW_REWARD_RATIO: 0.05,
};

/** 촬영 환경 · 흔들림 정량 허용치 (단일 진실 공급원) */
export const CAPTURE_THRESHOLDS = {
  OVEREXPOSED_WARN: 0.25,
  OVEREXPOSED_SEVERE: 0.45,
  DARK_WARN: 0.25,
  DARK_SEVERE: 0.45,
  SHAKE_WARN: 48, // 가벼운 손떨림(0~47)은 정상 허용
  SHAKE_SEVERE: 68,
};

export const CONTEST = {
  ID: 'm-contest-moonwalk' as const,
  ENTRY_FEE_PI: scalePi(1),
  POOL_RATIO: 0.8, // 참가비의 80% 콘테스트 상금 풀 적립 (20% 플랫폼 수수료)
  PRIZE_SPLIT: { first: 0.5, second: 0.3, third: 0.2 },
};

/**
 * 4대 매출원 단일 진실 배분 비율 (Zero-Deficit 원칙)
 * - 모든 유저 환원은 실제 완료된 Pi 매출 풀 내부에서만 지급 (적자 0% 구조)
 */
export const REVENUE_SPLIT = {
  CONTEST_PRIZE_RATIO: CONTEST.POOL_RATIO, // 콘테스트 참가비(1 Pi): 80% 상금 풀 / 20% 운영·서버비
  MARKET_REWARD_RATIO: 0.5, // 데이터 마켓(0.5/4/10 Pi): 50% 주간 리워드 풀 / 50% 운영·서버비
  BOUNTY_REWARD_RATIO: 0.8, // 커스텀 Pi 의뢰(1~10 Pi): 80% 주간 리워드 풀 / 20% 중개·서버 수수료
  PRO_PASS_OPS_RATIO: 1.0, // 플러스 패스(3 Pi/30일): 100% 운영·AI·서버비 풀
} as const;

export const DATASET_PACK = {
  PRICE_PI: scalePi(10), // 전체 데이터셋 팩 (최대 30건)
  CATEGORY_PRICE_PI: scalePi(4), // 개별 카테고리 팩 (최대 10건)
  SINGLE_CLIP_PRICE_PI: scalePi(0.5), // 개별 영상 단건 구매 (1건)
  CATEGORY_LIMIT: 10,
  ALL_LIMIT: 30,
  SAMPLE_PREVIEW_LIMIT: 2,
};

export type DatasetCategory = 'all' | 'kitchen_pour' | 'grasp_move' | 'zipper_pack';

/**
 * 데모 로그인은 로컬 개발에서 명시적으로 켰을 때만 허용합니다.
 * 운영(production) 빌드에서는 환경변수와 무관하게 항상 Pi 로그인만 가능합니다.
 */
export const PI_SANDBOX = process.env.NEXT_PUBLIC_PI_SANDBOX !== 'false';
export const DEMO_MODE_ALLOWED =
  process.env.NEXT_PUBLIC_ALLOW_DEMO_MODE === 'true' && process.env.NODE_ENV !== 'production';

export function roundPi(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}
