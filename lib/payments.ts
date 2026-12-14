import 'server-only';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import type {
  AuthSessionPayload,
  PaymentMetadata,
  PaymentRecord,
  PaymentsMode,
  PiPaymentDTO,
} from '@/types';
import { CONTEST, DATASET_PACK, getMissionBountyTier, MISSION_BOUNTY, PASS, roundPi } from './constants';
import { HttpError } from './http';
import { withLock } from './lock';
import * as pi from './piPlatform';
import { getRepository } from './repository';
import { assertSafeMissionText } from './safety';
import { extendProPeriod } from './subscription';

const proMetaSchema = z.object({
  kind: z.literal('pro_pass'),
  planId: z.literal('pro_30d'),
  periodDays: z.literal(30),
});

const missionMetaSchema = z.object({
  kind: z.literal('custom_mission'),
  missionTitle: z.string().min(2).max(120),
  missionInstruction: z.string().min(4).max(240),
  viewpoint: z.enum(['egocentric_hand', 'static_third_person']),
  bountyPi: z.number().min(MISSION_BOUNTY.MIN_PI).max(MISSION_BOUNTY.MAX_PI),
});

const datasetMetaSchema = z.object({
  kind: z.literal('dataset_pack'),
  packId: z.enum(['om1_verified_all', 'kitchen_pour', 'grasp_move', 'zipper_pack']),
  pricePi: z.number(),
});

const singleClipMetaSchema = z.object({
  kind: z.literal('single_clip'),
  clipId: z.string().min(4).max(80),
  pricePi: z.number(),
});

const contestEntryMetaSchema = z.object({
  kind: z.literal('contest_entry'),
  contestId: z.string().min(4).max(80),
  entryFeePi: z.number(),
});

const metadataSchema = z.discriminatedUnion('kind', [
  proMetaSchema,
  missionMetaSchema,
  datasetMetaSchema,
  singleClipMetaSchema,
  contestEntryMetaSchema,
]);

const now = () => new Date().toISOString();
const sameAmount = (a: number, b: number) => Math.abs(a - b) < 1e-6;

export function getPaymentsMode(): PaymentsMode {
  return pi.isPiApiConfigured() ? 'live' : 'mock';
}

function canUseMock(auth: AuthSessionPayload) {
  return getPaymentsMode() === 'mock' || auth.mode === 'demo';
}

function expectedAmountForMeta(meta: PaymentMetadata): number {
  if (meta.kind === 'pro_pass') return PASS.PRICE_PI;
  if (meta.kind === 'dataset_pack') {
    return meta.packId === 'om1_verified_all' ? DATASET_PACK.PRICE_PI : DATASET_PACK.CATEGORY_PRICE_PI;
  }
  if (meta.kind === 'single_clip') {
    return DATASET_PACK.SINGLE_CLIP_PRICE_PI;
  }
  if (meta.kind === 'contest_entry') {
    return CONTEST.ENTRY_FEE_PI;
  }
  return meta.bountyPi;
}

export async function approveOneTakePayment(
  auth: AuthSessionPayload,
  paymentId: string,
  mock?: { amount: number; memo: string; metadata: PaymentMetadata },
) {
  if (!pi.isValidPaymentId(paymentId)) throw new HttpError(400, 'Invalid paymentId.', 'BAD_PAYMENT_ID');
  const repo = getRepository();

  return withLock(`payment:${paymentId}`, async () => {
    const existing = await repo.getPayment(paymentId);
    if (existing) {
      if (existing.uid !== auth.uid) throw new HttpError(403, 'Forbidden.', 'FORBIDDEN');
      if (existing.status === 'approved' || existing.status === 'completed') return existing;
      throw new HttpError(409, 'Payment already closed.', 'PAYMENT_CLOSED');
    }

    const isMock = paymentId.startsWith('mock_');
    let amount = PASS.PRICE_PI;
    let memo = 'OneTake Payment';
    let metadata: PaymentMetadata = { kind: 'pro_pass', planId: 'pro_30d', periodDays: 30 };

    if (isMock) {
      if (!canUseMock(auth)) throw new HttpError(400, 'Mock payment not allowed in live mode.', 'MOCK_NOT_ALLOWED');
      if (!mock) throw new HttpError(400, 'Missing mock payload.', 'BAD_MOCK');
      const parsed = metadataSchema.safeParse(mock.metadata);
      if (!parsed.success) throw new HttpError(400, 'Invalid payment metadata.', 'BAD_METADATA');
      metadata = parsed.data;
      if (metadata.kind === 'custom_mission') {
        assertSafeMissionText(metadata.missionTitle, metadata.missionInstruction);
      }
      const expected = expectedAmountForMeta(metadata);
      if (!sameAmount(mock.amount, expected)) throw new HttpError(400, 'Amount mismatch.', 'BAD_AMOUNT');
      amount = expected;
      memo = mock.memo.slice(0, 120);
    } else {
      if (getPaymentsMode() !== 'live') throw new HttpError(503, 'PI_API_KEY not configured.', 'PI_API_NOT_CONFIGURED');
      if (auth.mode !== 'pi') throw new HttpError(403, 'Pi sign-in required.', 'FORBIDDEN');
      const p: PiPaymentDTO = await pi.fetchPayment(paymentId);
      if (p.user_uid !== auth.uid) throw new HttpError(403, 'Forbidden.', 'FORBIDDEN');
      if (p.direction !== 'user_to_app') throw new HttpError(400, 'Bad direction.', 'BAD_DIRECTION');
      if (p.status.cancelled || p.status.user_cancelled) throw new HttpError(409, 'Cancelled.', 'PAYMENT_CANCELLED');

      const parsed = metadataSchema.safeParse(p.metadata);
      if (!parsed.success) throw new HttpError(400, 'Invalid metadata.', 'BAD_METADATA');
      metadata = parsed.data;
      if (metadata.kind === 'custom_mission') {
        assertSafeMissionText(metadata.missionTitle, metadata.missionInstruction);
      }
      if (!sameAmount(p.amount, expectedAmountForMeta(metadata))) throw new HttpError(400, 'Amount mismatch.', 'BAD_AMOUNT');

      amount = p.amount;
      memo = p.memo;
      await pi.approvePayment(paymentId);
    }

    const ts = now();
    const record: PaymentRecord = {
      paymentId,
      uid: auth.uid,
      amount,
      memo,
      metadata,
      status: 'approved',
      mock: isMock,
      createdAt: ts,
      updatedAt: ts,
    };
    return repo.savePayment(record);
  });
}

