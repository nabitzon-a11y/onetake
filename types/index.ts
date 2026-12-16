/**
 * OneTake 공용 타입 정의
 * - 7개 유력 언어(ko, en, id, vi, es, zh, ja) 확장형 i18n
 * - 10초 행동 클립 + AI Action Trace JSON + 1인1표 합의 + SoloHost Export + U2A 결제
 */

export type Locale = 'ko' | 'en' | 'id' | 'vi' | 'es' | 'zh' | 'ja';
export type AuthMode = 'pi' | 'demo';
export type PaymentsMode = 'live' | 'mock';
export type ViewpointMode = 'egocentric_hand' | 'static_third_person';
export type MissionKind = 'daily_habit' | 'robot_edge' | 'custom_bounty';
export type ClipStatus = 'pending' | 'verified' | 'rejected';

export interface OneTakeUser {
  uid: string;
  username: string;
  mode: AuthMode;
  proExpiresAt: string | null;
  datasetAccess?: boolean;
  apPoints: number;
  streakDays: number;
  lastActiveDate: string | null;
  clipsUploaded: number;
  reviewsDone: number;
  createdAt: string;
  updatedAt: string;
}

export interface ActionSegment {
  t: string;
  action: string;
  object?: string;
}

export interface OneTakeMission {
  id: string;
  kind: MissionKind;
  title: Record<Locale, string> | string;
  instruction: Record<Locale, string> | string;
  viewpoint: ViewpointMode;
  durationHintSec: number;
  rewardAp: number;
  bountyPi: number;
  targetCount: number;
  completedCount: number;
  creatorUid: string;
  creatorName: string;
  status: 'active' | 'completed';
  createdAt: string;
}

export interface ActionClip {
  id: string;
  missionId: string;
  missionTitle: string;
  uid: string;
  username: string;
  countryCode?: string | null;
  viewpoint: ViewpointMode;
  durationSec: number;
  storageKey?: string | null;
  videoUrl: string | null;
  thumbnailUrl: string | null;
  aiQualityScore: number;
  cutsDetected: boolean;
  piiClean: boolean;
  safetyClean?: boolean;
  reportCount?: number;
  reportedBy?: Record<string, string>;
  actionSegments: ActionSegment[];
  coachingTip: string;
  consentRobotTraining: boolean;
  passVotes: number;
  rejectVotes: number;
  status: ClipStatus;
  votedBy: Record<string, 'pass' | 'reject'>;
  /** 기준 통과(합의 verified) 시 촬영자에게 지급할 AP — 업로드 시점에 확정 */
  rewardAp?: number;
  /** 지급 완료 여부 (이중 지급 방지) */
  rewardPaid?: boolean;
  isSeed?: boolean;
  comments?: ClipComment[];
  createdAt: string;
}

export interface ClipComment {
  id: string;
  uid: string;
  username: string;
  countryCode?: string | null;
  text: string;
  createdAt: string;
}

export interface ProPassMetadata {
  kind: 'pro_pass';
  planId: 'pro_30d';
  periodDays: 30;
}

export interface CustomMissionMetadata {
  kind: 'custom_mission';
  missionTitle: string;
  missionInstruction: string;
  viewpoint: ViewpointMode;
  bountyPi: number;
}

export type DatasetPackId = 'om1_verified_all' | 'kitchen_pour' | 'grasp_move' | 'zipper_pack';

export interface DatasetPackMetadata {
  kind: 'dataset_pack';
  packId: DatasetPackId;
  pricePi: number;
}

export interface SingleClipMetadata {
  kind: 'single_clip';
  clipId: string;
  pricePi: number;
}

export interface ContestEntryMetadata {
  kind: 'contest_entry';
  contestId: string;
  entryFeePi: number;
}

export type PaymentMetadata =
  | ProPassMetadata
  | CustomMissionMetadata
  | DatasetPackMetadata
  | SingleClipMetadata
  | ContestEntryMetadata;

export interface PaymentRecord {
  paymentId: string;
  uid: string;
  amount: number;
  memo: string;
  metadata: PaymentMetadata;
  status: 'approved' | 'completed' | 'cancelled';
  txid?: string;
  mock: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LedgerEntry {
  id: string;
  uid: string;
  type: 'pro_pass_purchase' | 'mission_bounty_purchase' | 'dataset_pack_purchase' | 'ap_reward';
  amountPi: number;
  amountAp: number;
  memo: string;
  paymentId?: string;
  txid?: string;
  createdAt: string;
}

export interface AuthSessionPayload {
  uid: string;
  username: string;
  mode: AuthMode;
  exp: number;
}

export interface ApiResponse<T> {
  ok: boolean;
  data?: T;
  error?: string;
  code?: string;
}

export interface PiPaymentDTO {
  identifier: string;
  user_uid: string;
  amount: number;
  memo: string;
  metadata: Record<string, unknown>;
  direction: 'user_to_app' | 'app_to_user';
  status: {
    developer_approved: boolean;
    transaction_verified: boolean;
    developer_completed: boolean;
    cancelled: boolean;
    user_cancelled: boolean;
  };
  transaction?: {
    txid: string;
    verified: boolean;
  } | null;
}

export interface PiAuthResult {
  accessToken: string;
  user: {
    uid: string;
    username?: string;
  };
}

export interface PiSdk {
  init: (config: { version: string; sandbox?: boolean }) => Promise<void> | void;
  authenticate: (
    scopes: string[],
    onIncompletePaymentFound: (payment: PiPaymentDTO) => void,
  ) => Promise<PiAuthResult>;
  createPayment: (
    data: { amount: number; memo: string; metadata: Record<string, unknown> },
    callbacks: {
      onReadyForServerApproval: (paymentId: string) => void;
      onReadyForServerCompletion: (paymentId: string, txid: string) => void;
      onCancel: (paymentId: string) => void;
      onError: (error: Error, payment?: PiPaymentDTO) => void;
    },
  ) => void;
}

declare global {
  interface Window {
    Pi?: PiSdk;
  }
}
