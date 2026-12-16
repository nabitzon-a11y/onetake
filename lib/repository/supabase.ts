import 'server-only';
import type { ActionClip, LedgerEntry, OneTakeMission, OneTakeUser, PaymentRecord } from '@/types';
import { createSeedState } from './memory';
import type { OneTakeRepository } from './types';

export class SupabaseRepository implements OneTakeRepository {
  private seeded = false;

  constructor(
    private readonly url: string,
    private readonly serviceKey: string,
  ) {}

  private async req<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await fetch(`${this.url.replace(/\/+$/, '')}/rest/v1/${path}`, {
      ...init,
      headers: {
        apikey: this.serviceKey,
        Authorization: `Bearer ${this.serviceKey}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
        ...(init.headers ?? {}),
      },
      cache: 'no-store',
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`Supabase error (${res.status}): ${txt}`);
    }
    const text = await res.text();
    return (text ? JSON.parse(text) : null) as T;
  }

  private async ensureSeed() {
    if (this.seeded) return;
    this.seeded = true;
    const rows = await this.req<Array<{ id: string }>>('ot_missions?select=id');
    const existingIds = new Set(rows.map((r) => r.id));

    const seed = createSeedState();
    for (const m of Object.values(seed.missions)) {
      if (!existingIds.has(m.id)) {
        await this.saveMission(m);
      }
    }
    if (rows.length === 0) {
      for (const c of Object.values(seed.clips)) {
        await this.saveClip(c);
      }
    }
  }

  private mapUser(r: Record<string, unknown>): OneTakeUser {
    return {
      uid: String(r.uid),
      username: String(r.username),
      mode: r.mode as OneTakeUser['mode'],
      proExpiresAt: (r.pro_expires_at as string | null) ?? null,
      datasetAccess: Boolean(r.dataset_access),
      apPoints: Number(r.ap_points ?? 0),
      streakDays: Number(r.streak_days ?? 0),
      lastActiveDate: (r.last_active_date as string | null) ?? null,
      clipsUploaded: Number(r.clips_uploaded ?? 0),
      reviewsDone: Number(r.reviews_done ?? 0),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  async listUsers(): Promise<OneTakeUser[]> {
    const rows = await this.req<Array<Record<string, unknown>>>('ot_users?select=*');
    return rows.map((r) => this.mapUser(r));
  }

  async getUser(uid: string): Promise<OneTakeUser | null> {
    const rows = await this.req<Array<Record<string, unknown>>>(`ot_users?uid=eq.${encodeURIComponent(uid)}&limit=1`);
    const r = rows[0];
    return r ? this.mapUser(r) : null;
  }

  async saveUser(user: OneTakeUser): Promise<OneTakeUser> {
    await this.req('ot_users?on_conflict=uid', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify({
        uid: user.uid,
        username: user.username,
        mode: user.mode,
        pro_expires_at: user.proExpiresAt,
        dataset_access: Boolean(user.datasetAccess),
        ap_points: user.apPoints,
        streak_days: user.streakDays,
        last_active_date: user.lastActiveDate,
        clips_uploaded: user.clipsUploaded,
        reviews_done: user.reviewsDone,
        created_at: user.createdAt,
        updated_at: user.updatedAt,
      }),
    });
    return user;
  }

  async listMissions(): Promise<OneTakeMission[]> {
    await this.ensureSeed();
    const rows = await this.req<Array<Record<string, unknown>>>('ot_missions?order=created_at.desc');
    return rows.map((r) => ({
      id: String(r.id),
      kind: r.kind as OneTakeMission['kind'],
      title: r.title as OneTakeMission['title'],
      instruction: r.instruction as OneTakeMission['instruction'],
      viewpoint: r.viewpoint as OneTakeMission['viewpoint'],
      durationHintSec: Number(r.duration_hint_sec ?? 10),
      rewardAp: Number(r.reward_ap ?? 40),
      bountyPi: Number(r.bounty_pi ?? 0),
      targetCount: Number(r.target_count ?? 100),
      completedCount: Number(r.completed_count ?? 0),
      creatorUid: String(r.creator_uid),
      creatorName: String(r.creator_name),
      status: r.status as OneTakeMission['status'],
      createdAt: String(r.created_at),
    }));
  }

  async getMission(id: string): Promise<OneTakeMission | null> {
    await this.ensureSeed();
    const list = await this.listMissions();
    return list.find((m) => m.id === id) ?? null;
  }

  async saveMission(mission: OneTakeMission): Promise<OneTakeMission> {
    await this.req('ot_missions?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify({
        id: mission.id,
        kind: mission.kind,
        title: mission.title,
        instruction: mission.instruction,
        viewpoint: mission.viewpoint,
        duration_hint_sec: mission.durationHintSec,
        reward_ap: mission.rewardAp,
        bounty_pi: mission.bountyPi,
        target_count: mission.targetCount,
        completed_count: mission.completedCount,
        creator_uid: mission.creatorUid,
        creator_name: mission.creatorName,
        status: mission.status,
        created_at: mission.createdAt,
      }),
    });
    return mission;
  }

  private mapClip(r: Record<string, unknown>): ActionClip {
    const rawReported = ((r.reported_by as Record<string, unknown>) ?? {});
    const fallbackCc = typeof rawReported._countryCode === 'string' ? rawReported._countryCode : null;
    const rawComments = Array.isArray(rawReported._comments)
      ? (rawReported._comments as ActionClip['comments'])
      : [];
    const cleanReported: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawReported)) {
      if (k !== '_countryCode' && k !== '_comments' && typeof v === 'string') cleanReported[k] = v;
    }
    return {
      id: String(r.id),
      missionId: String(r.mission_id),
      missionTitle: String(r.mission_title),
      uid: String(r.uid),
      username: String(r.username),
      countryCode: (r.country_code as string | null) ?? fallbackCc,
      viewpoint: r.viewpoint as ActionClip['viewpoint'],
      durationSec: Number(r.duration_sec),
      storageKey: (r.storage_key as string | null) ?? null,
      videoUrl: (r.video_url as string | null) ?? null,
      thumbnailUrl: (r.thumbnail_url as string | null) ?? null,
      aiQualityScore: Number(r.ai_quality_score),
      cutsDetected: Boolean(r.cuts_detected),
      piiClean: Boolean(r.pii_clean),
      safetyClean: r.safety_clean !== false,
      reportCount: Number(r.report_count ?? 0),
      reportedBy: cleanReported,
      actionSegments: (r.action_segments as ActionClip['actionSegments']) ?? [],
      coachingTip: String(r.coaching_tip),
      consentRobotTraining: Boolean(r.consent_robot_training),
      passVotes: Number(r.pass_votes ?? 0),
      rejectVotes: Number(r.reject_votes ?? 0),
      status: r.status as ActionClip['status'],
      votedBy: (r.voted_by as ActionClip['votedBy']) ?? {},
      rewardAp: Number(r.reward_ap ?? 0),
      rewardPaid: Boolean(r.reward_paid),
      isSeed: Boolean(r.is_seed),
      comments: rawComments,
      createdAt: String(r.created_at),
    };
  }

  async listClips(): Promise<ActionClip[]> {
    await this.ensureSeed();
    const rows = await this.req<Array<Record<string, unknown>>>('ot_clips?order=created_at.desc&limit=100');
    return rows.map((r) => this.mapClip(r));
  }

  async getClip(id: string): Promise<ActionClip | null> {
    const rows = await this.req<Array<Record<string, unknown>>>(`ot_clips?id=eq.${encodeURIComponent(id)}&limit=1`);
    return rows[0] ? this.mapClip(rows[0]) : null;
  }

  async saveClip(clip: ActionClip): Promise<ActionClip> {
    const basePayload = {
      id: clip.id,
      mission_id: clip.missionId,
      mission_title: clip.missionTitle,
      uid: clip.uid,
      username: clip.username,
      viewpoint: clip.viewpoint,
      duration_sec: clip.durationSec,
      storage_key: clip.storageKey ?? null,
      video_url: clip.videoUrl,
      thumbnail_url: clip.thumbnailUrl,
      ai_quality_score: clip.aiQualityScore,
      cuts_detected: clip.cutsDetected,
      pii_clean: clip.piiClean,
      safety_clean: clip.safetyClean !== false,
      report_count: clip.reportCount ?? 0,
      reported_by: {
        ...(clip.reportedBy ?? {}),
        ...(clip.countryCode ? { _countryCode: clip.countryCode } : {}),
        ...(clip.comments && clip.comments.length > 0 ? { _comments: clip.comments } : {}),
      },
      action_segments: clip.actionSegments,
      coaching_tip: clip.coachingTip,
      consent_robot_training: clip.consentRobotTraining,
      pass_votes: clip.passVotes,
      reject_votes: clip.rejectVotes,
      status: clip.status,
      voted_by: clip.votedBy,
      reward_ap: clip.rewardAp ?? 0,
      reward_paid: Boolean(clip.rewardPaid),
      is_seed: Boolean(clip.isSeed),
      created_at: clip.createdAt,
    };
    try {
      await this.req('ot_clips?on_conflict=id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify(clip.countryCode ? { ...basePayload, country_code: clip.countryCode } : basePayload),
      });
    } catch {
      // country_code 컬럼이 아직 마이그레이션되지 않은 환경에서도 무중단 저장
      await this.req('ot_clips?on_conflict=id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify(basePayload),
      });
    }
    return clip;
  }

  async deleteClip(id: string): Promise<void> {
    await this.req(`ot_clips?id=eq.${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  }

  async countUserClipsToday(uid: string, dateIsoPrefix: string): Promise<number> {
    const rows = await this.req<Array<{ id: string }>>(
      `ot_clips?uid=eq.${encodeURIComponent(uid)}&created_at=gte.${encodeURIComponent(dateIsoPrefix)}T00:00:00Z&select=id`,
    );
    return rows.length;
  }

  async listPayments(): Promise<PaymentRecord[]> {
    const rows = await this.req<Array<Record<string, unknown>>>('ot_payments?order=created_at.desc');
    return rows.map((r) => ({
      paymentId: String(r.payment_id),
      uid: String(r.uid),
      amount: Number(r.amount),
      memo: String(r.memo),
      metadata: r.metadata as PaymentRecord['metadata'],
      status: r.status as PaymentRecord['status'],
      txid: (r.txid as string | undefined) ?? undefined,
      mock: Boolean(r.mock),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  async getPayment(paymentId: string): Promise<PaymentRecord | null> {
    const rows = await this.req<Array<Record<string, unknown>>>(
      `ot_payments?payment_id=eq.${encodeURIComponent(paymentId)}&limit=1`,
    );
    const r = rows[0];
    if (!r) return null;
    return {
      paymentId: String(r.payment_id),
      uid: String(r.uid),
      amount: Number(r.amount),
      memo: String(r.memo),
      metadata: r.metadata as PaymentRecord['metadata'],
      status: r.status as PaymentRecord['status'],
      txid: (r.txid as string | undefined) ?? undefined,
      mock: Boolean(r.mock),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  async savePayment(record: PaymentRecord): Promise<PaymentRecord> {
    await this.req('ot_payments?on_conflict=payment_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify({
        payment_id: record.paymentId,
        uid: record.uid,
        amount: record.amount,
        memo: record.memo,
        metadata: record.metadata,
        status: record.status,
        txid: record.txid ?? null,
        mock: record.mock,
        created_at: record.createdAt,
        updated_at: record.updatedAt,
      }),
    });
    return record;
  }

  async addLedgerEntry(entry: LedgerEntry): Promise<LedgerEntry> {
    await this.req('ot_ledger', {
      method: 'POST',
      body: JSON.stringify({
        id: entry.id,
        uid: entry.uid,
        type: entry.type,
        amount_pi: entry.amountPi,
        amount_ap: entry.amountAp,
        memo: entry.memo,
        payment_id: entry.paymentId ?? null,
        txid: entry.txid ?? null,
        created_at: entry.createdAt,
      }),
    });
    return entry;
  }

  async listLedger(uid: string, limit = 20): Promise<LedgerEntry[]> {
    const rows = await this.req<Array<Record<string, unknown>>>(
      `ot_ledger?uid=eq.${encodeURIComponent(uid)}&order=created_at.desc&limit=${limit}`,
    );
    return rows.map((r) => ({
      id: String(r.id),
      uid: String(r.uid),
      type: r.type as LedgerEntry['type'],
      amountPi: Number(r.amount_pi ?? 0),
      amountAp: Number(r.amount_ap ?? 0),
      memo: String(r.memo),
      paymentId: (r.payment_id as string | undefined) ?? undefined,
      txid: (r.txid as string | undefined) ?? undefined,
      createdAt: String(r.created_at),
    }));
  }
}
