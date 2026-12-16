import type { ActionClip, LedgerEntry, OneTakeMission, OneTakeUser, PaymentRecord } from '@/types';

export interface OneTakeRepository {
  listUsers(): Promise<OneTakeUser[]>;
  getUser(uid: string): Promise<OneTakeUser | null>;
  saveUser(user: OneTakeUser): Promise<OneTakeUser>;

  listMissions(): Promise<OneTakeMission[]>;
  getMission(id: string): Promise<OneTakeMission | null>;
  saveMission(mission: OneTakeMission): Promise<OneTakeMission>;

  listClips(): Promise<ActionClip[]>;
  getClip(id: string): Promise<ActionClip | null>;
  saveClip(clip: ActionClip): Promise<ActionClip>;
  deleteClip(id: string): Promise<void>;
  countUserClipsToday(uid: string, dateIsoPrefix: string): Promise<number>;

  listPayments(): Promise<PaymentRecord[]>;
  getPayment(paymentId: string): Promise<PaymentRecord | null>;
  savePayment(record: PaymentRecord): Promise<PaymentRecord>;

  addLedgerEntry(entry: LedgerEntry): Promise<LedgerEntry>;
  listLedger(uid: string, limit?: number): Promise<LedgerEntry[]>;
}