export async function completeOneTakePayment(auth: AuthSessionPayload, paymentId: string, txid: string) {
  if (!pi.isValidPaymentId(paymentId)) throw new HttpError(400, 'Invalid paymentId.', 'BAD_PAYMENT_ID');
  if (!pi.isValidTxid(txid)) throw new HttpError(400, 'Invalid txid.', 'BAD_TXID');

  const repo = getRepository();
  return withLock(`payment:${paymentId}`, async () => {
    const record = await repo.getPayment(paymentId);
    if (!record) throw new HttpError(404, 'Payment not found.', 'NOT_FOUND');
    if (record.uid !== auth.uid) throw new HttpError(403, 'Forbidden.', 'FORBIDDEN');

    if (!record.mock) {
      await pi.completePayment(paymentId, txid);
    }

    const wasCompleted = record.status === 'completed';
    const updated = await repo.savePayment({ ...record, status: 'completed', txid, updatedAt: now() });
    const user = await repo.getUser(record.uid);

    let proExpiresAt = user?.proExpiresAt ?? null;

    if (!wasCompleted && user) {
      if (record.metadata.kind === 'pro_pass') {
        proExpiresAt = extendProPeriod(user.proExpiresAt, record.metadata.periodDays);
        await repo.saveUser({ ...user, proExpiresAt, updatedAt: now() });
        await repo.addLedgerEntry({
          id: randomUUID(),
          uid: record.uid,
          type: 'pro_pass_purchase',
          amountPi: roundPi(-record.amount),
          amountAp: 0,
          memo: record.memo,
          paymentId: record.paymentId,
          txid,
          createdAt: now(),
        });
      } else if (record.metadata.kind === 'dataset_pack') {
        if (record.metadata.packId === 'om1_verified_all') {
          await repo.saveUser({ ...user, datasetAccess: true, updatedAt: now() });
        }
        await repo.addLedgerEntry({
          id: randomUUID(),
          uid: record.uid,
          type: 'dataset_pack_purchase',
          amountPi: roundPi(-record.amount),
          amountAp: 0,
          memo: `${record.metadata.packId}:${record.memo}`,
          paymentId: record.paymentId,
          txid,
          createdAt: now(),
        });
      } else if (record.metadata.kind === 'single_clip') {
        await repo.addLedgerEntry({
          id: randomUUID(),
          uid: record.uid,
          type: 'dataset_pack_purchase',
          amountPi: roundPi(-record.amount),
          amountAp: 0,
          memo: `clip:${record.metadata.clipId}:${record.memo}`,
          paymentId: record.paymentId,
          txid,
          createdAt: now(),
        });
      } else if (record.metadata.kind === 'contest_entry') {
        await repo.addLedgerEntry({
          id: randomUUID(),
          uid: record.uid,
          type: 'mission_bounty_purchase',
          amountPi: roundPi(-record.amount),
          amountAp: 0,
          memo: `contest:${record.metadata.contestId}:${record.memo}`,
          paymentId: record.paymentId,
          txid,
          createdAt: now(),
        });
      } else {
        const md = record.metadata;
        const missionId = `m-${randomUUID().slice(0, 8)}`;
        const tier = getMissionBountyTier(md.bountyPi);
        await repo.saveMission({
          id: missionId,
          kind: 'custom_bounty',
          title: md.missionTitle,
          instruction: md.missionInstruction,
          viewpoint: md.viewpoint,
          durationHintSec: 8,
          rewardAp: 100,
          bountyPi: md.bountyPi,
          targetCount: tier.targetCount,
          completedCount: 0,
          creatorUid: user.uid,
          creatorName: user.username,
          status: 'active',
          createdAt: now(),
        });
        await repo.addLedgerEntry({
          id: randomUUID(),
          uid: record.uid,
          type: 'mission_bounty_purchase',
          amountPi: roundPi(-record.amount),
          amountAp: 0,
          memo: `Mission Bounty: ${md.missionTitle}`,
          paymentId: record.paymentId,
          txid,
          createdAt: now(),
        });
      }
    }

    return {
      paymentId: updated.paymentId,
      status: updated.status,
      proExpiresAt,
      mock: updated.mock,
    };
  });
}
