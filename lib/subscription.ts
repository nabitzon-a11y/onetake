import type { OneTakeUser } from '@/types';

const DAY_MS = 24 * 60 * 60 * 1000;

export function isProActive(proExpiresAt: string | null | undefined, nowMs = Date.now()): boolean {
  if (!proExpiresAt) return false;
  const exp = Date.parse(proExpiresAt);
  return Number.isFinite(exp) && exp > nowMs;
}

export function extendProPeriod(currentExpiresAt: string | null | undefined, periodDays: number, nowMs = Date.now()): string {
  const curMs = currentExpiresAt ? Date.parse(currentExpiresAt) : NaN;
  const baseMs = Number.isFinite(curMs) && curMs > nowMs ? curMs : nowMs;
  return new Date(baseMs + periodDays * DAY_MS).toISOString();
}

export function remainingProDays(user: Pick<OneTakeUser, 'proExpiresAt'>, nowMs = Date.now()): number {
  if (!user.proExpiresAt) return 0;
  const exp = Date.parse(user.proExpiresAt);
  if (!Number.isFinite(exp) || exp <= nowMs) return 0;
  return Math.ceil((exp - nowMs) / DAY_MS);
}
